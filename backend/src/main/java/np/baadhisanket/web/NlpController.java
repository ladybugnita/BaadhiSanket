package np.baadhisanket.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import np.baadhisanket.model.Audience;
import np.baadhisanket.model.RiskLevel;
import np.baadhisanket.service.AlertMessageService;
import np.baadhisanket.service.AlertMessageService.Message;
import np.baadhisanket.service.BasinDataService;
import np.baadhisanket.service.ForecastService;
import np.baadhisanket.service.NepNlpService;
import org.bson.Document;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Semaphore;
import java.util.function.Supplier;

@RestController
@RequestMapping("/api/nlp")
public class NlpController {

    public record TextRequest(@NotBlank @Size(max = 3000) String text) {
    }

    /** NepNLP calls can take minutes on CPU. Cap how many run at once so they cannot use up every server thread. */
    static final int MAX_CONCURRENT_NLP_CALLS = 2;
    private final Semaphore slots = new Semaphore(MAX_CONCURRENT_NLP_CALLS);

    private final NepNlpService nlp;
    private final AlertMessageService messages;
    private final BasinDataService data;

    public NlpController(NepNlpService nlp, AlertMessageService messages, BasinDataService data) {
        this.nlp = nlp;
        this.messages = messages;
        this.data = data;
    }

    @GetMapping("/status")
    public Map<String, Object> status() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("enabled", nlp.enabled());
        if (!nlp.enabled()) return out;
        try {
            out.put("info", nlp.info());
            out.put("reachable", true);
        } catch (NepNlpService.Unavailable e) {
            out.put("reachable", false);
            out.put("error", e.getMessage());
        }
        return out;
    }

    @PostMapping("/translate")
    public Map<String, Object> translate(@Valid @RequestBody TextRequest req) {
        return limited(() -> {
        String ne = nlp.translateToNepali(req.text());
        return Map.<String, Object>of("en", req.text(), "ne", ne, "spelling", nlp.spellcheck(ne),
                "note", "Machine translation. A Nepali speaker should review it before it is sent.");
        });
    }

    @PostMapping("/spellcheck")
    public Map<String, Object> spellcheck(@Valid @RequestBody TextRequest req) {
        return limited(() -> nlp.spellcheck(req.text()));
    }

    @PostMapping("/news")
    public Map<String, Object> news(@Valid @RequestBody TextRequest req) {
        return limited(() -> nlp.checkNews(req.text()));
    }


    @GetMapping("/alert-check")
    public Map<String, Object> alertCheck(@RequestParam String stationId,
                                          @RequestParam(defaultValue = "DANGER") RiskLevel level) {
        Document station = data.station(stationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "unknown station"));
        LocalDate target = LocalDate.now(AlertMessageService.NEPAL).plusDays(1);
        return limited(() -> {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Audience a : Audience.values()) {
            Message m = messages.build(ForecastService.place(station), level, target, a);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("ne", m.ne());
            row.put("en", m.en());
            row.put("spelling", nlp.spellcheck(m.ne()));
            row.put("machineTranslationNe", nlp.translateToNepali(m.en()));
            out.put(a.name(), row);
        }
        return out;
        });
    }

    private <T> T limited(Supplier<T> call) {
        if (!slots.tryAcquire()) {
            throw new NepNlpService.Unavailable("NepNLP is busy with other requests. Try again shortly.");
        }
        try {
            return call.get();
        } finally {
            slots.release();
        }
    }

    @ExceptionHandler(NepNlpService.Unavailable.class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    public Map<String, Object> unavailable(NepNlpService.Unavailable e) {
        return Map.of("message", e.getMessage());
    }
}

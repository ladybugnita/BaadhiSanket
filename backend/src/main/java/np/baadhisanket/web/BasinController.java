package np.baadhisanket.web;

import np.baadhisanket.model.RiskLevel;
import np.baadhisanket.service.BasinDataService;
import org.bson.Document;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class BasinController {

    public static final String DISCLAIMER = "Research prototype. Follow official DHM and NDRRMA warnings.";

    private final BasinDataService data;

    public BasinController(BasinDataService data) {
        this.data = data;
    }

    @GetMapping("/stations")
    public List<Map<String, Object>> stations() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Document s : data.stations()) {
            Map<String, Object> row = new LinkedHashMap<>(s);
            row.put("id", s.getString("_id"));
            row.remove("_id");
            data.latestObservation(s.getString("_id")).ifPresent(o -> {
                row.put("latestDischarge", o.get("discharge"));
                row.put("latestDate", o.get("date"));
            });
            List<Document> fc = data.latestLiveForecasts(s.getString("_id"));
            RiskLevel risk = RiskLevel.NORMAL;
            for (Document f : fc) {
                RiskLevel l = RiskLevel.parse(f.getString("riskLevel"));
                if (l.ordinal() > risk.ordinal()) risk = l;
            }
            row.put("forecasts", fc.stream().map(BasinController::clean).toList());
            row.put("riskLevel", fc.isEmpty() ? null : risk);
            out.add(row);
        }
        return out;
    }

    @GetMapping("/stations/{id}/series")
    public List<Map<String, Object>> series(@PathVariable String id,
                                            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        data.station(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "unknown station"));
        LocalDate today = LocalDate.now();
        LocalDate end = to != null && !to.isAfter(today.plusDays(30)) ? to : today;
        if (end.isBefore(LocalDate.of(1990, 1, 1))) end = LocalDate.of(1990, 1, 1);
        if (from != null && from.isAfter(end)) from = end;
        LocalDate start = from != null ? from : end.minusDays(120);
        if (start.isBefore(end.minusYears(3))) start = end.minusYears(3);
        return data.series(id, start, end);
    }

    @GetMapping("/metrics")
    public List<Map<String, Object>> metrics() {
        return data.metrics().stream().map(BasinController::clean).toList();
    }

    @GetMapping("/events/analysis")
    public Map<String, Object> eventAnalysis() {
        return data.eventAnalysis().map(BasinController::clean)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "run the pipeline first"));
    }

    @GetMapping("/metrics/rain-forecast")
    public Map<String, Object> rainForecastMetrics() {
        return data.rainForecastEvaluation().map(BasinController::clean)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "run the pipeline first"));
    }

    @GetMapping("/incidents")
    public List<Map<String, Object>> incidents(@RequestParam(required = false) String hazard) {
        return data.incidents(hazard).stream().map(BasinController::clean).toList();
    }

    @GetMapping("/disclaimer")
    public Map<String, String> disclaimer() {
        return Map.of("en", DISCLAIMER,
                "ne", "यो अनुसन्धान प्रोटोटाइप हो। आधिकारिक सूचनाका लागि DHM र NDRRMA को चेतावनी पालना गर्नुहोस्।");
    }

    static Map<String, Object> clean(Document d) {
        Map<String, Object> m = new LinkedHashMap<>(d);
        Object id = m.remove("_id");
        if (id != null && !(id instanceof org.bson.types.ObjectId)) m.put("id", id);
        return m;
    }
}

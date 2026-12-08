package np.baadhisanket.web;

import jakarta.validation.Valid;
import np.baadhisanket.model.Audience;
import np.baadhisanket.model.Documents.Alert;
import np.baadhisanket.model.Documents.CommunityReport;
import np.baadhisanket.model.Documents.SmsLog;
import np.baadhisanket.model.Documents.Subscription;
import np.baadhisanket.model.Repositories.AlertRepository;
import np.baadhisanket.model.Repositories.CommunityReportRepository;
import np.baadhisanket.model.Repositories.SmsLogRepository;
import np.baadhisanket.model.Repositories.SubscriptionRepository;
import np.baadhisanket.model.RiskLevel;
import np.baadhisanket.service.AlertMessageService;
import np.baadhisanket.service.BasinDataService;
import np.baadhisanket.service.ForecastService;
import np.baadhisanket.config.BaadhiProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.bson.Document;
import org.springframework.data.domain.PageRequest;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

@RestController
@RequestMapping("/api")
public class AlertController {

    private static final Set<String> REPORT_TYPES = Set.of("RISING_WATER", "FLOODING", "LANDSLIDE", "ROAD_BLOCKED");
    private static final Logger log = LoggerFactory.getLogger(AlertController.class);
    /** Minimum time between two manual forecast runs, so the ML service cannot be flooded. */
    static final long REFRESH_COOLDOWN_MS = 5 * 60_000;

    private final AtomicBoolean refreshRunning = new AtomicBoolean(false);
    private final AtomicLong lastManualRefresh = new AtomicLong(0);
    private final BaadhiProperties props;

    private final ForecastService forecasts;
    private final AlertMessageService messages;
    private final BasinDataService data;
    private final AlertRepository alerts;
    private final SubscriptionRepository subscriptions;
    private final SmsLogRepository smsLog;
    private final CommunityReportRepository reports;

    public AlertController(ForecastService forecasts, AlertMessageService messages, BasinDataService data,
                           AlertRepository alerts, SubscriptionRepository subscriptions,
                           SmsLogRepository smsLog, CommunityReportRepository reports, BaadhiProperties props) {
        this.props = props;
        this.forecasts = forecasts;
        this.messages = messages;
        this.data = data;
        this.alerts = alerts;
        this.subscriptions = subscriptions;
        this.smsLog = smsLog;
        this.reports = reports;
    }

    @PostMapping("/forecasts/refresh")
    public Map<String, Object> refresh(@RequestHeader(value = "X-Admin-Token", required = false) String token) {
        if (props.adminTokenRequired() && !sameSecret(props.adminToken(), token)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "operator token required");
        }
        long now = System.currentTimeMillis();
        long last = lastManualRefresh.get();
        if (now - last < REFRESH_COOLDOWN_MS) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "forecast was run recently, try again in " + ((REFRESH_COOLDOWN_MS - (now - last)) / 60_000 + 1) + " min");
        }
        if (!refreshRunning.compareAndSet(false, true)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "a forecast run is already in progress");
        }
        try {
            lastManualRefresh.set(now);
            List<Alert> created = forecasts.refresh();
            return Map.of("newAlerts", created);
        } catch (Exception e) {
            log.warn("Manual forecast refresh failed", e);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Forecast failed, see server log");
        } finally {
            refreshRunning.set(false);
        }
    }

    static boolean sameSecret(String expected, String given) {
        if (given == null) return false;
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), given.getBytes(StandardCharsets.UTF_8));
    }

    @GetMapping("/alerts")
    public List<Alert> alerts(@RequestParam(required = false) String stationId) {
        PageRequest page = PageRequest.of(0, 50);
        return stationId == null ? alerts.findByOrderByCreatedAtDesc(page)
                : alerts.findByStationIdOrderByCreatedAtDesc(stationId, page);
    }

    @GetMapping("/alerts/preview")
    public Map<String, Object> preview(@RequestParam String stationId,
                                       @RequestParam(defaultValue = "DANGER") RiskLevel level,
                                       @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate targetDate) {
        Document station = data.station(stationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "unknown station"));
        LocalDate target = targetDate != null ? targetDate : LocalDate.now(AlertMessageService.NEPAL).plusDays(1);
        Map<String, Object> out = new LinkedHashMap<>();
        for (Audience a : Audience.values()) {
            out.put(a.name(), messages.build(ForecastService.place(station), level, target, a));
        }
        return out;
    }

    @PostMapping("/subscriptions")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> subscribe(@Valid @RequestBody Subscription req) {
        if (data.station(req.stationId()).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "unknown station");
        }
        if (isBlank(req.phone()) && isBlank(req.telegramChatId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "give a phone number or a Telegram chat id");
        }
        Subscription saved = subscriptions.save(new Subscription(null, req.name(), req.phone(),
                req.telegramChatId(), req.stationId(), req.audience(), Instant.now()));
        return Map.of("id", saved.id(), "stationId", saved.stationId(), "audience", saved.audience());
    }

    @GetMapping("/sms-log")
    public List<SmsLog> smsLog() {
        return smsLog.findByOrderBySentAtDesc(PageRequest.of(0, 100));
    }

    @PostMapping("/reports")
    @ResponseStatus(HttpStatus.CREATED)
    public CommunityReport report(@Valid @RequestBody CommunityReport req) {
        if (!REPORT_TYPES.contains(req.observation())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "observation must be one of " + REPORT_TYPES);
        }
        return reports.save(new CommunityReport(null, req.lat(), req.lon(), req.observation(), req.note(),
                Instant.now(), false));
    }

    @GetMapping("/reports")
    public List<CommunityReport> reports() {
        return reports.findByOrderByReportedAtDesc(PageRequest.of(0, 200));
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }
}

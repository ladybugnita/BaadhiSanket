package np.baadhisanket.service;

import np.baadhisanket.config.BaadhiProperties;
import np.baadhisanket.model.Audience;
import np.baadhisanket.model.Documents.Alert;
import np.baadhisanket.model.Documents.Subscription;
import np.baadhisanket.model.Repositories.AlertRepository;
import np.baadhisanket.model.Repositories.SubscriptionRepository;
import np.baadhisanket.model.RiskLevel;
import org.bson.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class ForecastService {

    private static final Logger log = LoggerFactory.getLogger(ForecastService.class);

    private final RestClient ml;
    private final BaadhiProperties props;
    private final BasinDataService data;
    private final AlertMessageService messages;
    private final AlertRepository alerts;
    private final SubscriptionRepository subscriptions;
    private final NotificationService notifier;

    public ForecastService(RestClient mlRestClient, BaadhiProperties props, BasinDataService data,
                           AlertMessageService messages, AlertRepository alerts,
                           SubscriptionRepository subscriptions, NotificationService notifier) {
        this.ml = mlRestClient;
        this.props = props;
        this.data = data;
        this.messages = messages;
        this.alerts = alerts;
        this.subscriptions = subscriptions;
        this.notifier = notifier;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        if (props.forecastOnStartup()) safeRefresh();
    }

    @Scheduled(fixedDelayString = "${baadhi.forecast-refresh-ms}", initialDelayString = "${baadhi.forecast-refresh-ms}")
    public void scheduledRefresh() {
        safeRefresh();
    }

    private void safeRefresh() {
        try {
            refresh();
        } catch (Exception e) {
            log.warn("Forecast refresh failed: {}", e.getMessage());
        }
    }

    /** @return the alerts created by this run */
    public List<Alert> refresh() {
        Map<String, Object> result = ml.post().uri("/forecast/run?save=true").retrieve()
                .body(new ParameterizedTypeReference<>() {});
        if (result == null || !Boolean.TRUE.equals(result.get("saved"))) {
            throw new IllegalStateException("ML API did not save the forecast: " + result);
        }
        List<Alert> created = new ArrayList<>();
        for (Document station : data.stations()) {
            Document worst = worstForecast(data.latestLiveForecasts(station.getString("_id")));
            if (worst == null) continue;
            RiskLevel level = RiskLevel.parse(worst.getString("riskLevel"));
            if (level == RiskLevel.NORMAL) continue;
            LocalDate target = LocalDate.parse(dateOf(worst.get("targetDate")));
            if (alerts.existsByStationIdAndLevelAndTargetDate(station.getString("_id"), level, target)) continue;
            created.add(createAndSend(station, level, target, worst));
        }
        log.info("Forecast refreshed, {} new alert(s)", created.size());
        return created;
    }

    static Document worstForecast(List<Document> forecasts) {
        Document worst = null;
        for (Document f : forecasts) {
            if (worst == null || RiskLevel.parse(f.getString("riskLevel")).ordinal()
                    > RiskLevel.parse(worst.getString("riskLevel")).ordinal()) {
                worst = f;
            }
        }
        return worst;
    }

    private Alert createAndSend(Document station, RiskLevel level, LocalDate target, Document forecast) {
        AlertMessageService.Place place = place(station);
        AlertMessageService.Message general = messages.build(place, level, target, Audience.GENERAL);
        Alert alert = alerts.save(new Alert(null, station.getString("_id"), level, target,
                ((Number) forecast.get("horizonDays")).intValue(),
                ((Number) forecast.get("predicted")).doubleValue(), general.ne(), general.en(), Instant.now()));
        for (Subscription sub : subscriptions.findByStationId(station.getString("_id"))) {
            notifier.deliver(sub, alert, messages.build(place, level, target, sub.audience()).ne());
        }
        return alert;
    }

    public static AlertMessageService.Place place(Document station) {
        return new AlertMessageService.Place(station.getString("nameNe"), station.getString("name"),
                station.getString("riverNe"), station.getString("river"));
    }

    static String dateOf(Object o) {
        if (o instanceof java.util.Date d) return d.toInstant().atZone(java.time.ZoneOffset.UTC).toLocalDate().toString();
        String s = String.valueOf(o);
        return s.length() >= 10 ? s.substring(0, 10) : s;
    }
}

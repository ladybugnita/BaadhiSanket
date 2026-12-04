package np.baadhisanket.service;

import org.bson.Document;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class BasinDataService {

    private final MongoTemplate mongo;

    public BasinDataService(MongoTemplate mongo) {
        this.mongo = mongo;
    }

    public List<Document> stations() {
        return mongo.find(new Query().with(Sort.by("order")), Document.class, "stations");
    }

    public Optional<Document> station(String id) {
        return Optional.ofNullable(mongo.findById(id, Document.class, "stations"));
    }

    public Optional<Document> latestObservation(String stationId) {
        Query q = Query.query(Criteria.where("stationId").is(stationId)).with(Sort.by(Sort.Direction.DESC, "date")).limit(1);
        return Optional.ofNullable(mongo.findOne(q, Document.class, "observations"));
    }

    public List<Document> latestLiveForecasts(String stationId) {
        Query last = Query.query(Criteria.where("stationId").is(stationId).and("type").is("live"))
                .with(Sort.by(Sort.Direction.DESC, "issuedOn")).limit(1);
        Document top = mongo.findOne(last, Document.class, "forecasts");
        if (top == null) return List.of();
        Query run = Query.query(Criteria.where("stationId").is(stationId).and("type").is("live")
                .and("issuedOn").is(top.get("issuedOn"))).with(Sort.by("horizonDays"));
        return mongo.find(run, Document.class, "forecasts");
    }

    public List<Map<String, Object>> series(String stationId, LocalDate from, LocalDate to) {
        Date f = Date.from(from.atStartOfDay().toInstant(ZoneOffset.UTC));
        Date t = Date.from(to.plusDays(4).atStartOfDay().toInstant(ZoneOffset.UTC));
        Map<String, Map<String, Object>> byDay = new LinkedHashMap<>();

        Query obs = Query.query(Criteria.where("stationId").is(stationId).and("date").gte(f).lte(t)).with(Sort.by("date"));
        for (Document d : mongo.find(obs, Document.class, "observations")) {
            String day = day(d.getDate("date"));
            byDay.computeIfAbsent(day, k -> new LinkedHashMap<>(Map.of("date", k))).put("observed", d.get("discharge"));
        }
        Query fc = Query.query(Criteria.where("stationId").is(stationId).and("targetDate").gte(f).lte(t))
                .with(Sort.by("targetDate", "issuedOn"));
        for (Document d : mongo.find(fc, Document.class, "forecasts")) {
            String day = day(d.getDate("targetDate"));
            int h = ((Number) d.get("horizonDays")).intValue();
            Map<String, Object> row = byDay.computeIfAbsent(day, k -> new LinkedHashMap<>(Map.of("date", k)));
            row.put("predicted_h" + h, d.get("predicted"));
            row.put("baseline_h" + h, d.get("baseline"));
            if ("live".equals(d.getString("type"))) {
                row.put("live", true);
                if (d.get("predictedRainfc") != null) row.put("rainfc_h" + h, d.get("predictedRainfc"));
            }
        }
        Query rf = Query.query(Criteria.where("stationId").is(stationId).and("targetDate").gte(f).lte(t));
        for (Document d : mongo.find(rf, Document.class, "rainfc_backtest")) {
            String day = day(d.getDate("targetDate"));
            int h = ((Number) d.get("horizonDays")).intValue();
            byDay.computeIfAbsent(day, k -> new LinkedHashMap<>(Map.of("date", k))).put("rainfc_h" + h, d.get("predicted"));
        }
        List<Map<String, Object>> out = new ArrayList<>(byDay.values());
        out.sort((a, b) -> ((String) a.get("date")).compareTo((String) b.get("date")));
        return out;
    }

    public List<Document> metrics() {
        return mongo.find(new Query().with(Sort.by("station_id", "horizon_days")), Document.class, "metrics");
    }

    public Optional<Document> eventAnalysis() {
        return Optional.ofNullable(mongo.findById("latest", Document.class, "event_analysis"));
    }

    public Optional<Document> rainForecastEvaluation() {
        return Optional.ofNullable(mongo.findById("rain_forecast", Document.class, "event_analysis"));
    }

    public List<Document> incidents(String hazard) {
        Query q = hazard == null || hazard.isBlank() ? new Query() : Query.query(Criteria.where("hazard").is(hazard));
        return mongo.find(q.with(Sort.by(Sort.Direction.DESC, "date")), Document.class, "incidents");
    }

    private static String day(Date d) {
        return d.toInstant().atZone(ZoneOffset.UTC).toLocalDate().toString();
    }
}

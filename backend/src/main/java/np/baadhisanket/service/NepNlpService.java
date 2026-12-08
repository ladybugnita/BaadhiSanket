package np.baadhisanket.service;

import np.baadhisanket.config.BaadhiProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class NepNlpService {

    static final List<String> HAZARD_WORDS = List.of(
            "बाढी", "पहिरो", "डुबान", "हिमताल", "हिमनदी", "विस्फोट", "भारी वर्षा", "अविरल वर्षा", "उद्धार", "बेपत्ता", "flood", "landslide", "glof", "inundation", "heavy rain");
   
            /** Places in the Trishuli / Bhote Koshi basin. */
    static final List<String> BASIN_PLACES = List.of(
            "रसुवा", "नुवाकोट", "त्रिशूली", "भोटेकोशी", "स्याफ्रुबेसी", "रसुवागढी", "बेत्रावती", "देवीघाट", "बिदुर",
            "धुन्चे", "लाङटाङ", "पासाङल्हामु", "rasuwa", "nuwakot", "trishuli", "bhote koshi", "syafrubesi",
            "rasuwagadhi", "betrawati", "devighat", "bidur", "dhunche", "langtang", "pasang lhamu");

    public static class Unavailable extends RuntimeException {
        public Unavailable(String msg) {
            super(msg);
        }
    }

    private static final Logger log = LoggerFactory.getLogger(NepNlpService.class);

    private final BaadhiProperties props;
    private final RestClient client;

    public NepNlpService(BaadhiProperties props) {
        this.props = props;
        SimpleClientHttpRequestFactory f = new SimpleClientHttpRequestFactory();
        f.setConnectTimeout(5_000);
        f.setReadTimeout(300_000); // the first translation loads a 600M-parameter model on CPU
        this.client = props.nepnlpEnabled()
                ? RestClient.builder().baseUrl(props.nepnlpUrl()).requestFactory(f).build() : null;
    }

    public boolean enabled() {
        return client != null;
    }

    public Map<String, Object> info() {
        return get("/info");
    }

    public String translateToNepali(String english) {
        Map<String, Object> r = post("/translate", Map.of("text", english, "source", "en", "target", "ne"));
        if (Boolean.FALSE.equals(r.get("available"))) {
            throw new Unavailable("NepNLP translation model is not loaded yet.");
        }
        return (String) r.get("translation");
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> spellcheck(String nepali) {
        Map<String, Object> r = post("/spellcheck", Map.of("text", nepali));
        List<Map<String, Object>> flagged = new ArrayList<>();
        for (Map<String, Object> t : (List<Map<String, Object>>) r.getOrDefault("tokens", List.of())) {
            String tok = String.valueOf(t.get("token"));
            if (!Boolean.TRUE.equals(t.get("is_correct")) && tok.codePoints().anyMatch(NepNlpService::isDevanagariLetter)) {
                flagged.add(Map.of("token", tok, "suggestions", t.getOrDefault("suggestions", List.of())));
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("flagged", flagged);
        out.put("numFlagged", flagged.size());
        return out;
    }

    public Map<String, Object> checkNews(String text) {
        Map<String, Object> topic = post("/news/classify", Map.of("text", text));
        String lower = text.toLowerCase();
        List<String> hazards = HAZARD_WORDS.stream().filter(lower::contains).toList();
        List<String> places = BASIN_PLACES.stream().filter(lower::contains).toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("topic", topic);
        out.put("hazardWords", hazards);
        out.put("basinPlaces", places);
        out.put("floodRelated", !hazards.isEmpty());
        out.put("inBasin", !places.isEmpty());
        out.put("note", "NepNLP's topics are economy, sports, technology, entertainment and politics, with no "
                + "disaster class. Flood relevance comes from the keyword check, not from the topic.");
        return out;
    }

    private static boolean isDevanagariLetter(int cp) {
        return cp >= 0x0900 && cp <= 0x097F && !(cp >= 0x0966 && cp <= 0x096F) && cp != 0x0964 && cp != 0x0965;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> get(String path) {
        requireEnabled();
        try {
            return client.get().uri(path).retrieve().body(Map.class);
        } catch (RestClientException e) {
            log.warn("NepNLP call to {} failed: {}", props.nepnlpUrl(), e.getMessage());
            throw new Unavailable("NepNLP is not reachable right now.");
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> post(String path, Map<String, Object> body) {
        requireEnabled();
        try {
            return client.post().uri(path).body(body).retrieve().body(Map.class);
        } catch (RestClientException e) {
            log.warn("NepNLP call to {} failed: {}", props.nepnlpUrl(), e.getMessage());
            throw new Unavailable("NepNLP is not reachable right now.");
        }
    }

    private void requireEnabled() {
        if (client == null) {
            throw new Unavailable("NepNLP is off. Set NEPNLP_URL (e.g. start Docker with --profile nlp).");
        }
    }
}

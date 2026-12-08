package np.baadhisanket.service;

import np.baadhisanket.config.BaadhiProperties;
import np.baadhisanket.model.Audience;
import np.baadhisanket.model.Documents.Subscription;
import np.baadhisanket.model.Repositories.SubscriptionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;


@Service
public class TelegramBotService {

    private static final Logger log = LoggerFactory.getLogger(TelegramBotService.class);
    private static final String HELP = """
            नमस्ते! बाढी सङ्केत (अनुसन्धान प्रोटोटाइप)।
            सदस्य बन्न लेख्नुहोस्: /subscribe <स्टेशन> <समूह>
            स्टेशन: rasuwagadhi, syafrubesi, betrawati, devighat
            समूह: general, riverside, traveller, school
            उदाहरण: /subscribe betrawati riverside
            आधिकारिक सूचनाका लागि DHM र NDRRMA को चेतावनी पालना गर्नुहोस्।""";

    private final BaadhiProperties props;
    private final SubscriptionRepository subscriptions;
    private final BasinDataService data;
    private final NotificationService notifier;
    private final RestClient telegram = RestClient.create("https://api.telegram.org");
    private long offset = 0;

    public TelegramBotService(BaadhiProperties props, SubscriptionRepository subscriptions,
                              BasinDataService data, NotificationService notifier) {
        this.props = props;
        this.subscriptions = subscriptions;
        this.data = data;
        this.notifier = notifier;
    }

    @Scheduled(fixedDelay = 5000)
    @SuppressWarnings("unchecked")
    public void poll() {
        if (!props.telegramEnabled()) return;
        try {
            Map<String, Object> res = telegram.get()
                    .uri("/bot{t}/getUpdates?timeout=0&offset={o}", props.telegramBotToken(), offset)
                    .retrieve().body(new ParameterizedTypeReference<>() {});
            if (res == null) return;
            for (Map<String, Object> u : (List<Map<String, Object>>) res.getOrDefault("result", List.of())) {
                offset = ((Number) u.get("update_id")).longValue() + 1;
                Map<String, Object> msg = (Map<String, Object>) u.get("message");
                if (msg == null || msg.get("text") == null) continue;
                String chatId = String.valueOf(((Map<String, Object>) msg.get("chat")).get("id"));
                notifier.sendTelegram(chatId, handle(chatId, (String) msg.get("text")));
            }
        } catch (Exception e) {
            log.debug("Telegram poll failed: {}", notifier.redact(e.getMessage()));
        }
    }

    String handle(String chatId, String text) {
        if (text.isBlank() || text.length() > 200) return HELP;
        String[] parts = text.trim().toLowerCase(Locale.ROOT).split("\\s+");
        if (!parts[0].startsWith("/subscribe")) return HELP;
        if (parts.length < 2 || data.station(parts[1]).isEmpty()) return "स्टेशन भेटिएन।\n" + HELP;
        Audience audience = Audience.GENERAL;
        if (parts.length >= 3) {
            try {
                audience = Audience.valueOf(parts[2].toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                return "समूह भेटिएन।\n" + HELP;
            }
        }
        if (!subscriptions.existsByTelegramChatIdAndStationId(chatId, parts[1])) {
            subscriptions.save(new Subscription(null, "telegram", null, chatId, parts[1], audience, Instant.now()));
        }
        return "धन्यवाद! " + parts[1] + " स्टेशनको बाढी सूचना तपाईंलाई पठाइनेछ।";
    }
}

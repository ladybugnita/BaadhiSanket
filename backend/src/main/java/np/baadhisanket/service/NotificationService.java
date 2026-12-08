package np.baadhisanket.service;

import np.baadhisanket.config.BaadhiProperties;
import np.baadhisanket.model.Documents.Alert;
import np.baadhisanket.model.Documents.SmsLog;
import np.baadhisanket.model.Documents.Subscription;
import np.baadhisanket.model.Repositories.SmsLogRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.Map;

@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    private final SmsLogRepository smsLog;
    private final BaadhiProperties props;
    private final RestClient telegram = RestClient.create("https://api.telegram.org");

    public NotificationService(SmsLogRepository smsLog, BaadhiProperties props) {
        this.smsLog = smsLog;
        this.props = props;
    }

    public void deliver(Subscription sub, Alert alert, String message) {
        if (sub.phone() != null && !sub.phone().isBlank()) {
            smsLog.save(new SmsLog(null, sub.id(), mask(sub.phone()), "SMS (simulated)", alert.stationId(),
                    alert.level(), sub.audience(), message, "SIMULATED", Instant.now()));
        }
        if (sub.telegramChatId() != null && !sub.telegramChatId().isBlank()) {
            String status = sendTelegram(sub.telegramChatId(), message) ? "SENT" : "FAILED_OR_DISABLED";
            smsLog.save(new SmsLog(null, sub.id(), "telegram:" + mask(sub.telegramChatId()), "TELEGRAM", alert.stationId(),
                    alert.level(), sub.audience(), message, status, Instant.now()));
        }
    }

    public boolean sendTelegram(String chatId, String text) {
        if (!props.telegramEnabled()) return false;
        try {
            telegram.post().uri("/bot{token}/sendMessage", props.telegramBotToken())
                    .body(Map.of("chat_id", chatId, "text", text))
                    .retrieve().toBodilessEntity();
            return true;
        } catch (Exception e) {
            log.warn("Telegram send failed: {}", redact(e.getMessage()));
            return false;
        }
    }

    /** Removes the bot token from text before it is logged (client errors include the request URL). */
    String redact(String text) {
        if (text == null || !props.telegramEnabled()) return text;
        return text.replace(props.telegramBotToken(), "<token>");
    }

    static String mask(String phone) {
        String p = phone.replaceAll("\\s", "");
        return p.length() <= 3 ? "***" : "*".repeat(p.length() - 3) + p.substring(p.length() - 3);
    }
}

package np.baadhisanket.model;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.time.LocalDate;

public final class Documents {
    private Documents() {
    }

    @Document("alerts")
    public record Alert(
            @Id String id,
            String stationId,
            RiskLevel level,
            LocalDate targetDate,
            int horizonDays,
            double predictedDischarge,
            String messageNe,
            String messageEn,
            Instant createdAt) {
    }

    @Document("subscriptions")
    public record Subscription(
            @Id String id,
            @NotBlank @Size(max = 60) @Pattern(regexp = "[^\\p{Cntrl}<>]*", message = "invalid characters") String name,
            @Size(max = 20) @Pattern(regexp = "(\\+?[0-9 ]{7,19})?", message = "phone must be digits only") String phone,
            @Size(max = 20) @Pattern(regexp = "(-?[0-9]{1,19})?", message = "Telegram chat id must be a number") String telegramChatId,
            @NotBlank @Size(max = 40) String stationId,
            @NotNull Audience audience,
            Instant createdAt) {
    }

    @Document("sms_log")
    public record SmsLog(
            @Id String id,
            String subscriptionId,
            String recipient,
            String channel,
            String stationId,
            RiskLevel level,
            Audience audience,
            String message,
            String status,
            Instant sentAt) {
    }

    @Document("community_reports")
    public record CommunityReport(
            @Id String id,
            @NotNull @DecimalMin("26.3") @DecimalMax("30.5") Double lat,
            @NotNull @DecimalMin("80.0") @DecimalMax("88.3") Double lon,
            @NotBlank @Size(max = 40) String observation,
            @Size(max = 300) @Pattern(regexp = "[^\\p{Cntrl}]*", message = "invalid characters") String note,
            Instant reportedAt,
            boolean verified) {
    }
}

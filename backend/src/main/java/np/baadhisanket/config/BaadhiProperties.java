package np.baadhisanket.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "baadhi")
public record BaadhiProperties(
        String mlApiUrl,
        long forecastRefreshMs,
        boolean forecastOnStartup,
        String telegramBotToken,
        String corsOrigins,
        String nepnlpUrl,
        String adminToken,
        Integer writeRequestsPerMinute) {

    public boolean adminTokenRequired() {
        return adminToken != null && !adminToken.isBlank();
    }

    public int writeLimitPerMinute() {
        return writeRequestsPerMinute == null || writeRequestsPerMinute < 1 ? 20 : writeRequestsPerMinute;
    }

    public boolean telegramEnabled() {
        return telegramBotToken != null && !telegramBotToken.isBlank();
    }

    public boolean nepnlpEnabled() {
        return nepnlpUrl != null && !nepnlpUrl.isBlank();
    }
}

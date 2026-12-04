package np.baadhisanket.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "baadhi")
public record BaadhiProperties(
        String mlApiUrl,
        long forecastRefreshMs,
        boolean forecastOnStartup,
        String telegramBotToken,
        String corsOrigins,
        String nepnlpUrl) {

    public boolean telegramEnabled() {
        return telegramBotToken != null && !telegramBotToken.isBlank();
    }

    public boolean nepnlpEnabled() {
        return nepnlpUrl != null && !nepnlpUrl.isBlank();
    }
}

package np.baadhisanket.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final BaadhiProperties props;

    public WebConfig(BaadhiProperties props) {
        this.props = props;
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOrigins(props.corsOrigins().split(","))
                .allowedMethods("GET", "POST")
                .allowedHeaders("Content-Type", "X-Admin-Token");
    }

    @Bean
    public RestClient mlRestClient() {
        SimpleClientHttpRequestFactory f = new SimpleClientHttpRequestFactory();
        f.setConnectTimeout(10_000);
        f.setReadTimeout(180_000); 
        return RestClient.builder().baseUrl(props.mlApiUrl()).requestFactory(f).build();
    }
}

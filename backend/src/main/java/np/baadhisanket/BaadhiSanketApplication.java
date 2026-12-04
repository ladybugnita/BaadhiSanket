package np.baadhisanket;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.data.mongodb.repository.config.EnableMongoRepositories;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
@ConfigurationPropertiesScan
@EnableMongoRepositories(considerNestedRepositories = true)
public class BaadhiSanketApplication {
    public static void main(String[] args) {
        SpringApplication.run(BaadhiSanketApplication.class, args);
    }
}

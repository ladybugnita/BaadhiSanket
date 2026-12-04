package np.baadhisanket.model;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.LocalDate;
import java.util.List;

public final class Repositories {
    private Repositories() {
    }

    public interface AlertRepository extends MongoRepository<Documents.Alert, String> {
        List<Documents.Alert> findByOrderByCreatedAtDesc(Pageable page);

        List<Documents.Alert> findByStationIdOrderByCreatedAtDesc(String stationId, Pageable page);

        boolean existsByStationIdAndLevelAndTargetDate(String stationId, RiskLevel level, LocalDate targetDate);
    }

    public interface SubscriptionRepository extends MongoRepository<Documents.Subscription, String> {
        List<Documents.Subscription> findByStationId(String stationId);

        boolean existsByTelegramChatIdAndStationId(String chatId, String stationId);
    }

    public interface SmsLogRepository extends MongoRepository<Documents.SmsLog, String> {
        List<Documents.SmsLog> findByOrderBySentAtDesc(Pageable page);
    }

    public interface CommunityReportRepository extends MongoRepository<Documents.CommunityReport, String> {
        List<Documents.CommunityReport> findByOrderByReportedAtDesc(Pageable page);
    }
}

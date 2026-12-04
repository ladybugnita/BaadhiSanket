package np.baadhisanket.service;

import np.baadhisanket.model.Audience;
import np.baadhisanket.model.RiskLevel;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AlertMessageServiceTest {

    private final AlertMessageService svc = new AlertMessageService();
    private final AlertMessageService.Place trishuli =
            new AlertMessageService.Place("बेत्रावती", "Betrawati", "त्रिशूली", "Trishuli");

    @Test
    void dangerTomorrowGeneralMatchesSpecExample() {
        LocalDate tomorrow = LocalDate.now(AlertMessageService.NEPAL).plusDays(1);
        var m = svc.build(trishuli, RiskLevel.DANGER, tomorrow, Audience.GENERAL);
        assertTrue(m.ne().startsWith("भोलि त्रिशूली नदीमा (बेत्रावती) बाढीको खतरा उच्च छ। नदी किनार नजानुहोस्।"), m.ne());
        assertTrue(m.en().contains("tomorrow"));
        assertTrue(m.ne().endsWith(AlertMessageService.FOOTER_NE));
    }

    @Test
    void everyLevelAndAudienceHasAMessage() {
        LocalDate d = LocalDate.now(AlertMessageService.NEPAL).plusDays(2);
        for (RiskLevel l : RiskLevel.values()) {
            for (Audience a : Audience.values()) {
                var m = svc.build(trishuli, l, d, a);
                assertTrue(m.ne().startsWith("पर्सि"), m.ne());
                assertTrue(!m.ne().contains("{") && !m.en().contains("{"), "unfilled placeholder: " + m);
            }
        }
    }

    @Test
    void nepaliDigits() {
        assertEquals("२०२६-१२-०५", AlertMessageService.toNepaliDigits("2026-12-05"));
    }
}

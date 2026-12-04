package np.baadhisanket.service;

import np.baadhisanket.model.Audience;
import np.baadhisanket.model.RiskLevel;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.EnumMap;
import java.util.Map;

@Service
public class AlertMessageService {

    public static final ZoneId NEPAL = ZoneId.of("Asia/Kathmandu");

    public static final String FOOTER_NE =
            "यो अनुसन्धान प्रोटोटाइप हो। आधिकारिक सूचनाका लागि DHM र NDRRMA को चेतावनी पालना गर्नुहोस्। आपतकालमा १०० मा फोन गर्नुहोस्।";
    public static final String FOOTER_EN =
            "Research prototype. Follow official DHM and NDRRMA warnings. In an emergency call 100.";

    public record Message(String ne, String en) {
    }

    public record Place(String nameNe, String nameEn, String riverNe, String riverEn) {
    }

    private record Template(String ne, String en) {
    }

    private final Map<RiskLevel, Map<Audience, Template>> templates = new EnumMap<>(RiskLevel.class);

    public AlertMessageService() {
        Map<Audience, Template> danger = new EnumMap<>(Audience.class);
        danger.put(Audience.GENERAL, new Template(
                "{when} {river} नदीमा ({place}) बाढीको खतरा उच्च छ। नदी किनार नजानुहोस्।",
                "High flood risk on the {riverEn} River ({placeEn}) {whenEn}. Stay away from the riverbank."));
        danger.put(Audience.RIVERSIDE, new Template(
                "{when} {river} नदीमा ठूलो बाढी आउन सक्छ। नदी किनारका घरका मानिसहरू अग्लो र सुरक्षित ठाउँमा जानुहोस्। बालबालिका, वृद्ध र अपाङ्गता भएका व्यक्तिलाई पहिले सार्नुहोस्।",
                "A big flood may come on the {riverEn} River {whenEn}. Riverside households, move to high and safe ground. Move children, older people and people with disabilities first."));
        danger.put(Audience.TRAVELLER, new Template(
                "{when} {place} क्षेत्रमा बाढी र पहिरोको उच्च खतरा छ। पासाङल्हामु राजमार्गको यात्रा सम्भव भए स्थगित गर्नुहोस्। नदी वा खोला तर्ने प्रयास नगर्नुहोस्।",
                "High flood and landslide risk around {placeEn} {whenEn}. Postpone travel on the Pasang Lhamu Highway if you can. Do not try to cross rivers or streams."));
        danger.put(Audience.SCHOOL, new Template(
                "{when} {river} नदीमा बाढीको उच्च खतरा छ। विद्यार्थीलाई नदी किनार नपठाउनुहोस्। आवश्यक परे विद्यालय बन्द गर्ने वा विद्यार्थीलाई सुरक्षित रूपमा घर पठाउने तयारी गर्नुहोस्।",
                "High flood risk on the {riverEn} River {whenEn}. Keep students away from the riverbank. Be ready to close the school or send students home safely if needed."));

        Map<Audience, Template> warning = new EnumMap<>(Audience.class);
        warning.put(Audience.GENERAL, new Template(
                "{when} {river} नदीको पानी बढ्न सक्छ ({place})। नदी किनारमा सावधान रहनुहोस्।",
                "The {riverEn} River may rise {whenEn} ({placeEn}). Be careful near the riverbank."));
        warning.put(Audience.RIVERSIDE, new Template(
                "{when} {river} नदीको पानी बढ्न सक्छ। जरुरी कागजपत्र र सामान झोलामा तयार राख्नुहोस्। सुरक्षित ठाउँ जाने बाटो परिवारलाई बताउनुहोस्।",
                "The {riverEn} River may rise {whenEn}. Pack important documents and items in a bag. Tell your family the way to a safe place."));
        warning.put(Audience.TRAVELLER, new Template(
                "{when} {place} क्षेत्रमा नदीको पानी बढ्न सक्छ। यात्रा अघि बाटोको अवस्था बुझ्नुहोस्। पहिरो जाने ठाउँमा नरोकिनुहोस्।",
                "The river may rise around {placeEn} {whenEn}. Check road conditions before you travel. Do not stop at landslide-prone spots."));
        warning.put(Audience.SCHOOL, new Template(
                "{when} {river} नदीको पानी बढ्न सक्छ। विद्यार्थीलाई नदी किनार नजान भन्नुहोस्।",
                "The {riverEn} River may rise {whenEn}. Tell students not to go to the riverbank."));

        Map<Audience, Template> normal = new EnumMap<>(Audience.class);
        Template calm = new Template(
                "{when} {river} नदीमा ({place}) बाढीको खतरा कम छ। तर पानी परिरहेमा सचेत रहनुहोस्।",
                "Low flood risk on the {riverEn} River ({placeEn}) {whenEn}. If it keeps raining, stay alert.");
        for (Audience a : Audience.values()) normal.put(a, calm);

        templates.put(RiskLevel.DANGER, danger);
        templates.put(RiskLevel.WARNING, warning);
        templates.put(RiskLevel.NORMAL, normal);
    }

    public Message build(Place place, RiskLevel level, LocalDate targetDate, Audience audience) {
        int days = (int) ChronoUnit.DAYS.between(LocalDate.now(NEPAL), targetDate);
        Template t = templates.get(level).get(audience);
        String ne = fill(t.ne(), place, whenNe(days, targetDate), whenEn(days, targetDate));
        String en = fill(t.en(), place, whenNe(days, targetDate), whenEn(days, targetDate));
        return new Message(capitalise(ne) + " " + FOOTER_NE, capitalise(en) + " " + FOOTER_EN);
    }

    private static String fill(String tpl, Place p, String whenNe, String whenEn) {
        return tpl.replace("{when}", whenNe).replace("{whenEn}", whenEn)
                .replace("{river}", p.riverNe()).replace("{riverEn}", p.riverEn())
                .replace("{place}", p.nameNe()).replace("{placeEn}", p.nameEn());
    }

    static String whenNe(int days, LocalDate date) {
        return switch (days) {
            case 0 -> "आज";
            case 1 -> "भोलि";
            case 2 -> "पर्सि";
            default -> days < 0 ? "हालै" : toNepaliDigits(date.toString()) + " सम्ममा";
        };
    }

    static String whenEn(int days, LocalDate date) {
        return switch (days) {
            case 0 -> "today";
            case 1 -> "tomorrow";
            case 2 -> "the day after tomorrow";
            default -> days < 0 ? "recently" : "by " + date;
        };
    }

    private static String capitalise(String s) {
        return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    public static String toNepaliDigits(String s) {
        StringBuilder sb = new StringBuilder(s.length());
        for (char c : s.toCharArray()) {
            sb.append(c >= '0' && c <= '9' ? (char) ('०' + (c - '0')) : c);
        }
        return sb.toString();
    }
}

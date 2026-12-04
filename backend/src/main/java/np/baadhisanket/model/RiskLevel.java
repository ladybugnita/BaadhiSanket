package np.baadhisanket.model;

public enum RiskLevel {
    NORMAL, WARNING, DANGER;

    public static RiskLevel parse(String s) {
        if (s == null) return NORMAL;
        try {
            return valueOf(s.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return NORMAL;
        }
    }
}

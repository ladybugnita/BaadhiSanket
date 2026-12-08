package np.baadhisanket.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import np.baadhisanket.config.BaadhiProperties;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.InetAddress;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Basic abuse protection for the public API: caps the size of request bodies, limits how many
 * write requests (POST) one client can make per minute, and adds safe response headers.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestGuardFilter extends OncePerRequestFilter {

    static final long MAX_BODY_BYTES = 16 * 1024;
    private static final int MAX_TRACKED_CLIENTS = 50_000;

    private record Window(long minute, AtomicInteger count) {
    }

    private final BaadhiProperties props;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    public RequestGuardFilter(BaadhiProperties props) {
        this.props = props;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader("Cache-Control", "no-store");

        if ("POST".equalsIgnoreCase(req.getMethod())) {
            if (req.getContentLengthLong() > MAX_BODY_BYTES || req.getHeader("Transfer-Encoding") != null) {
                reject(res, HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE, "request body too large");
                return;
            }
            if (!allow(clientIp(req))) {
                res.setHeader("Retry-After", "60");
                reject(res, 429, "too many requests, try again in a minute");
                return;
            }
        }
        chain.doFilter(req, res);
    }

    boolean allow(String ip) {
        long minute = System.currentTimeMillis() / 60_000;
        if (windows.size() > MAX_TRACKED_CLIENTS) windows.values().removeIf(w -> w.minute() < minute);
        Window w = windows.compute(ip, (k, old) -> old == null || old.minute() != minute
                ? new Window(minute, new AtomicInteger()) : old);
        return w.count().incrementAndGet() <= props.writeLimitPerMinute();
    }

    /** Trusts X-Real-IP only when the request comes from a proxy on this machine or the private network. */
    static String clientIp(HttpServletRequest req) {
        String remote = req.getRemoteAddr();
        String forwarded = req.getHeader("X-Real-IP");
        if (forwarded != null && !forwarded.isBlank() && isLocal(remote)) {
            return forwarded.trim().length() > 64 ? remote : forwarded.trim();
        }
        return remote;
    }

    private static boolean isLocal(String addr) {
        try {
            InetAddress a = InetAddress.getByName(addr);
            return a.isLoopbackAddress() || a.isSiteLocalAddress();
        } catch (Exception e) {
            return false;
        }
    }

    private static void reject(HttpServletResponse res, int status, String message) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json");
        res.getWriter().write("{\"message\":\"" + message + "\"}");
    }
}

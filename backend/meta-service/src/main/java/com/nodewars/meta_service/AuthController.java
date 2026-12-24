package com.nodewars.meta_service;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.*;
import com.nimbusds.jwt.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.text.ParseException;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
class AuthController {
    private static final Duration TTL = Duration.ofHours(2);
    private final JdbcTemplate db;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(12);
    private final String dummy = passwords.encode(UUID.randomUUID().toString());
    private final byte[] key;
    private final boolean secure;

    AuthController(JdbcTemplate db, @Value("${JWT_SECRET:}") String secret,
                   @Value("${COOKIE_SECURE:false}") boolean secure) {
        this.db = db;
        this.secure = secure;
        key = secret.isBlank() ? new SecureRandom().generateSeed(32) : Base64.getDecoder().decode(secret);
        if (key.length < 32) throw new IllegalArgumentException("JWT_SECRET requires at least 32 bytes");
    }

    record Credentials(String username, String password) {
        void validate() {
            if (username == null || !username.matches("[a-zA-Z0-9_]{3,24}") ||
                password == null || password.isBlank() || password.length() < 8 ||
                password.getBytes(StandardCharsets.UTF_8).length > 72) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            }
        }
    }
    record Player(long id, String username) {}
    private record Account(Player player, String hash) {}

    @PostMapping(value = "/register", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<Player> register(@RequestBody Credentials input) throws JOSEException {
        input.validate();
        try {
            Long id = db.queryForObject(
                "INSERT INTO players(username,password_hash) VALUES (?,?) RETURNING id",
                Long.class, input.username(), passwords.encode(input.password()));
            return session(new Player(id, input.username()), HttpStatus.CREATED);
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }

    @PostMapping(value = "/login", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<Player> login(@RequestBody Credentials input) throws JOSEException {
        input.validate();
        var rows = db.query("SELECT id,username,password_hash FROM players WHERE lower(username)=lower(?)",
            (rs, i) -> new Account(new Player(rs.getLong(1), rs.getString(2)), rs.getString(3)),
            input.username());
        if (!passwords.matches(input.password(), rows.isEmpty() ? dummy : rows.getFirst().hash())
                || rows.isEmpty()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return session(rows.getFirst().player(), HttpStatus.OK);
    }

    private ResponseEntity<Player> session(Player player, HttpStatus status) throws JOSEException {
        Instant now = Instant.now();
        var claims = new JWTClaimsSet.Builder().subject(Long.toString(player.id()))
            .issuer("nodewars").issueTime(Date.from(now)).expirationTime(Date.from(now.plus(TTL)))
            .jwtID(UUID.randomUUID().toString()).build();
        var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
        jwt.sign(new MACSigner(key));
        return ResponseEntity.status(status).header(HttpHeaders.SET_COOKIE, cookie(jwt.serialize(), TTL))
            .cacheControl(CacheControl.noStore()).body(player);
    }

    private String cookie(String value, Duration age) {
        return ResponseCookie.from("nw_session", value).httpOnly(true).secure(secure)
            .sameSite("Strict").path("/api").maxAge(age).build().toString();
    }

    @GetMapping("/me")
    ResponseEntity<Player> me(@CookieValue(name = "nw_session", defaultValue = "") String token) {
        var denied = new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        try {
            var jwt = SignedJWT.parse(token);
            if (!JWSAlgorithm.HS256.equals(jwt.getHeader().getAlgorithm()) ||
                !jwt.verify(new MACVerifier(key))) throw denied;
            var claims = jwt.getJWTClaimsSet();
            if (!"nodewars".equals(claims.getIssuer()) || claims.getExpirationTime() == null ||
                !claims.getExpirationTime().after(new Date())) throw denied;
            var player = db.query("SELECT id,username FROM players WHERE id=?",
                (rs, i) -> new Player(rs.getLong(1), rs.getString(2)),
                Long.parseLong(claims.getSubject())).stream().findFirst().orElseThrow(() -> denied);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(player);
        } catch (ParseException | JOSEException | IllegalArgumentException ex) {
            throw denied;
        }
    }

    record Profile(long id, String username, Instant registeredAt, long games,
                   long wins, long losses, long draws) {}

    @GetMapping("/profile")
    ResponseEntity<Profile> profile(@CookieValue(name = "nw_session", defaultValue = "") String token) {
        Player player = Objects.requireNonNull(me(token).getBody());
        Profile profile = db.queryForObject("""
            SELECT p.id, p.username, p.created_at, count(r.match_id),
                   count(*) FILTER (WHERE r.winner_id = p.id),
                   count(*) FILTER (WHERE r.winner_id <> p.id),
                   count(r.match_id) FILTER (WHERE r.winner_id IS NULL)
            FROM players p LEFT JOIN match_results r ON p.id IN (r.owner_id, r.guest_id)
            WHERE p.id = ? GROUP BY p.id
            """, (rs, i) -> new Profile(rs.getLong(1), rs.getString(2), rs.getTimestamp(3).toInstant(),
                    rs.getLong(4), rs.getLong(5), rs.getLong(6), rs.getLong(7)), player.id());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(profile);
    }

    @PostMapping(value = "/logout", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<Void> logout() {
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO)).build();
    }
}

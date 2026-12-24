package com.nodewars.meta_service;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import redis.clients.jedis.DefaultJedisClientConfig;
import redis.clients.jedis.HostAndPort;
import redis.clients.jedis.RedisClient;

@Component
@EnableScheduling
@ConditionalOnProperty(name = "nodewars.import-results", matchIfMissing = true)
class ResultImporter {
    private static final String QUEUE = "nodewars:results";
    private static final Logger log = LoggerFactory.getLogger(ResultImporter.class);
    private final RedisClient redis;
    private final JdbcTemplate db;
    private boolean offline;

    ResultImporter(JdbcTemplate db, @Value("${REDIS_ADDR:localhost:6379}") String address,
                   @Value("${REDIS_USER:}") String user, @Value("${REDIS_PASSWORD:}") String password) {
        this.db = db;
        var config = DefaultJedisClientConfig.builder().timeoutMillis(2000);
        if (!user.isEmpty()) config.user(user);
        if (!password.isEmpty()) config.password(password);
        redis = RedisClient.builder().hostAndPort(HostAndPort.from(address))
            .clientConfig(config.build()).build();
    }

    @Scheduled(fixedDelay = 500)
    void importResults() {
        try {
            for (String event : redis.zrange(QUEUE, 0, 63)) {
                // Acknowledge only after commit. Replaying a match cannot change the totals.
                try {
                    db.update("""
                        INSERT INTO match_results
                          (match_id, owner_id, guest_id, winner_id, owner_nodes, guest_nodes, turns, reason, finished_at)
                        SELECT id, owner, guest, winner, home, away, turns, reason, to_timestamp(finished / 1000.0)
                        FROM jsonb_to_record(?::jsonb) AS r(id text, owner bigint, guest bigint,
                          winner bigint, home int, away int, turns int, reason text, finished bigint)
                        ON CONFLICT (match_id) DO NOTHING
                        """, event);
                } catch (DataIntegrityViolationException invalid) {
                    redis.sadd(QUEUE + ":invalid", event);
                    log.warn("Saved an invalid match for review");
                }
                redis.zrem(QUEUE, event);
            }
            offline = false;
        } catch (RuntimeException e) {
            if (!offline) log.warn("Match import delayed, will retry", e);
            offline = true;
        }
    }

    @PreDestroy
    void close() {
        redis.close();
    }
}

package com.nodewars.meta_service;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@Transactional
class AuthIT {
    @Test
    void accountLifecycle(@Autowired WebApplicationContext context) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).build();
        var name = "user" + UUID.randomUUID().toString().substring(0, 8);
        var body = """
            {"username":"%s","password":"testing123"}
            """.formatted(name);
        var api = "/api/auth/";
        mvc.perform(get(api+"profile")).andExpect(status().isUnauthorized());
        mvc.perform(get(api+"me")).andExpect(status().isUnauthorized());
        mvc.perform(post(api+"register").contentType("application/json").content("{}"))
            .andExpect(status().isBadRequest());
        mvc.perform(post(api+"register").contentType("application/json").content(body))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.username").value(name))
            .andExpect(cookie().httpOnly("nw_session", true));
        mvc.perform(post(api+"login").contentType("application/json").content(body.replace("testing123","testing456")))
            .andExpect(status().isUnauthorized());
        var session = mvc.perform(post(api+"login").contentType("application/json").content(body))
            .andExpect(status().isOk()).andReturn().getResponse().getCookie("nw_session");
        mvc.perform(get(api+"me").cookie(session)).andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value(name));
        mvc.perform(get(api+"profile").cookie(session)).andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value(name))
            .andExpect(jsonPath("$.registeredAt").exists())
            .andExpect(jsonPath("$.games").value(0))
            .andExpect(jsonPath("$.passwordHash").doesNotExist());
        mvc.perform(get(api+"history")).andExpect(status().isUnauthorized());
        mvc.perform(get(api+"history").cookie(session)).andExpect(jsonPath("$.matches").isEmpty());
        mvc.perform(get(api+"leaderboard")).andExpect(status().isUnauthorized());
        mvc.perform(get(api+"leaderboard").cookie(session).param("page", "0"))
            .andExpect(status().isBadRequest());
        mvc.perform(get(api+"leaderboard").cookie(session))
            .andExpect(jsonPath("$.current").doesNotExist());
        var db = context.getBean(JdbcTemplate.class);
        long me = db.queryForObject("SELECT id FROM players WHERE username=?", Long.class, name);
        long other = db.queryForObject("INSERT INTO players(username,password_hash) VALUES (?,?) RETURNING id",
            Long.class, name+"B", "unused");
        for (int i = 0; i < 11; i++) {
            db.update("""
                INSERT INTO match_results(match_id, owner_id, guest_id, winner_id,
                    owner_nodes, guest_nodes, turns, reason, finished_at)
                VALUES (?, ?, ?, ?, 12, 4, 19, 'surrender', now())
                """, name + String.format("%02d", i), other, me, me);
        }
        mvc.perform(get(api+"history").cookie(session))
            .andExpect(jsonPath("$.matches.length()").value(10))
            .andExpect(jsonPath("$.matches[0].opponent").value(name+"B"))
            .andExpect(jsonPath("$.matches[0].outcome").value("win"))
            .andExpect(jsonPath("$.matches[0].myNodes").value(4))
            .andExpect(jsonPath("$.matches[9].id").value(name+"01"))
            .andExpect(jsonPath("$.hasMore").value(true));
        mvc.perform(get(api+"history").cookie(session).param("before", name+"01"))
            .andExpect(jsonPath("$.matches.length()").value(1))
            .andExpect(jsonPath("$.matches[0].id").value(name+"00"))
            .andExpect(jsonPath("$.hasMore").value(false));
        mvc.perform(get(api+"leaderboard").cookie(session).param("page", "999999"))
            .andExpect(jsonPath("$.leaders").isEmpty())
            .andExpect(jsonPath("$.current.username").value(name))
            .andExpect(jsonPath("$.current.games").value(11))
            .andExpect(jsonPath("$.current.points").value(33));
        mvc.perform(post(api+"logout").contentType("application/json").content("{}"))
            .andExpect(status().isNoContent()).andExpect(cookie().maxAge("nw_session", 0));
        mvc.perform(post(api+"register").contentType("application/json")
            .content(body.replace(name, name.toUpperCase()))).andExpect(status().isConflict());
    }
}

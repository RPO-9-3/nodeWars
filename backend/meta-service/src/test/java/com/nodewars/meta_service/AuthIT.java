package com.nodewars.meta_service;

import java.util.UUID;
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
        mvc.perform(post(api+"logout").contentType("application/json").content("{}"))
            .andExpect(status().isNoContent()).andExpect(cookie().maxAge("nw_session", 0));
        mvc.perform(post(api+"register").contentType("application/json")
            .content(body.replace(name, name.toUpperCase()))).andExpect(status().isConflict());
    }
}

package com.nodewars.meta_service;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest
class PostgresIT {
	@Test
	void postgresResponds(@Autowired JdbcTemplate jdbc) {
		assertEquals(1, jdbc.queryForObject("SELECT 1", Integer.class));
	}
}

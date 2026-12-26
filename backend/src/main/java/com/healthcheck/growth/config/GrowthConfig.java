package com.healthcheck.growth.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;
import java.time.ZoneId;

@Configuration
public class GrowthConfig {

    @Bean
    public Clock growthClock() {
        return Clock.system(ZoneId.of("Asia/Shanghai"));
    }
}
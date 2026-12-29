package com.healthcheck;

import com.healthcheck.config.AppProperties;
import com.healthcheck.config.ScorePublicityProperties;
import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.scheduling.annotation.EnableAsync;

import java.util.TimeZone;

@SpringBootApplication
@MapperScan({"com.healthcheck.mapper", "com.healthcheck.growth.mapper", "com.healthcheck.ext.mapper", "com.healthcheck.app.mapper"})
@EnableConfigurationProperties({AppProperties.class, ScorePublicityProperties.class})
@EnableAsync
public class HealthCheckApplication {

    public static void main(String[] args) {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"));
        SpringApplication.run(HealthCheckApplication.class, args);
    }
}

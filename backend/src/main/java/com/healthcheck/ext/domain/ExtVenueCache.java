package com.healthcheck.ext.domain;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class ExtVenueCache {
    private Long id;
    private String poiId;
    private String poiName;
    private String poiTypeCode;
    private String poiTypeName;
    private String address;
    private BigDecimal longitude;
    private BigDecimal latitude;
    private Integer distanceM;
    private String photoUrl;
    private String photoStatus;
    private LocalDateTime photoCheckedAt;
    private LocalDateTime ttlExpireAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
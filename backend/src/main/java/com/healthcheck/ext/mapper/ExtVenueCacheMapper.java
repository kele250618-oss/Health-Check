package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtVenueCache;
import org.apache.ibatis.annotations.*;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface ExtVenueCacheMapper {

    @Select("SELECT * FROM ext_venue_cache WHERE poi_id = #{poiId}")
    ExtVenueCache findByPoiId(String poiId);

    @Select("SELECT * FROM ext_venue_cache WHERE ttl_expire_at > #{now} ORDER BY id DESC LIMIT 500")
    List<ExtVenueCache> findUnexpired(LocalDateTime now);

    @Insert("INSERT INTO ext_venue_cache(poi_id, poi_name, poi_type_code, poi_type_name, address, longitude, latitude, " +
            "distance_m, photo_url, photo_status, photo_checked_at, ttl_expire_at) VALUES(#{poiId}, #{poiName}, #{poiTypeCode}, " +
            "#{poiTypeName}, #{address}, #{longitude}, #{latitude}, #{distanceM}, #{photoUrl}, #{photoStatus}, #{photoCheckedAt}, " +
            "#{ttlExpireAt}) ON DUPLICATE KEY UPDATE poi_name = VALUES(poi_name), poi_type_code = VALUES(poi_type_code), " +
            "poi_type_name = VALUES(poi_type_name), address = VALUES(address), longitude = VALUES(longitude), latitude = VALUES(latitude), " +
            "distance_m = VALUES(distance_m), photo_url = VALUES(photo_url), photo_status = VALUES(photo_status), " +
            "photo_checked_at = VALUES(photo_checked_at), ttl_expire_at = VALUES(ttl_expire_at)")
    int upsert(ExtVenueCache cache);

    @Delete("DELETE FROM ext_venue_cache WHERE ttl_expire_at <= #{now}")
    int deleteExpired(LocalDateTime now);
}
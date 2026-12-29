package com.healthcheck.ext.controller;

import com.healthcheck.ext.service.AmapVenueService;
import com.healthcheck.ext.service.AmapVenueService.SearchRequest;
import com.healthcheck.ext.service.AmapVenueService.SearchResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/ext/venues")
public class ExtVenueController {

    private final AmapVenueService venueService;

    public ExtVenueController(AmapVenueService venueService) {
        this.venueService = venueService;
    }

    @GetMapping("/search")
    public SearchResult search(@RequestParam(required = false) Double longitude,
                               @RequestParam(required = false) Double latitude,
                               @RequestParam(required = false) Integer radius,
                               @RequestParam(required = false) String keywords,
                               @RequestParam(required = false) String types,
                               @RequestParam(required = false) Integer limit,
                               @RequestParam(required = false) Integer page,
                               @RequestParam(required = false) Integer offset,
                               @RequestParam(required = false) String coordinateSystem,
                               @RequestParam(required = false) java.util.UUID searchId) {
        return venueService.search(new SearchRequest(longitude, latitude, radius, keywords, types, limit, page, offset, coordinateSystem, searchId));
    }
}

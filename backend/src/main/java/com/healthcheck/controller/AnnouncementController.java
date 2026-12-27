package com.healthcheck.controller;

import com.healthcheck.dto.AnnouncementRequest;
import com.healthcheck.dto.AnnouncementView;
import com.healthcheck.service.AnnouncementService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** 管理端系统公告：ADMIN 新建草稿、编辑、发布并群发、撤回。 */
@RestController
@RequestMapping("/api/v1/admin/announcements")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class AnnouncementController {

    private final AnnouncementService announcementService;

    @GetMapping
    public List<AnnouncementView> list() {
        return announcementService.list();
    }

    @PostMapping
    public AnnouncementView create(@Valid @RequestBody AnnouncementRequest request) {
        return announcementService.create(request);
    }

    @PutMapping("/{id}")
    public AnnouncementView update(@PathVariable Long id, @Valid @RequestBody AnnouncementRequest request) {
        return announcementService.update(id, request);
    }

    @PostMapping("/{id}/publish")
    public AnnouncementView publish(@PathVariable Long id) {
        return announcementService.publish(id);
    }

    @PostMapping("/{id}/revoke")
    public AnnouncementView revoke(@PathVariable Long id) {
        return announcementService.revoke(id);
    }

    @PostMapping("/{id}/restore")
    public AnnouncementView restore(@PathVariable Long id) {
        return announcementService.restore(id);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteDraft(@PathVariable Long id) {
        announcementService.deleteDraft(id);
        return ResponseEntity.noContent().build();
    }
}

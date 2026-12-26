package com.healthcheck.controller;

import com.healthcheck.dto.*;
import com.healthcheck.service.ClassService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/classes")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class AdminClassController {

    private final ClassService classService;

    @PostMapping
    public ClassView create(@Valid @RequestBody ClassRequest request) {
        return classService.create(request);
    }

    @PutMapping("/{id}")
    public ClassView update(@PathVariable Long id, @Valid @RequestBody ClassRequest request) {
        return classService.update(id, request);
    }

    @GetMapping("/{id}/candidates")
    public ClassCandidatesResponse candidates(@PathVariable Long id) {
        return classService.candidates(id);
    }

    @PostMapping("/{id}/students")
    public ClassMembersResponse addStudent(@PathVariable Long id, @Valid @RequestBody MemberRequest request) {
        return classService.addStudent(id, request.userId());
    }

    @DeleteMapping("/{id}/students/{userId}")
    public ClassMembersResponse removeStudent(@PathVariable Long id, @PathVariable Long userId) {
        return classService.removeStudent(id, userId);
    }

    @PostMapping("/{id}/teachers")
    public ClassMembersResponse addTeacher(@PathVariable Long id, @Valid @RequestBody MemberRequest request) {
        return classService.addTeacher(id, request.userId());
    }

    @DeleteMapping("/{id}/teachers/{userId}")
    public ClassMembersResponse removeTeacher(@PathVariable Long id, @PathVariable Long userId) {
        return classService.removeTeacher(id, userId);
    }
}

package com.healthcheck.controller;

import com.healthcheck.dto.ClassMembersResponse;
import com.healthcheck.dto.ClassView;
import com.healthcheck.service.ClassService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/classes")
@RequiredArgsConstructor
public class ClassController {

    private final ClassService classService;

    @GetMapping
    public List<ClassView> list() {
        return classService.listAccessible();
    }

    @GetMapping("/{id}/members")
    public ClassMembersResponse members(@PathVariable Long id) {
        return classService.members(id);
    }
}

package com.healthcheck.dto;

public record ClassMembersResponse(ClassView classInfo, java.util.List<MemberView> members) {
}

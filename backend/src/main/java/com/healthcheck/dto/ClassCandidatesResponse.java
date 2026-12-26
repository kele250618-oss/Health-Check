package com.healthcheck.dto;

import java.util.List;

public record ClassCandidatesResponse(List<UserView> students, List<UserView> teachers) {
}

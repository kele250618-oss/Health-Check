package com.healthcheck.controller;

import com.healthcheck.dto.CsvCommitRequest;
import com.healthcheck.dto.CsvCommitResponse;
import com.healthcheck.dto.CsvPreviewResponse;
import com.healthcheck.service.ImportService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;

@RestController
@RequestMapping("/api/v1/batches/{batchId}")
@PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
@RequiredArgsConstructor
public class ImportController {

    private final ImportService importService;

    @PostMapping(value = "/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public CsvPreviewResponse preview(@PathVariable Long batchId, @RequestParam("file") MultipartFile file) {
        return importService.preview(batchId, file);
    }

    @PostMapping("/commit")
    public CsvCommitResponse commit(@PathVariable Long batchId, @Valid @RequestBody CsvCommitRequest request) {
        return importService.commit(batchId, request);
    }

    @GetMapping("/csv-template")
    public ResponseEntity<byte[]> csvTemplate(@PathVariable Long batchId) {
        byte[] content = importService.csvTemplate(batchId);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(new MediaType("text", "csv", StandardCharsets.UTF_8));
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename("batch-" + batchId + "-template.csv", StandardCharsets.UTF_8).build());
        headers.setCacheControl("no-store");
        return ResponseEntity.ok().headers(headers).body(content);
    }
}

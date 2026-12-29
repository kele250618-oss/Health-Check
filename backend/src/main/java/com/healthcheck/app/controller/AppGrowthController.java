package com.healthcheck.app.controller;

import com.healthcheck.growth.dto.ConsentDtos;
import com.healthcheck.growth.dto.LogDtos;
import com.healthcheck.growth.dto.PlanDtos;
import com.healthcheck.growth.service.GrowthAccessService;
import com.healthcheck.growth.service.GrowthLogService;
import com.healthcheck.growth.service.GrowthPlanService;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

/**
 * APP-01 一期：校内学生小程序训练适配接口。
 * 不复制任何业务规则：当前学生身份由服务端从 Bearer Token 解析后重新查询 users 得到；
 * 授权、计划/课次状态、打卡决策、幂等与版本冲突全部复用现有 Growth*Service，与 PC 端共用同一套数据与口径。
 */
@RestController
@RequestMapping("/api/v1/app/student/growth")
@RequiredArgsConstructor
public class AppGrowthController {

    private final GrowthAccessService accessService;
    private final GrowthPlanService planService;
    private final GrowthLogService logService;

    private SecurityUser me() {
        return accessService.requireStudent();
    }

    @GetMapping("/status")
    public ConsentDtos.GrowthStatusResponse status() {
        return accessService.status(me());
    }

    @GetMapping("/consents")
    public List<ConsentDtos.ConsentView> consents() {
        accessService.requireEnabled();
        return accessService.consentViews(me().getId());
    }

    @PostMapping("/consents/{purpose}/grant")
    public ConsentDtos.ConsentView grant(@PathVariable String purpose,
                                         @RequestBody(required = false) ConsentDtos.ConsentRequest request) {
        accessService.requireEnabled();
        return accessService.grantConsent(me(), purpose, request == null ? null : request.version());
    }

    @PostMapping("/consents/{purpose}/withdraw")
    public ConsentDtos.ConsentView withdraw(@PathVariable String purpose) {
        accessService.requireEnabled();
        return accessService.withdrawConsent(me(), purpose);
    }

    @GetMapping("/plans/current")
    public ResponseEntity<PlanDtos.PlanView> current() {
        accessService.requireEnabled();
        PlanDtos.PlanView view = planService.current(me());
        return view == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(view);
    }

    @GetMapping("/plans/calendar")
    public List<PlanDtos.SessionView> calendar(@RequestParam(required = false) LocalDate from,
                                               @RequestParam(required = false) LocalDate to) {
        accessService.requireEnabled();
        return planService.calendar(me(), from, to);
    }

    @PostMapping("/sessions/{sessionId}/log")
    public LogDtos.LogResponse log(@PathVariable Long sessionId,
                                   @RequestBody(required = false) LogDtos.LogRequest request) {
        accessService.requireEnabled();
        return logService.submitLog(me(), sessionId, request);
    }

    /** 本人打卡记录（只读）：按课次日期倒序，最多 limit 条（默认 50，最大 200）。 */
    @GetMapping("/logs")
    public List<LogDtos.LogHistoryItem> logs(@RequestParam(required = false) Integer limit) {
        accessService.requireEnabled();
        return logService.history(me(), limit);
    }
}

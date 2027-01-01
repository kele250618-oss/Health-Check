package com.healthcheck.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.ArrayList;
import java.util.List;

@Data
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private Demo demo = new Demo();
    private Security security = new Security();
    private Model model = new Model();
    private ImportConfig importConfig = new ImportConfig();
    private Growth growth = new Growth();
    private ExtV2 extV2 = new ExtV2();
    private Auth auth = new Auth();
    private AppAuth appAuth = new AppAuth();

    @Data
    public static class Demo {
        private boolean enabled = true;
    }

    @Data
    public static class Security {
        private boolean cookieSecure = false;
    }

    @Data
    public static class Model {
        private boolean externalEnabled = false;
        /** 主模型供应商标识，用于展示与日志（如 deepseek）；可为空。 */
        private String provider = "";
        private String baseUrl = "";
        private String name = "template-v1";
        private String apiKey = "";
        private int timeoutSeconds = 8;
        private String promptVersion = "v1";
        /**
         * 备用模型列表：主模型调用失败（如余额不足 HTTP 402、超时、网络异常）时按顺序尝试。
         */
        private List<ProviderConfig> fallbacks = new ArrayList<>();
    }

    @Data
    public static class ProviderConfig {
        /** 供应商标识，仅用于日志/展示（如 zhipu）；可为空。 */
        private String provider = "";
        private String baseUrl = "";
        private String name = "";
        private String apiKey = "";
        private int timeoutSeconds = 30;
        private boolean enabled = true;
    }

    @Data
    public static class ImportConfig {
        private int previewTtlMinutes = 30;
        private int maxRows = 2000;
    }

    /**
     * 综合提升平台（growth）扩展开关与策略参数。默认关闭，关闭时所有 /growth、/me/plans、/me/meals 接口返回 403 GROWTH_DISABLED。
     */
    @Data
    public static class Growth {
        private boolean enabled = false;
        private int planPreviewTtlMinutes = 30;
        private int offerVerifyValidHours = 24;
        private int smallGroupMinStudents = 5;
        private boolean resumeRequiresConfirm = true;
        private String strategyVersion = "PLAN-STRATEGY-v1";
        private String reviewPromptVersion = "growth-review-v1";
        private String dimensionVersion = "v1";
        private String timezone = "Asia/Shanghai";
    }

    /**
     * V2.0 增量优化扩展：默认关闭；关闭时所有 /api/v1/ext/** 返回 403 EXT_V2_DISABLED，既有体测功能不受影响。
     */
    @Data
    public static class ExtV2 {
        private boolean enabled = false;
        /** 允许操作管理端模型配置/切换的超管账号（逗号分隔 login）；仍要求 ADMIN 角色。 */
        private String superAdminLogins = "admin";
        /** AES-GCM 主密钥，仅从环境变量/配置读取，禁止入库。 */
        private String cryptoKey = "";
        /** 启动时若模型配置表为空且存在环境变量 Key，自动导入 DeepSeek/智谱配置。 */
        private boolean bootstrapFromEnv = true;
        /** 灰度停用班级 ID（逗号分隔）。 */
        private String disabledClassIds = "";
        /** 灰度停用业务类型（逗号分隔，如 REPORT_EXPLAIN,NUTRITION）。 */
        private String disabledBizTypes = "";
        /** 对外部模型一轮主备调用的总时间预算（毫秒），确保异常时 1 分钟内回退纯规则。 */
        private int totalBudgetMs = 55000;
        /** V2.1 SSRF 防护：生产默认 false（强制 HTTPS 并拦截内网/回环/元数据地址），仅测试 Mock 可开启。 */
        private boolean allowPrivateEndpoints = false;
        /** 灰度开关本地缓存 TTL（毫秒），默认 10 秒内生效。 */
        private long flagCacheTtlMs = 10000L;
        /** 新扩展 Prompt 版本。 */
        private String promptVersion = "ext-v2.0";
        /** 高德 Web 服务周边搜索配置。 */
        private Amap amap = new Amap();
    }

    @Data
    public static class Amap {
        private String apiKey = "";
        private String baseUrl = "https://restapi.amap.com/v5/place/around";
        /** 高德 v3 天气实况地址（桌面端小康天气代理，与周边搜索分开配置）。 */
        private String weatherBaseUrl = "https://restapi.amap.com/v3/weather/weatherInfo";
        /** 高德 v3 逆地理编码地址：小析天气按浏览器定位坐标解析当地城市。 */
        private String regeoBaseUrl = "https://restapi.amap.com/v3/geocode/regeo";
        /** 未传 adcode 时的默认校园城市行政区划代码（福州市）。 */
        private String defaultAdcode = "350100";
        private int timeoutSeconds = 8;
        private int cacheTtlMinutes = 30;
        private int defaultRadiusMeters = 3000;
        private int maxResults = 20;
    }

    /**
     * 公开注册与自助找回密码配置。公开自助注册仅允许 STUDENT / TEACHER / ACADEMIC_AFFAIRS / GENERAL_USER。
     * 邮箱/短信通道未配置时，只有 devLogEnabled（演示环境）开启才把验证码写入后端日志，避免假验证码上线。
     */
    @Data
    public static class Auth {
        private boolean registrationEnabled = true;
        private int codeTtlMinutes = 10;
        private int resendCooldownSeconds = 60;
        private int maxVerifyAttempts = 5;
        private boolean devLogEnabled = false;
        private Email email = new Email();
        private Sms sms = new Sms();
    }

    @Data
    public static class Email {
        private boolean enabled = true;
        private String from = "no-reply@health-check.local";
    }

    @Data
    public static class Sms {
        private boolean enabled = false;
        private String endpoint = "";
        private String apiKey = "";
        private int timeoutSeconds = 5;
    }

    /**
     * APP-01 一期：校内学生小程序（/api/v1/app/**）无状态 Bearer Token 配置。
     * accessTokenSecret 只从环境变量/配置读取；留空时启动生成进程内随机密钥（重启后旧 Token 失效），禁止写入仓库。
     */
    @Data
    public static class AppAuth {
        private String accessTokenSecret = "";
        private int accessTokenTtlMinutes = 30;
        private int refreshTokenTtlDays = 30;
        private int loginMaxFailures = 5;
        private int loginFailureWindowSeconds = 300;
        private int refreshRateLimitPerMinute = 60;
        /** H5 联调允许的额外来源（逗号分隔）；同时允许 localhost/127.0.0.1 任意端口。 */
        private String allowedOrigins = "";
    }
}

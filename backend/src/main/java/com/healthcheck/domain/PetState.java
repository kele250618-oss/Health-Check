package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

/**
 * 小析桌宠状态快照（每个登录用户一行，主键 user_id）。
 * <p>x/y 为桌宠脚下锚点 CSS 像素；blanket_* 为小毯子状态；intimacy 为服务端权威亲密度累计。</p>
 */
@Data
public class PetState {
    private Long userId;
    private Double x;
    private Double y;
    private String state;
    private String facing;
    private Boolean sleeping;
    private Double scale;
    private Double blanketX;
    private Double blanketY;
    private Boolean blanketUnlocked;
    private Boolean blanketVisible;
    private Integer intimacy;
    private LocalDateTime lastInteractionAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    /**
     * 非表字段：本次状态保存是否携带 blanket。
     * 携带时覆盖 blanket_*；省略时在 upsert 中保留已有 blanket（新建行时使用默认 blanket）。
     */
    private Boolean blanketProvided;
}

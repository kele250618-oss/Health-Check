<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'

onLaunch(() => {
  // 应用启动时不在此处读取/打印 Token 或密码；登录态由各页面守卫与 request.ts 统一处理。
})
</script>

<style>
/* ============================================================
 * APP-01 一期移动端全局样式（rpx 基于 750 设计宽度；H5 下 1rpx = 视口宽/750，桌面端按 375px 基准）
 * 适配 375px / 390px 与底部安全区；不依赖任何第三方 UI 库。
 * ============================================================ */
page {
  background-color: #f3f6fa;
  color: #172033;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB',
    'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif;
  font-size: 30rpx;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}

page,
view,
text,
button,
input {
  box-sizing: border-box;
}

.page {
  width: 100%;
  max-width: 750rpx;
  margin: 0 auto;
  min-height: 100vh;
  padding: 28rpx 28rpx calc(56rpx + env(safe-area-inset-bottom));
}

/* ---------- 卡片 ---------- */
.card {
  background-color: #ffffff;
  border-radius: 28rpx;
  padding: 32rpx;
  margin-bottom: 24rpx;
  border: 1rpx solid #e6edf5;
  box-shadow: 0 10rpx 30rpx rgba(15, 45, 60, 0.05);
}

.card--flat {
  box-shadow: none;
  background-color: #f8fafc;
}

.card--warn {
  border-color: #fed7aa;
  background-color: #fffaf5;
}

.card--danger {
  border-color: #fecaca;
  background-color: #fffafa;
}

/* ---------- 标题与文本 ---------- */
.page-head {
  margin-bottom: 24rpx;
}

.page-title {
  display: block;
  font-size: 44rpx;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.35;
  letter-spacing: 0.5rpx;
}

.page-subtitle {
  display: block;
  margin-top: 10rpx;
  font-size: 26rpx;
  color: #64748b;
  line-height: 1.6;
}

.section-title {
  display: block;
  font-size: 32rpx;
  font-weight: 700;
  color: #172033;
  line-height: 1.45;
}

.section-desc {
  display: block;
  margin-top: 8rpx;
  font-size: 25rpx;
  color: #64748b;
  line-height: 1.65;
}

.muted {
  color: #64748b;
}

.small {
  font-size: 24rpx;
}

.strong {
  font-weight: 700;
}

.text-link {
  color: #0f766e;
  font-weight: 600;
}

.divider {
  height: 1rpx;
  margin: 24rpx 0;
  background-color: #e8eef5;
}

/* ---------- 布局工具 ---------- */
.row {
  display: flex;
  align-items: center;
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.row-top {
  display: flex;
  align-items: flex-start;
}

.row-wrap {
  flex-wrap: wrap;
}

.grow {
  flex: 1;
  min-width: 0;
}

.mt-8 {
  margin-top: 8rpx;
}

.mt-12 {
  margin-top: 12rpx;
}

.mt-16 {
  margin-top: 16rpx;
}

.mt-24 {
  margin-top: 24rpx;
}

.ml-8 {
  margin-left: 8rpx;
}

.ml-12 {
  margin-left: 12rpx;
}

.ml-16 {
  margin-left: 16rpx;
}

.mr-12 {
  margin-right: 12rpx;
}

.mb-0 {
  margin-bottom: 0;
}

.mb-12 {
  margin-bottom: 12rpx;
}

.mb-16 {
  margin-bottom: 16rpx;
}

.mb-20 {
  margin-bottom: 20rpx;
}

/* ---------- 按钮（重置 uni-app button 默认样式） ---------- */
button.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 92rpx;
  margin: 0;
  padding: 0 32rpx;
  border: 0;
  border-radius: 22rpx;
  background-color: #ffffff;
  color: #0f5f59;
  font-size: 31rpx;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 1rpx;
  text-align: center;
  overflow: hidden;
}

button.btn::after {
  border: 0;
}

button.btn:active {
  opacity: 0.86;
}

button.btn-primary {
  background-color: #0f766e;
  color: #ffffff;
  box-shadow: 0 10rpx 24rpx rgba(15, 118, 110, 0.22);
}

button.btn-primary:active {
  background-color: #0b5f59;
}

button.btn-secondary {
  background-color: #ffffff;
  color: #0f5f59;
  border: 2rpx solid #cbd5e1;
}

button.btn-danger {
  background-color: #ffffff;
  color: #b91c1c;
  border: 2rpx solid #fecaca;
}

button.btn-ghost {
  background-color: transparent;
  color: #0f5f59;
  min-height: 72rpx;
  box-shadow: none;
}

button.btn-small {
  width: auto;
  min-height: 68rpx;
  padding: 0 26rpx;
  border-radius: 18rpx;
  font-size: 26rpx;
  letter-spacing: 0;
  box-shadow: none;
}

button.btn-inline {
  width: auto;
}

button.btn[disabled],
button.btn.is-disabled {
  opacity: 0.55;
  box-shadow: none;
}

button.btn[disabled]:active,
button.btn.is-disabled:active {
  opacity: 0.55;
}

/* ---------- 表单 ---------- */
.field {
  margin-bottom: 28rpx;
}

.field-label-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.field-label {
  display: block;
  margin-bottom: 12rpx;
  font-size: 27rpx;
  font-weight: 600;
  color: #334155;
  line-height: 1.5;
}

.field-label-row .field-label {
  margin-bottom: 0;
}

.field-optional {
  font-size: 23rpx;
  color: #94a3b8;
}

.field-hint {
  display: block;
  margin-top: 10rpx;
  font-size: 23rpx;
  color: #64748b;
  line-height: 1.6;
}

.field-error {
  display: block;
  margin-top: 10rpx;
  font-size: 24rpx;
  color: #dc2626;
  line-height: 1.5;
}

.input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.input {
  width: 100%;
  height: 92rpx;
  padding: 0 26rpx;
  background-color: #f8fafc;
  border: 2rpx solid #e2e8f0;
  border-radius: 18rpx;
  font-size: 30rpx;
  color: #172033;
  line-height: 92rpx;
}

.input--with-action {
  padding-right: 132rpx;
}

.input--error {
  border-color: #fca5a5;
  background-color: #fffafa;
}

.input-action {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  padding: 0 26rpx;
  font-size: 26rpx;
  font-weight: 600;
  color: #0f766e;
}

/* ---------- 提示条 ---------- */
.alert {
  display: flex;
  align-items: flex-start;
  margin-bottom: 20rpx;
  padding: 20rpx 24rpx;
  border: 1rpx solid transparent;
  border-radius: 18rpx;
  font-size: 26rpx;
  line-height: 1.65;
}

.alert-text {
  flex: 1;
  min-width: 0;
  word-break: break-word;
}

.alert-title {
  display: block;
  font-weight: 700;
  margin-bottom: 4rpx;
}

.alert-info {
  background-color: #eff6ff;
  border-color: #dbeafe;
  color: #1d4ed8;
}

.alert-warn {
  background-color: #fff7ed;
  border-color: #fed7aa;
  color: #9a3412;
}

.alert-error {
  background-color: #fef2f2;
  border-color: #fecaca;
  color: #b91c1c;
}

.alert-success {
  background-color: #ecfdf5;
  border-color: #a7f3d0;
  color: #047857;
}

/* ---------- 标签 ---------- */
.pill {
  display: inline-flex;
  align-items: center;
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
}

.pill-primary {
  background-color: #e6f4f2;
  color: #0f5f59;
}

.pill-success {
  background-color: #ecfdf5;
  color: #047857;
}

.pill-warn {
  background-color: #fff7ed;
  color: #b45309;
}

.pill-danger {
  background-color: #fef2f2;
  color: #b91c1c;
}

.pill-info {
  background-color: #eff6ff;
  color: #1d4ed8;
}

.pill-neutral {
  background-color: #f1f5f9;
  color: #475569;
}

/* ---------- 筛选/选项 chip ---------- */
.chip-row {
  display: flex;
  flex-wrap: wrap;
  margin: -6rpx;
}

.chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin: 6rpx;
  padding: 14rpx 26rpx;
  border: 2rpx solid #e2e8f0;
  border-radius: 999rpx;
  background-color: #ffffff;
  color: #475569;
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1.4;
}

.chip--active {
  border-color: #0f766e;
  background-color: #e6f4f2;
  color: #0f5f59;
}

/* ---------- 顶部返回（非强制页使用） ---------- */
.back-link {
  display: inline-flex;
  align-items: center;
  margin-bottom: 16rpx;
  padding: 8rpx 4rpx;
  font-size: 26rpx;
  font-weight: 600;
  color: #0f5f59;
}

.safe-bottom {
  height: calc(16rpx + env(safe-area-inset-bottom));
}
</style>

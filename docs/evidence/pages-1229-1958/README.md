# 全页面只读检查 · 2026-12-29

本机 Edge，隔离演示库，1440×900 与 390×844。64 次访问，37 次页签切换。未观察到页面脚本异常、5xx 或文档级横向溢出。前端单测 48 文件 325 项通过（35.87 秒）。

空态表示至少一个区域为空。403 对应未授权的虚构学生，401 为未登录身份探测。未验证全部写入、外部服务或真机。

|角色|访问路径|落地路径|页面|页签切换|观察结果|
|---|---|---|---|---:|---|
|PUBLIC|/login|/login|登录|0|已渲染 401|
|PUBLIC|/register|/register|账号开通说明|0|已渲染 401|
|PUBLIC|/forgot-password|/forgot-password|忘记密码|0|已渲染 401|
|PUBLIC|/forbidden|/forbidden|权限不足|0|已渲染 401|
|PUBLIC|/not-found-check|/not-found-check|页面不存在|0|已渲染 401|
|PUBLIC|/|/login|登录|0|已渲染 401|
|PUBLIC|/admin/users|/login|登录|0|已渲染 401|
|STUDENT|/student|/student|我的体质档案|1|已渲染 403|
|STUDENT|/student/history|/student/history|历史成绩与对比|3|已渲染|
|STUDENT|/student/growth|/student/growth|综合提升工作台|0|有空态|
|STUDENT|/student/growth/consents|/student/growth/consents|授权设置|0|已渲染|
|STUDENT|/student/growth/profile|/student/growth/profile|体质画像与情景模拟|0|未授权，错误提示 403|
|STUDENT|/student/growth/plan|/student/growth/plan|训练计划与打卡|0|未授权，错误提示|
|STUDENT|/student/growth/meals|/student/growth/meals|饮食营养参考|2|未授权，错误提示 403 403|
|STUDENT|/student/growth/reviews|/student/growth/reviews|每周复盘周报|0|未授权，错误提示 403|
|STUDENT|/student/ext/report|/student/ext/report|体测报告分层解读|0|已渲染|
|STUDENT|/student/ext/training|/student/ext/training|健康筛查与训练指南|0|有空态|
|STUDENT|/student/ext/nutrition|/student/ext/nutrition|营养参考搭配|0|有空态|
|STUDENT|/student/ext/venues|/student/ext/venues|附近运动场所|0|有空态 403|
|STUDENT|/notifications|/notifications|通知中心|2|有空态|
|STUDENT|/account|/account|个人中心|4|已渲染|
|STUDENT|/|/student|我的体质档案|1|已渲染 403|
|STUDENT|/admin|/forbidden|权限不足|0|已渲染|
|TEACHER|/teacher|/teacher|学生体育测试成绩登记|0|已渲染|
|TEACHER|/teacher/batches/1|/teacher/batches/1|批次工作台|4|有空态|
|TEACHER|/teacher/batches/1/analytics|/teacher/batches/1/analytics|班级/批次分析|0|有空态|
|TEACHER|/teacher/tests/1|/teacher/tests/1|评分与复核|0|已渲染|
|TEACHER|/teacher/growth/adjustments|/teacher/growth/adjustments|计划调整审核|0|有空态|
|TEACHER|/teacher/growth/reviews|/teacher/growth/reviews|周报解释复核|0|有空态|
|TEACHER|/teacher/growth/class|/teacher/growth/class|班级成长汇总|0|已渲染|
|TEACHER|/teacher/growth/templates|/teacher/growth/templates|训练模板治理|0|已渲染|
|TEACHER|/teacher/ext/prescriptions|/teacher/ext/prescriptions|训练处方复核|0|有空态|
|TEACHER|/notifications|/notifications|通知中心|2|有空态|
|TEACHER|/account|/account|个人中心|4|已渲染|
|TEACHER|/|/teacher|学生体育测试成绩登记|0|已渲染|
|TEACHER|/admin|/forbidden|权限不足|0|已渲染|
|ADMIN|/teacher|/teacher|学生体育测试成绩登记|0|已渲染|
|ADMIN|/teacher/batches/1|/teacher/batches/1|批次工作台|4|有空态|
|ADMIN|/teacher/batches/1/analytics|/teacher/batches/1/analytics|班级/批次分析|0|有空态|
|ADMIN|/teacher/tests/1|/teacher/tests/1|评分与复核|0|已渲染|
|ADMIN|/teacher/growth/adjustments|/teacher/growth/adjustments|计划调整审核|0|有空态|
|ADMIN|/teacher/growth/reviews|/teacher/growth/reviews|周报解释复核|0|有空态|
|ADMIN|/teacher/growth/class|/teacher/growth/class|班级成长汇总|0|有空态|
|ADMIN|/teacher/growth/templates|/teacher/growth/templates|训练模板治理|0|已渲染|
|ADMIN|/teacher/ext/prescriptions|/teacher/ext/prescriptions|训练处方复核|0|有空态|
|ADMIN|/admin|/admin|系统治理台|0|已渲染|
|ADMIN|/admin/analytics|/admin/analytics|统计分析与可视化|0|有空态|
|ADMIN|/admin/users|/admin/users|账号管理|0|已渲染|
|ADMIN|/admin/classes|/admin/classes|班级与授权|0|已渲染|
|ADMIN|/admin/items|/admin/items|项目字典|0|已渲染|
|ADMIN|/admin/rules|/admin/rules|评分规则版本|0|已渲染|
|ADMIN|/admin/rules/new|/admin/rules/new|新建评分规则|0|已渲染|
|ADMIN|/admin/rules/1|/admin/rules/1|规则版本详情|0|已渲染|
|ADMIN|/admin/audit|/admin/audit|审计日志|0|已渲染|
|ADMIN|/admin/announcements|/admin/announcements|系统公告|0|有空态|
|ADMIN|/admin/growth/templates|/admin/growth/templates|训练模板录入|0|已渲染|
|ADMIN|/admin/growth/canteen|/admin/growth/canteen|食堂菜品与供应|1|已渲染|
|ADMIN|/admin/growth/foods|/admin/growth/foods|食物营养库|0|已渲染|
|ADMIN|/admin/ext/model-console|/admin/ext/model-console|模型接入与切换控制台|3|有空态|
|ADMIN|/admin/overview|/admin/overview|免测与批次总览|0|已渲染|
|ADMIN|/notifications|/notifications|通知中心|2|有空态|
|ADMIN|/account|/account|个人中心|4|已渲染|
|ADMIN|/|/admin|系统治理台|0|已渲染|
|ADMIN|/student|/forbidden|权限不足|0|已渲染|

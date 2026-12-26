#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
演示数据初始化脚本（仅用于全新开发库，所有数据均为虚构）。
通过真实 HTTP 接口走完：账号/班级维护 → 创建批次 → CSV 预检与确认导入 → 评分 →
报告任务（默认固定模板）→ 复核 → 发布 → 免测申请，保证演示库数据与业务流程一致。

用法：
    python scripts/seed_demo_flow.py --base http://127.0.0.1:8080
依赖：Python 3.9+、requests（pip install requests）。请勿对生产库运行。
"""
import argparse
import sys
import time

import requests


class ApiClient:
    def __init__(self, base: str):
        self.base = base.rstrip("/") + "/api/v1"
        self.session = requests.Session()
        self.csrf_token = ""

    def refresh_csrf(self) -> str:
        resp = self.session.get(self.base + "/auth/csrf", timeout=10)
        resp.raise_for_status()
        self.csrf_token = resp.json()["token"]
        return self.csrf_token

    def request(self, method: str, path: str, retry_csrf: bool = True, **kwargs):
        headers = dict(kwargs.pop("headers", {}))
        if method.upper() in ("POST", "PUT", "PATCH", "DELETE"):
            if not self.csrf_token:
                self.refresh_csrf()
            headers["X-XSRF-TOKEN"] = self.csrf_token
        resp = self.session.request(method, self.base + path, headers=headers, timeout=30, **kwargs)
        if (
            retry_csrf
            and resp.status_code == 403
            and resp.headers.get("Content-Type", "").startswith("application/json")
            and resp.json().get("code") == "CSRF_INVALID"
        ):
            self.refresh_csrf()
            return self.request(method, path, retry_csrf=False, **kwargs)
        return resp

    def json(self, method: str, path: str, expect=200, **kwargs):
        resp = self.request(method, path, **kwargs)
        if resp.status_code != expect:
            raise RuntimeError(f"{method} {path} 期望 {expect}，实际 {resp.status_code}：{resp.text[:500]}")
        return resp.json() if resp.content else None

    def login(self, login: str, password: str = "Demo@1234"):
        self.refresh_csrf()
        self.json("POST", "/sessions", json={"login": login, "password": password})
        self.refresh_csrf()  # 登录后后端轮换会话与 CSRF 令牌
        return self


def preview_and_commit(teacher: ApiClient, batch_id: int, csv_text: str):
    resp = teacher.request(
        "POST",
        f"/batches/{batch_id}/preview",
        files={"file": ("demo_flow.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    if resp.status_code != 200:
        raise RuntimeError(f"CSV 预检失败：{resp.status_code} {resp.text[:300]}")
    preview = resp.json()
    if preview["status"] != "READY":
        raise RuntimeError(f"CSV 预检未通过：{preview['errors']}")
    return teacher.json(
        "POST", f"/batches/{batch_id}/commit",
        json={"previewId": preview["previewId"], "digest": preview["digest"]},
    )


def wait_report(teacher: ApiClient, report_id: int):
    # 真实模型生成报告可能超过 12s；放宽到约 60s，避免外部模型延迟导致初始化失败
    for _ in range(400):
        report = teacher.json("GET", f"/reports/{report_id}")
        if report["status"] != "PENDING":
            return report
        time.sleep(0.15)
    raise RuntimeError("报告任务等待超时")


def publish_flow(teacher: ApiClient, test_id: int, comment: str):
    detail = teacher.json("POST", f"/tests/{test_id}/score")
    total = detail["total"]
    report_task = teacher.json("POST", f"/tests/{test_id}/reports")
    report = wait_report(teacher, report_task["reportId"])
    detail = teacher.json("POST", f"/tests/{test_id}/review",
                          json={"expectedVersion": detail["lockVersion"], "comment": comment})
    detail = teacher.json("POST", f"/tests/{test_id}/publish",
                          json={"expectedVersion": detail["lockVersion"]})
    print(f"  - 学生 {detail['studentName']}（{detail['studentLogin']}）修订 {detail['revision']}："
          f"总分 {total}，报告 {report['status']}（{report['fallbackReason'] or '模型生成'}），已发布")
    return detail


def main():
    parser = argparse.ArgumentParser(description="体测系统演示数据初始化（全新开发库）")
    parser.add_argument("--base", default="http://127.0.0.1:8080", help="后端地址，例如 http://127.0.0.1:8080")
    args = parser.parse_args()

    print(f"[1/7] 连接后端 {args.base}")
    admin = ApiClient(args.base).login("admin")
    teacher = ApiClient(args.base).login("teacher1")

    batches = teacher.json("GET", "/batches")
    if any("历史对照" in b["name"] for b in batches):
        print("检测到演示数据已初始化（存在历史对照批次）。为避免重复数据，脚本终止；如需重置请重建开发库。")
        sys.exit(1)

    print("[2/7] 管理员补充虚构学生 student_d 并加入演示班级")
    users = admin.json("GET", "/admin/users?keyword=student_d&page=1&size=20")
    student_d = next((u for u in users["items"] if u["login"] == "student_d"), None)
    if student_d is None:
        student_d = admin.json("POST", "/admin/users", json={
            "login": "student_d", "displayName": "学生丁", "role": "STUDENT", "password": "Demo@1234",
        })
    add_resp = admin.request("POST", "/admin/classes/1/students", json={"userId": student_d["id"]})
    if add_resp.status_code not in (200, 409):
        raise RuntimeError(f"加入班级失败：{add_resp.status_code} {add_resp.text[:300]}")
    print(f"  - student_d（ID {student_d['id']}）已归属演示班级")

    print("[3/7] 创建历史对照批次（同一演示规则版本 v1，用于历史对比与可比趋势）")
    history_batch = teacher.json("POST", "/classes/1/batches", json={
        "name": "2025-2026 学年春季学期模拟体测（历史对照）",
        "term": "2025-2026 学年第二学期",
        "ruleSetId": 1,
    })
    print(f"  - 历史批次 ID {history_batch['id']}，模式 {history_batch['mode']}（{history_batch['ruleSetName']}）")

    print("[4/7] 历史批次：CSV 预检 → 确认导入 → 评分 → 报告 → 复核 → 发布（学生甲 80.0 分）")
    history_csv = (
        "student_login,item_code,value,unit\n"
        "student_a,run50,8.2,s\n"
        "student_a,jump,190,cm\n"
    )
    commit = preview_and_commit(teacher, history_batch["id"], history_csv)
    for test_id in commit["testIds"]:
        publish_flow(teacher, test_id, "历史对照批次复核通过")

    print("[5/7] 演示批次 1：CSV 导入学生甲/乙并完成评分、报告、复核、发布")
    main_csv = (
        "student_login,item_code,value,unit\n"
        "student_a,run50,8.0,s\n"
        "student_a,jump,205,cm\n"
        "student_b,run50,7.9,s\n"
        "student_b,jump,190,cm\n"
    )
    commit = preview_and_commit(teacher, 1, main_csv)
    print(f"  - 预检编号 {commit['previewId']}，新建草稿 {commit['createdTests']} 份，导入明细 {commit['importedRows']} 行")
    for test_id in commit["testIds"]:
        publish_flow(teacher, test_id, "评分依据与报告预览核对无误")

    print("[6/7] 学生丙提交免测申请（待教师审核，用于演示免测流程）")
    student_c = ApiClient(args.base).login("student_c")
    exemption = student_c.json("POST", "/batches/1/exemptions", json={
        "reason": "因伤遵医嘱需暂停剧烈运动，申请本次体测免测（虚构演示数据）。",
    })
    print(f"  - 免测申请 ID {exemption['id']}，状态 {exemption['status']}")

    print("[7/7] 汇总演示库状态")
    detail = teacher.json("GET", "/batches/1")
    stats = detail["stats"]
    print(f"  - 批次 1 统计：班级 {stats['totalStudents']} 人，应测 {stats['expectedCount']}，已测 {stats['testedCount']}，"
          f"免测 {stats['exemptCount']}，待补测 {stats['pendingMakeupCount']}，免测待审 {stats['pendingExemptionCount']}")
    print("完成。演示账号统一密码 Demo@1234；所有姓名、成绩与规则均为虚构演示数据。")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        print(f"初始化失败：{exc}", file=sys.stderr)
        sys.exit(1)

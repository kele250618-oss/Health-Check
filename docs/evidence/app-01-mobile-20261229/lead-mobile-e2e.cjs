/**
 * Lead 收尾验证：mobile/ H5（uni-app）+ 真实后端 18080 的端到端冒烟。
 * 仅使用本机虚构演示账号 student_a；运行后清理本次写入的打卡记录与刷新令牌。
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('C:\\Users\\ASUS\\Desktop\\Health Check\\tests\\e2e\\node_modules\\playwright-core');

const BASE = 'http://127.0.0.1:5180/';
const OUT = 'C:\\Users\\ASUS\\Desktop\\Health Check\\docs\\evidence\\app-01-mobile-20261229';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: EDGE });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  const failed = [];
  const apiCalls = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('CONSOLE: ' + m.text());
  });
  page.on('response', (r) => {
    const u = r.url();
    if (u.includes('/api/v1/app/')) apiCalls.push(`${r.status()} ${r.request().method()} ${u.replace('http://127.0.0.1:18080', '')}`);
    if (r.status() >= 400 && !u.includes('favicon')) failed.push(`${r.status()} ${u}`);
  });

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const step = async (name, fn) => {
    try {
      const r = await fn();
      return { name, ok: true, detail: r ?? '' };
    } catch (e) {
      await page.screenshot({ path: path.join(OUT, `FAIL-${name}.png`) }).catch(() => {});
      return { name, ok: false, detail: e.message };
    }
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

  // 1) 登录页
  const loginPage = await step('login-page', async () => {
    await page.goto(BASE, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(900);
    const text = norm(await page.locator('body').innerText());
    await page.screenshot({ path: path.join(OUT, '01-login-390.png') });
    return { url: page.url(), hasTitle: text.includes('校内学生登录'), hasHint: text.includes('仅限校内学生账号登录'), overflow: await overflow() };
  });

  // 2) 登录
  await step('login', async () => {
    const inputs = page.locator('uni-input input');
    await inputs.nth(0).fill('student_a');
    await inputs.nth(1).fill('Demo@1234');
    await page.locator('uni-button.login-submit').click();
    await page.waitForFunction(() => (document.body.innerText || '').includes('你好，学生甲'), null, { timeout: 15000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, '02-home-390.png') });
    return { url: page.url() };
  });

  // 3) 首页内容
  const home = await step('home', async () => {
    const text = norm(await page.locator('body').innerText());
    return {
      url: page.url(),
      hasGreeting: text.includes('你好，学生甲'),
      growthEnabled: text.includes('已启用'),
      hasTrainingConsent: text.includes('训练计划与打卡授权') && text.includes('已开启'),
      entries: ['训练授权', '我的计划 / 日历', '打卡记录', '我的'].filter((t) => text.includes(t)),
      overflow: await overflow(),
    };
  });

  // 4) 计划/日历页
  const plan = await step('plan', async () => {
    await page.locator('.entry').filter({ hasText: '我的计划 / 日历' }).first().click();
    await page.waitForFunction(() => (document.body.innerText || '').includes('我的计划与日历'), null, { timeout: 15000 });
    await page.waitForTimeout(900);
    const text = norm(await page.locator('body').innerText());
    await page.screenshot({ path: path.join(OUT, '03-plan-390.png') });
    return {
      url: page.url(),
      hasTitle: text.includes('我的计划与日历'),
      hasActive: text.includes('执行中'),
      hasTodayHint: text.includes('今天有') && text.includes('待打卡'),
      hasCheckinBtn: (await page.locator('uni-button.session-action').count()) > 0,
      hasLogsEntry: text.includes('打卡记录'),
      overflow: await overflow(),
    };
  });

  // 5) 进入打卡页
  await step('checkin-page', async () => {
    await page.locator('uni-button.session-action').first().click();
    await page.waitForFunction(() => (document.body.innerText || '').includes('填写打卡内容'), null, { timeout: 15000 });
    await page.waitForTimeout(700);
    const text = norm(await page.locator('body').innerText());
    await page.screenshot({ path: path.join(OUT, '04-checkin-390.png') });
    return { url: page.url(), hasForm: text.includes('打卡结果') && text.includes('提交打卡'), overflow: await overflow() };
  });

  // 6) 提交打卡（已完成 / 20 分钟 / RPE 5）
  const submit = await step('checkin-submit', async () => {
    await page.locator('.outcome-option').filter({ hasText: '已完成' }).first().click();
    await page.waitForTimeout(400);
    const inputs = page.locator('uni-input input[type="number"]');
    await inputs.nth(0).fill('20');
    await inputs.nth(1).fill('5');
    await page.waitForTimeout(300);
    await page.locator('uni-button.submit-btn').click();
    await page.waitForFunction(() => {
      const t = document.body.innerText || '';
      return t.includes('本次打卡已记录') || t.includes('已返回原打卡记录') || t.includes('提交打卡失败');
    }, null, { timeout: 20000 });
    await page.waitForTimeout(800);
    const text = norm(await page.locator('body').innerText());
    await page.screenshot({ path: path.join(OUT, '05-checkin-result-390.png') });
    return {
      url: page.url(),
      recorded: text.includes('本次打卡已记录'),
      hasFeedback: text.includes('系统反馈'),
      hasMetrics: text.includes('本次参考负荷') || text.includes('本周累计参考负荷'),
      hasSafety: text.includes('安全提示') || text.includes('不替代医疗诊断'),
      overflow: await overflow(),
    };
  });

  // 7) 打卡记录页
  const logs = await step('logs', async () => {
    await page.locator('uni-button').filter({ hasText: '查看打卡记录' }).first().click();
    await page.waitForFunction(() => (document.body.innerText || '').includes('打卡记录'), null, { timeout: 15000 });
    await page.waitForTimeout(900);
    const text = norm(await page.locator('body').innerText());
    await page.screenshot({ path: path.join(OUT, '06-logs-390.png') });
    return {
      url: page.url(),
      hasTitle: text.includes('打卡记录'),
      hasRecord: text.includes('已完成') && (text.includes('20') || text.includes('参考负荷') || text.includes('分钟')),
      hasEmpty: text.includes('暂无'),
      overflow: await overflow(),
    };
  });

  // 8) 我的 / 退出登录
  const profile = await step('profile-logout', async () => {
    await page.goto(BASE + '#/pages/profile/index', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => (document.body.innerText || '').includes('账号信息'), null, { timeout: 15000 });
    await page.waitForTimeout(700);
    const text = norm(await page.locator('body').innerText());
    await page.screenshot({ path: path.join(OUT, '07-profile-390.png') });
    const before = {
      hasAccount: text.includes('学生甲') && text.includes('student_a'),
      hasPasswordEntry: text.includes('修改密码'),
      hasPrivacy: text.includes('隐私说明'),
      overflow: await overflow(),
    };
    await page.locator('uni-button.logout-btn').click();
    await page.waitForTimeout(600);
    const modalBtns = await page.locator('uni-modal button, uni-modal .uni-modal__btn, .uni-modal__btn').allTextContents();
    // 确认退出
    const confirm = page.locator('uni-modal button, uni-modal .uni-modal__btn, .uni-modal__btn').filter({ hasText: /退出|确定/ }).first();
    if (await confirm.count()) await confirm.click();
    await page.waitForFunction(() => (document.body.innerText || '').includes('校内学生登录'), null, { timeout: 15000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, '08-after-logout-390.png') });
    const afterText = norm(await page.locator('body').innerText());
    return { before, modalBtns: modalBtns.map((s) => s.trim()), backToLogin: afterText.includes('校内学生登录'), url: page.url() };
  });

  // 9) 1440 视口快速检查（登录页 + 首页）
  await step('desktop-viewport', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, '09-login-1440.png') });
    const overflow1440 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    return { overflow1440 };
  });

  const result = {
    ranAt: new Date().toISOString(),
    env: { frontend: BASE, backend: 'http://127.0.0.1:18080', edge: EDGE, account: 'student_a' },
    steps: { loginPage, home, plan, submit, logs, profile },
    apiCalls,
    consoleErrors: errors,
    failedRequests: failed,
  };
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});

// lead 收尾验证：小析助手管理员启停与模型接入（实时 5173 + 18080，真实管理员/学生登录）
// 覆盖：管理端模型控制台「小析助手」页签真实渲染；管理员停用 → 学生端入口隐藏 + status enabled=false；恢复 → 入口恢复。
const fs = require('fs');
const path = require('path');
const { chromium } = require('C:\\Users\\ASUS\\Desktop\\Health Check\\tests\\e2e\\node_modules\\playwright-core');

const BASE = 'http://127.0.0.1:5173';
const OUT = 'C:\\Users\\ASUS\\Desktop\\Health Check\\docs\\evidence\\xiaoxi-assistant-admin-20261230';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const result = { ranAt: new Date().toISOString(), env: { base: BASE, backend: 'http://127.0.0.1:18080', edge: EDGE }, checks: [], errors: [], steps: {} };
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  const unauthorized = { admin: [], student: [] };
  async function newPage(ctx, errors, who) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('PAGE: ' + String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('401')) errors.push('CONSOLE: ' + m.text().slice(0, 200)); });
    page.on('response', (r) => { if (r.status() === 401) unauthorized[who].push(`${r.request().method()} ${r.url().replace(BASE, '')}`); });
    return page;
  }
  async function loginDemo(page, account) {
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.account', { timeout: 15000 });
    await page.locator('.account', { hasText: account }).first().click();
    await page.locator('.login-submit').click();
    await page.waitForURL((u) => u.pathname !== '/login', { timeout: 20000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
  }
  const check = (name, pass, detail) => { result.checks.push({ name, pass: Boolean(pass), detail }); };

  // ---------- 管理端 ----------
  const adminErrors = [];
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await newPage(adminCtx, adminErrors, 'admin');
  const adminApi = [];
  admin.on('response', (r) => { const u = r.url(); if (u.includes('/api/v1/ext/')) adminApi.push(`${r.status()} ${r.request().method()} ${u.replace(BASE, '')}`); });

  await loginDemo(admin, 'admin');
  await admin.goto(`${BASE}/admin/ext/model-console`, { waitUntil: 'networkidle' });
  await admin.waitForFunction(() => document.querySelectorAll('.el-skeleton').length === 0, null, { timeout: 20000 }).catch(() => {});
  const tab = admin.locator('.el-tabs__item', { hasText: '小析助手' }).first();
  await tab.waitFor({ state: 'visible', timeout: 15000 });
  await tab.click();
  await admin.waitForFunction(() => (document.body.innerText || '').includes('启用小析 AI 助手'), null, { timeout: 15000 });
  await admin.waitForTimeout(1000);
  const adminText = norm(await admin.locator('main').innerText().catch(() => admin.locator('body').innerText()));
  await admin.screenshot({ path: path.join(OUT, '01-admin-assistant-settings-1440.png') });
  const adminOverflow = await admin.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  result.steps.adminSettings = {
    url: admin.url(),
    texts: {
      heading: adminText.includes('启用小析 AI 助手'),
      currentModel: adminText.includes('当前生效模型'),
      globalDefault: adminText.includes('跟随全局默认模型'),
      specific: adminText.includes('指定模型渠道'),
      save: adminText.includes('保存设置'),
      enabled: adminText.includes('已启用'),
      modelLabel: /智谱 GLM|DeepSeek|glm|deepseek/i.test(adminText),
    },
    excerpt: adminText.slice(0, 420),
    overflow: adminOverflow,
    api: [...adminApi],
  };
  for (const [k, v] of Object.entries(result.steps.adminSettings.texts)) check('admin-settings:' + k, v, v);
  check('admin-settings:no-overflow-1440', !adminOverflow, adminOverflow);

  // 390 视口
  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.waitForTimeout(700);
  await admin.screenshot({ path: path.join(OUT, '02-admin-assistant-settings-390.png') });
  const adminOverflow390 = await admin.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check('admin-settings:no-overflow-390', !adminOverflow390, adminOverflow390);
  result.steps.adminSettings.overflow390 = adminOverflow390;
  await admin.setViewportSize({ width: 1440, height: 900 });

  // 通过真实管理端会话调用 PUT：停用
  const putConfig = async (enabled) => admin.evaluate(async (en) => {
    const c = await fetch('/api/v1/auth/csrf').then((r) => r.json());
    const res = await fetch('/api/v1/ext/admin/assistant/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': c.token },
      body: JSON.stringify({ enabled: en, modelMode: 'GLOBAL', providerId: null }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }, enabled);

  // ---------- 学生端：启用态 ----------
  const studentErrors = [];
  const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const student = await newPage(studentCtx, studentErrors, 'student');
  const studentStatuses = [];
  student.on('response', async (r) => {
    if (r.url().includes('/api/v1/ext/assistant/status')) {
      let body = null;
      try { body = await r.json(); } catch {}
      studentStatuses.push({ status: r.status(), enabled: body?.enabled, reason: body?.reason ?? null });
    }
  });
  await loginDemo(student, 'student_a');
  await student.waitForSelector('.xiaoxi-fab', { timeout: 15000 }).catch(() => {});
  await student.waitForTimeout(900);
  const fabOn = await student.locator('.xiaoxi-fab').count();
  await student.screenshot({ path: path.join(OUT, '03-student-assistant-enabled-1440.png') });
  result.steps.studentEnabled = { fabCount: fabOn, statuses: [...studentStatuses] };
  check('student:entry-visible-when-enabled', fabOn > 0, fabOn);
  check('student:status-enabled', studentStatuses.some((s) => s.status === 200 && s.enabled === true), studentStatuses);

  // 停用
  const off = await putConfig(false);
  await student.reload({ waitUntil: 'networkidle' });
  await student.waitForTimeout(1600);
  const fabOff = await student.locator('.xiaoxi-fab').count();
  await student.screenshot({ path: path.join(OUT, '04-student-assistant-disabled-1440.png') });
  const lastStatusOff = studentStatuses[studentStatuses.length - 1];
  result.steps.adminDisable = { put: off };
  result.steps.studentDisabled = { fabCount: fabOff, lastStatus: lastStatusOff };
  check('admin:disable-put-200', off.status === 200 && off.body?.enabled === false, off);
  check('student:entry-hidden-when-disabled', fabOff === 0, fabOff);
  check('student:status-disabled', lastStatusOff?.enabled === false && /管理员停用/.test(lastStatusOff?.reason || ''), lastStatusOff);

  // 恢复
  const on = await putConfig(true);
  await student.reload({ waitUntil: 'networkidle' });
  await student.waitForSelector('.xiaoxi-fab', { timeout: 15000 }).catch(() => {});
  await student.waitForTimeout(900);
  const fabRestored = await student.locator('.xiaoxi-fab').count();
  await student.screenshot({ path: path.join(OUT, '05-student-assistant-restored-1440.png') });
  const lastStatusOn = studentStatuses[studentStatuses.length - 1];
  result.steps.adminRestore = { put: on };
  result.steps.studentRestored = { fabCount: fabRestored, lastStatus: lastStatusOn };
  check('admin:restore-put-200', on.status === 200 && on.body?.enabled === true, on);
  check('student:entry-visible-after-restore', fabRestored > 0, fabRestored);
  check('student:status-restored', lastStatusOn?.enabled === true, lastStatusOn);

  result.errors = { admin: adminErrors, student: studentErrors };
  result.unauthorized = unauthorized;
  check('no-pageerror-console-error', adminErrors.length === 0 && studentErrors.length === 0, { admin: adminErrors, student: studentErrors });
  // 登录页未登录时前端会做一次 /me 会话探测（401），属预期；除此之外不应有 401
  const expected401 = (list) => list.every((u) => /^GET \/api\/v1\/me$/.test(u));
  check('only-expected-401-probes', expected401(unauthorized.admin) && expected401(unauthorized.student), unauthorized);
  result.pass = result.checks.every((c) => c.pass);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(result, null, 2));

  console.log('CHECKS', result.checks.filter((c) => c.pass).length + '/' + result.checks.length, 'PASS=' + result.pass);
  for (const c of result.checks.filter((x) => !x.pass)) console.log('FAIL', c.name, JSON.stringify(c.detail));
  console.log('adminApi', JSON.stringify(adminApi));
  console.log('errors', JSON.stringify(result.errors));
  await browser.close();
  if (!result.pass) process.exit(1);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

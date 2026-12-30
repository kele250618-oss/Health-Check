// lead 收尾验证：P-01 认证页可访问性补强真实浏览器检查（5173 + 18080 真实公开配置；不提交注册/发送验证码）
const fs = require('fs');
const path = require('path');
const { chromium } = require('C:\\Users\\ASUS\\Desktop\\Health Check\\tests\\e2e\\node_modules\\playwright-core');

const BASE = 'http://127.0.0.1:5173';
const OUT = 'C:\\Users\\ASUS\\Desktop\\Health Check\\docs\\evidence\\auth-a11y-20261230';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const result = { ranAt: new Date().toISOString(), env: { base: BASE, edge: EDGE }, checks: [], errors: [] };
  const check = (name, pass, detail) => { result.checks.push({ name, pass: Boolean(pass), detail }); };
  const errors = [];
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  async function newPage(width, height) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('PAGE: ' + String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('401')) errors.push('CONSOLE: ' + m.text().slice(0, 180)); });
    return page;
  }
  const activeName = (page) => page.evaluate(() => {
    const el = document.activeElement;
    return el ? (el.getAttribute('name') || el.getAttribute('autocomplete') || el.tagName) : null;
  });

  // ---------- 注册页 ----------
  const register = await newPage(1440, 900);
  await register.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
  await register.waitForTimeout(700);
  const rulesText = norm(await register.locator('#register-password-rules').innerText());
  check('register:rules-visible', rulesText.includes('密码规则') && rulesText.includes('8～72 位') && rulesText.includes('两次输入一致'), rulesText);
  const live = await register.locator('.register-rules__status').getAttribute('aria-live');
  check('register:rules-aria-live', live === 'polite', live);
  const desc = await register.locator('input[name="password"]').getAttribute('aria-describedby');
  check('register:password-describedby-rules', (desc || '').includes('register-password-rules'), desc);
  await register.screenshot({ path: path.join(OUT, '01-register-rules-1440.png') });

  // 空提交 → 字段错误就近显示 + 聚焦首个错误字段
  await register.locator('.register-submit').click();
  await register.waitForTimeout(400);
  const loginErr = await register.locator('#register-login-error').innerText().catch(() => '');
  const ariaInvalid = await register.locator('input[name="login"]').getAttribute('aria-invalid');
  const loginDesc = await register.locator('input[name="login"]').getAttribute('aria-describedby');
  const active1 = await activeName(register);
  check('register:field-error-inline', loginErr.includes('账号须为 3~30 位'), loginErr);
  check('register:field-aria', ariaInvalid === 'true' && (loginDesc || '').includes('register-login-error'), { ariaInvalid, loginDesc });
  check('register:focus-first-error', active1 === 'login', active1);
  await register.screenshot({ path: path.join(OUT, '02-register-field-error-1440.png') });

  // 输入规则实时更新
  await register.locator('input[name="password"]').fill('short');
  await register.waitForTimeout(250);
  const statusShort = norm(await register.locator('.register-rules__status').innerText());
  check('register:rules-status-short', statusShort.includes('8～72 位'), statusShort);
  await register.locator('input[name="password"]').fill('NewPass!123');
  await register.locator('input[name="confirmPassword"]').fill('NewPass!123');
  await register.waitForTimeout(250);
  const statusMatched = norm(await register.locator('.register-rules__status').innerText());
  const metCount = await register.locator('.register-rules__list li.is-met').count();
  check('register:rules-status-matched', statusMatched.includes('密码符合要求') && metCount === 2, { statusMatched, metCount });

  // 390 视口
  await register.setViewportSize({ width: 390, height: 844 });
  await register.waitForTimeout(500);
  const overflow390 = await register.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  await register.screenshot({ path: path.join(OUT, '03-register-rules-390.png') });
  check('register:no-overflow-390', !overflow390, overflow390);

  // ---------- 登录页 ----------
  const login = await newPage(1440, 900);
  await login.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await login.waitForTimeout(700);
  await login.locator('.login-submit').click();
  await login.waitForTimeout(500);
  const loginAlert = await login.locator('#login-error').innerText().catch(() => '');
  const loginActive = await activeName(login);
  const loginDescAttr = await login.locator('input[autocomplete="username"]').getAttribute('aria-describedby');
  check('login:alert-aria', loginAlert.includes('请检查账号与密码填写') && (loginDescAttr || '') === 'login-error', { loginAlert: loginAlert.slice(0, 60), loginDescAttr });
  // Element Plus 输入框无 name 属性，返回 autocomplete="username"（账号）或 "current-password"（密码）
  check('login:focus-first-error', loginActive === 'username', loginActive);
  await login.screenshot({ path: path.join(OUT, '04-login-error-focus-1440.png') });

  // ---------- 忘记密码页 ----------
  const forgot = await newPage(390, 844);
  await forgot.goto(`${BASE}/forgot-password`, { waitUntil: 'networkidle' });
  await forgot.waitForTimeout(700);
  await forgot.locator('.reset-submit').click();
  await forgot.waitForTimeout(500);
  const resetErr = await forgot.locator('#reset-error').innerText().catch(() => '');
  const resetActive = await activeName(forgot);
  const resetDesc = await forgot.locator('input[name="identifier"]').getAttribute('aria-describedby');
  const resetOverflow = await forgot.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check('forgot:error-aria', resetErr.includes('请输入账号、邮箱或手机号') && (resetDesc || '') === 'reset-error', { resetErr, resetDesc });
  check('forgot:focus-first-error', resetActive === 'identifier', resetActive);
  check('forgot:no-overflow-390', !resetOverflow, resetOverflow);
  await forgot.screenshot({ path: path.join(OUT, '05-forgot-error-focus-390.png') });

  result.errors = errors;
  check('no-pageerror-console-error', errors.length === 0, errors);
  result.pass = result.checks.every((c) => c.pass);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(result, null, 2));
  console.log('CHECKS', result.checks.filter((c) => c.pass).length + '/' + result.checks.length, 'PASS=' + result.pass);
  for (const c of result.checks.filter((x) => !x.pass)) console.log('FAIL', c.name, JSON.stringify(c.detail));
  await browser.close();
  if (!result.pass) process.exit(1);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

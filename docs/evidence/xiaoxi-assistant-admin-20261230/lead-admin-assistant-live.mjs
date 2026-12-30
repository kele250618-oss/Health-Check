// lead 收尾验证：小析助手管理员启停与模型接入（实时 18080 开发库，只读 + 可选启停循环）
// 运行：node .runtime/lead-admin-assistant-live.mjs [--toggle]
const BASE = 'http://127.0.0.1:18080';
const mode = process.argv.includes('--toggle') ? 'toggle' : 'readonly';

class Client {
  constructor(name) { this.name = name; this.cookies = new Map(); }
  cookieHeader() { return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; '); }
  absorb(res) {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const line of list) {
      const [pair] = line.split(';');
      const idx = pair.indexOf('=');
      if (idx > 0) this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
    }
  }
  async req(method, path, { body, csrf } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookies.size) headers.Cookie = this.cookieHeader();
    if (csrf) headers['X-XSRF-TOKEN'] = csrf;
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    this.absorb(res);
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data };
  }
  async csrf() { const r = await this.req('GET', '/api/v1/auth/csrf'); return r.data?.token ?? ''; }
  async login(login, password) {
    const token = await this.csrf();
    const r = await this.req('POST', '/api/v1/sessions', { body: { login, password }, csrf: token });
    return { status: r.status, data: r.data, csrf: token };
  }
}

const out = { ranAt: new Date().toISOString(), mode, steps: [] };
const log = (name, value) => { out.steps.push({ name, ...value }); console.log(name, JSON.stringify(value)); };

const admin = new Client('admin');
const aLogin = await admin.login('admin', 'Demo@1234');
log('admin-login', { status: aLogin.status, role: aLogin.data?.role ?? aLogin.data?.user?.role ?? null });

const cfg0 = await admin.req('GET', '/api/v1/ext/admin/assistant/config');
log('admin-config', {
  status: cfg0.status,
  enabled: cfg0.data?.enabled, aiEnabled: cfg0.data?.aiEnabled, modelMode: cfg0.data?.modelMode,
  providerId: cfg0.data?.providerId, effectiveModelLabel: cfg0.data?.effectiveModelLabel,
  effectiveSource: cfg0.data?.effectiveSource,
  providerCount: Array.isArray(cfg0.data?.providers) ? cfg0.data.providers.length : null,
  leakedSecretKeys: Object.keys(cfg0.data || {}).filter(k => /key|secret|baseurl|base_url/i.test(k)),
  providerLeak: Array.isArray(cfg0.data?.providers) ? cfg0.data.providers.some(p => Object.keys(p || {}).some(k => /key|secret|baseurl|base_url|token/i.test(k))) : null,
});

const student = new Client('student');
const sLogin = await student.login('student_a', 'Demo@1234');
log('student-login', { status: sLogin.status, role: sLogin.data?.role ?? sLogin.data?.user?.role ?? null });
const st0 = await student.req('GET', '/api/v1/ext/assistant/status');
log('student-status', { status: st0.status, enabled: st0.data?.enabled, aiEnabled: st0.data?.aiEnabled, modelMode: st0.data?.modelMode, modelLabel: st0.data?.modelLabel, reason: st0.data?.reason ?? null, leakedSecretKeys: Object.keys(st0.data || {}).filter(k => /key|secret|baseurl|base_url|token/i.test(k)) });

const boundary = await student.req('GET', '/api/v1/ext/admin/assistant/config');
log('student-admin-config-403', { status: boundary.status, code: boundary.data?.code ?? null });

if (mode === 'toggle') {
  const initial = { enabled: cfg0.data?.enabled, modelMode: cfg0.data?.modelMode, providerId: cfg0.data?.providerId };
  // 登录后会话 CSRF 令牌会轮换：写操作前重新取一次
  const adminCsrf = await admin.csrf();
  const studentCsrf = await student.csrf();
  // 停用
  const off = await admin.req('PUT', '/api/v1/ext/admin/assistant/config', { body: { enabled: false, modelMode: initial.modelMode, providerId: initial.providerId }, csrf: adminCsrf });
  log('admin-disable', { status: off.status, enabled: off.data?.enabled, modelMode: off.data?.modelMode });
  const stOff = await student.req('GET', '/api/v1/ext/assistant/status');
  log('student-status-disabled', { status: stOff.status, enabled: stOff.data?.enabled, reason: stOff.data?.reason ?? null });
  const chatOff = await student.req('POST', '/api/v1/ext/assistant/chat', { body: { message: '你好', history: [] }, csrf: studentCsrf });
  log('student-chat-disabled', { status: chatOff.status, code: chatOff.data?.code ?? null, message: chatOff.data?.message ?? null });
  // 恢复
  const on = await admin.req('PUT', '/api/v1/ext/admin/assistant/config', { body: { enabled: true, modelMode: initial.modelMode, providerId: initial.providerId }, csrf: adminCsrf });
  log('admin-restore', { status: on.status, enabled: on.data?.enabled, modelMode: on.data?.modelMode, providerId: on.data?.providerId });
  const stOn = await student.req('GET', '/api/v1/ext/assistant/status');
  log('student-status-restored', { status: stOn.status, enabled: stOn.data?.enabled });
  out.initial = initial;
}
out.finalConfig = (await admin.req('GET', '/api/v1/ext/admin/assistant/config')).data?.enabled;
console.log('---RESULT---');
console.log(JSON.stringify(out, null, 2));

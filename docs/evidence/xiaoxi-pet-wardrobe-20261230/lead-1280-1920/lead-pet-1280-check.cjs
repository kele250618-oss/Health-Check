// lead 补充验收：小析桌宠在 1280×720 / 1920×1080 的可见性、安全停靠栏、抽屉不挤压与换装持久化
const fs = require('fs');
const path = require('path');
const { chromium } = require('C:\\Users\\ASUS\\Desktop\\Health Check\\tests\\e2e\\node_modules\\playwright-core');

const BASE = 'http://127.0.0.1:5173';
const OUT = 'C:\\Users\\ASUS\\Desktop\\Health Check\\.runtime\\lead-pet-1280';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const report = { ranAt: new Date().toISOString(), env: { base: BASE, edge: EDGE, account: 'student_a' }, scenarios: {}, errors: [] };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  async function open(viewport) {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('PAGE: ' + String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon') && !m.text().includes('401')) errors.push('CONSOLE: ' + m.text().slice(0, 160)); });
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.account', { timeout: 15000 });
    await page.locator('.account', { hasText: 'student_a' }).first().click();
    await page.locator('.login-submit').click();
    await page.waitForURL((u) => u.pathname !== '/login', { timeout: 20000 });
    await page.waitForLoadState('networkidle');
    return { ctx, page, errors };
  }
  async function closeGreeting(page) {
    const close = page.locator('.xiaoxi-greeting__close');
    if (await close.count()) { if (await close.first().isVisible().catch(() => false)) { await close.first().click(); await sleep(320); } }
  }
  async function read(page) {
    return page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1) }; };
      const fab = q('.xiaoxi-fab');
      const main = q('.main');
      const content = q('.content');
      const dock = q('.xiaoxi-pet-dock');
      const panel = q('#xiaoxi-panel');
      const mainCS = main ? getComputedStyle(main) : null;
      const panelCS = panel ? getComputedStyle(panel) : null;
      return {
        viewport: { w: innerWidth, h: innerHeight },
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        patrolOn: document.body.classList.contains('assistant-patrol-on'),
        dock: rect(dock),
        fab: rect(fab),
        fabDisplay: fab ? getComputedStyle(fab).display : null,
        fabState: fab?.getAttribute('data-pet-state') ?? null,
        fabOutfit: fab?.getAttribute('data-pet-outfit') ?? null,
        mascotOutfit: q('.xiaoxi-fab__mascot .xiaoxi-mascot')?.getAttribute('data-outfit') ?? null,
        main: rect(main),
        mainPaddingBottom: mainCS?.paddingBottom ?? null,
        content: rect(content),
        panel: rect(panel),
        panelPosition: panelCS?.position ?? null,
        greeting: rect(q('.xiaoxi-greeting')),
        storage: {
          outfit: localStorage.getItem('xiaoxi.pet.outfit.v1'),
          patrol: localStorage.getItem('xiaoxi.pet.patrol.v1'),
          hidden: localStorage.getItem('xiaoxi.pet.hidden.v1'),
        },
      };
    });
  }
  const check = (obj, name, pass, detail) => { obj.checks[name] = Boolean(pass); if (!pass) obj.fails.push({ name, detail }); };

  for (const [key, viewport] of [['1280x720', { width: 1280, height: 720 }], ['1920x1080', { width: 1920, height: 1080 }]]) {
    const { ctx, page, errors } = await open(viewport);
    const r = { checks: {}, fails: [], base: null, samples: [], open: null, closed: null, wardrobe: null, reloaded: null };
    try {
      await page.goto(`${BASE}/student`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 15000 });
      await closeGreeting(page);
      await page.mouse.move(5, 5);
      await sleep(600);
      const base = await read(page);
      r.base = base;
      check(r, 'dock-reserved-112', base.dock?.h === 112 && base.mainPaddingBottom === '112px', { dock: base.dock, pb: base.mainPaddingBottom });
      check(r, 'pet-visible-in-dock-band', !!base.fab && base.fab.w > 0 && base.fab.y >= base.dock.y - 1 && base.fab.bottom <= base.viewport.h + 1, { fab: base.fab, dock: base.dock });
      check(r, 'patrol-walking', base.fabState === 'walk' && base.patrolOn, { state: base.fabState, patrolOn: base.patrolOn });
      check(r, 'outfit-default', base.fabOutfit === 'default-sport' && base.mascotOutfit === 'default-sport', { fabOutfit: base.fabOutfit, mascotOutfit: base.mascotOutfit });
      await page.screenshot({ path: path.join(OUT, `${key}-walk.png`) });

      // 采样：在轨道内移动
      const trackLeft = Math.ceil(base.main.x) + 12;
      for (let i = 0; i < 6; i++) { const s = await read(page); r.samples.push(s.fab ? { x: s.fab.x, y: s.fab.y, state: s.fabState } : null); await sleep(300); }
      const xs = r.samples.map((s) => s && s.x).filter((v) => v !== null);
      check(r, 'moving', new Set(xs).size >= 4, xs);
      check(r, 'within-track-bounds', xs.every((x) => x >= trackLeft - 1 && x <= base.viewport.w - (base.fab?.w || 96) - 12 + 1), { xs, trackLeft, max: base.viewport.w - (base.fab?.w || 96) - 12 });
      check(r, 'same-rail-y', r.samples.every((s) => s && s.y === base.viewport.h - (base.fab?.h || 96) - 8), r.samples.map((s) => s && s.y));

      // 滚动到页尾：内容底部 <= 停靠栏顶部（不被遮挡）
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await sleep(500);
      const bottom = await read(page);
      check(r, 'page-end-no-overlap', bottom.content.bottom <= bottom.dock.y + 1, { contentBottom: bottom.content.bottom, dockTop: bottom.dock.y });
      await page.screenshot({ path: path.join(OUT, `${key}-page-end.png`) });

      // 打开抽屉：fixed 浮层、主内容宽度不被挤压、桌宠隐藏；关闭后恢复散步
      await page.evaluate(() => window.scrollTo(0, 0));
      await sleep(300);
      // 先悬停让巡逻暂停（真实用户点击移动中的桌宠时同样会先触发 hover 暂停），避免 Playwright 等待稳定期间桌宠走远/触发 30 秒归边
      const fabBox = await page.locator('.xiaoxi-fab').boundingBox();
      await page.mouse.move(fabBox.x + fabBox.width / 2, fabBox.y + fabBox.height / 2);
      await sleep(350);
      const beforeOpen = await read(page);
      await page.locator('.xiaoxi-fab').click();
      await page.waitForSelector('#xiaoxi-panel', { state: 'visible', timeout: 10000 });
      await page.mouse.move(5, 5);
      await sleep(700);
      const open = await read(page);
      r.open = { panel: open.panel, panelPosition: open.panelPosition, main: open.main, content: open.content, fabDisplay: open.fabDisplay, state: open.fabState };
      check(r, 'drawer-fixed-overlay', open.panelPosition === 'fixed' && !!open.panel && open.panel.w > 0, { pos: open.panelPosition, panel: open.panel });
      check(r, 'drawer-no-squeeze-main', open.main.w === beforeOpen.main.w && open.content.w === beforeOpen.content.w && open.main.x === beforeOpen.main.x, { before: { main: beforeOpen.main.w, content: beforeOpen.content.w }, after: { main: open.main.w, content: open.content.w } });
      check(r, 'drawer-panel-in-viewport', open.panel.x >= 0 && open.panel.right <= open.viewport.w + 1 && open.panel.y >= 0 && open.panel.bottom <= open.viewport.h + 1, open.panel);
      check(r, 'pet-hidden-while-drawer-open', open.fabDisplay === 'none' && open.fabState !== 'walk', { display: open.fabDisplay, state: open.fabState });
      await page.screenshot({ path: path.join(OUT, `${key}-drawer-open.png`) });

      // 关闭 → 回到停靠栏继续散步
      await page.locator('.xiaoxi-panel__actions .xiaoxi-icon-btn:last-child').click();
      await page.waitForSelector('#xiaoxi-panel', { state: 'detached', timeout: 5000 }).catch(() => {});
      await sleep(500);
      const closed = await read(page);
      r.closed = { fab: closed.fab, state: closed.fabState, display: closed.fabDisplay };
      const resumeDelta = Math.abs((closed.fab?.x ?? 0) - (beforeOpen.fab?.x ?? 0));
      check(r, 'pet-resumes-after-close', closed.fabDisplay !== 'none' && closed.fabState === 'walk' && resumeDelta <= 80, { before: beforeOpen.fab?.x, after: closed.fab?.x, state: closed.fabState, delta: resumeDelta });
      check(r, 'pet-in-dock-band-after-close', (closed.fab?.y ?? -1) >= (closed.dock?.y ?? 0) - 1 && (closed.fab?.bottom ?? 1e9) <= closed.viewport.h + 1, { fab: closed.fab, dock: closed.dock });

      // 换装：右键 → 选训练装 → localStorage 写入 → 刷新后保持
      const fabBox2 = await page.locator('.xiaoxi-fab').boundingBox();
      await page.mouse.move(fabBox2.x + fabBox2.width / 2, fabBox2.y + fabBox2.height / 2);
      await sleep(300);
      await page.locator('.xiaoxi-fab').click({ button: 'right' });
      await page.waitForSelector('.pet-wardrobe', { state: 'visible', timeout: 5000 });
      await sleep(250);
      await page.locator('.pet-wardrobe__outfit[data-outfit="training"]').click();
      await sleep(350);
      const trained = await read(page);
      r.wardrobe = { fabOutfit: trained.fabOutfit, mascotOutfit: trained.mascotOutfit, storage: trained.storage };
      check(r, 'outfit-switch-training', trained.fabOutfit === 'training' && trained.mascotOutfit === 'training' && trained.storage.outfit === 'training', r.wardrobe);
      await page.screenshot({ path: path.join(OUT, `${key}-outfit-training.png`) });
      // 关掉互动层（点击页面空白）
      await page.mouse.click(5, Math.round(viewport.height / 2));
      await sleep(250);
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('.xiaoxi-fab', { state: 'visible', timeout: 15000 });
      await closeGreeting(page);
      await page.mouse.move(5, 5);
      await sleep(500);
      const reloaded = await read(page);
      r.reloaded = { fabOutfit: reloaded.fabOutfit, mascotOutfit: reloaded.mascotOutfit, storage: reloaded.storage };
      check(r, 'outfit-persisted-after-reload', reloaded.fabOutfit === 'training' && reloaded.mascotOutfit === 'training' && reloaded.storage.outfit === 'training', r.reloaded);
      check(r, 'pet-visible-after-reload', !!reloaded.fab && reloaded.fab.w > 0 && reloaded.fabDisplay !== 'none' && reloaded.fab.y >= reloaded.dock.y - 1 && reloaded.fab.bottom <= reloaded.viewport.h + 1, { fab: reloaded.fab, dock: reloaded.dock });
      await page.screenshot({ path: path.join(OUT, `${key}-reloaded.png`) });
      report.scenarios[key] = r;
    } finally {
      report.errors.push(...errors.map((e) => `${key}: ${e}`));
      await ctx.close();
    }
  }
  await browser.close();
  report.pass = Object.values(report.scenarios).every((s) => s.fails.length === 0) && report.errors.length === 0;
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(report, null, 2));
  console.log('PASS=' + report.pass);
  for (const [k, s] of Object.entries(report.scenarios)) {
    console.log(`${k}: checks=${Object.keys(s.checks).length} fails=${s.fails.length ? JSON.stringify(s.fails) : 'none'}`);
  }
  console.log('errors', JSON.stringify(report.errors));
  if (!report.pass) process.exit(1);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

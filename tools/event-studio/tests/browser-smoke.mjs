#!/usr/bin/env node
/*
 * Event Studio 端到端冒烟测试（无外部依赖）
 * - 自行启动临时静态 HTTP 服务器（随机空闲端口）与无头 Chrome
 * - 覆盖：三示例、隔离测试、校验错误、新建/复制/删除、搜索筛选、保存/恢复/
 *         重置示例、导出校验/复制/下载、导入校验/冲突处理（副本/覆盖/跳过）、移动端
 * - 产出截图到 tests/screenshots/
 *
 * 运行：node tests/browser-smoke.mjs
 * 可用 CHROME_PATH 指定浏览器（默认自动探测 macOS / Linux 的 Chrome / Chromium）。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'screenshots');
const require = createRequire(import.meta.url);
const S = require(path.join(ROOT, 'schema.js'));

const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser'
].find((p) => fs.existsSync(p));

if (!CHROME) {
  console.log('SKIP: 未找到 Chrome/Chromium；可用 CHROME_PATH 指定后重跑。');
  process.exit(0);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml'
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(SHOTS, { recursive: true });
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'event-studio-e2e-'));
const userDir = path.join(tmpRoot, 'chrome-profile');
const downloadDir = path.join(tmpRoot, 'downloads');
fs.mkdirSync(downloadDir, { recursive: true });

let server = null;
let chrome = null;
let ws = null;
let seq = 0;
const pending = new Map();
const consoleErrors = [];
const networkRequests = [];
let base = '';
const passed = [];
let shotCount = 0;

function pass(label) { passed.push(label); console.log('  ✓ ' + label); }

async function evalJS(expression, options = {}) {
  const result = await send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: options.userGesture !== false
  });
  if (result.exceptionDetails) {
    throw new Error('页面内脚本异常：' + JSON.stringify(result.exceptionDetails).slice(0, 1200));
  }
  return result.result.value;
}

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function click(selector, wait = 140) {
  await evalJS(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) throw new Error('click: missing ' + ${JSON.stringify(selector)});
    e.click();
    return true;
  })()`);
  await sleep(wait);
}

async function realClick(selector) {
  await evalJS(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) throw new Error('realClick: missing ' + ${JSON.stringify(selector)});
    e.scrollIntoView({ block: 'center', inline: 'center' });
    return true;
  })()`);
  await sleep(160);
  const rect = JSON.parse(await evalJS(`JSON.stringify(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`));
  const x = Math.round(rect.x + rect.width / 2);
  const y = Math.round(rect.y + rect.height / 2);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(280);
}

async function setValue(selector, value, wait = 80) {
  await evalJS(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) throw new Error('setValue: missing ' + ${JSON.stringify(selector)});
    e.value = ${JSON.stringify(String(value))};
    e.dispatchEvent(new Event('input', { bubbles: true }));
    e.dispatchEvent(new Event('change', { bubbles: true }));
    return e.value;
  })()`);
  await sleep(wait);
}

async function setTextarea(selector, value) {
  await evalJS(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) throw new Error('setTextarea: missing ' + ${JSON.stringify(selector)});
    e.value = ${JSON.stringify(value)};
    e.dispatchEvent(new Event('input', { bubbles: true }));
    return e.value.length;
  })()`);
  await sleep(80);
}

async function text(selector) {
  return evalJS(`(document.querySelector(${JSON.stringify(selector)})?.innerText || '')`);
}

async function count(selector) {
  return evalJS(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
}

async function waitFor(expression, timeout = 3500, label = expression) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await evalJS(expression)) return true; } catch (e) { /* retry */ }
    await sleep(80);
  }
  throw new Error('waitFor 超时：' + label);
}

async function capture(filename) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, filename), Buffer.from(shot.data, 'base64'));
  shotCount++;
}

async function waitForDownload(regex, timeout = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const files = fs.readdirSync(downloadDir).filter((f) => regex.test(f) && !f.endsWith('.crdownload'));
    if (files.length) {
      const full = path.join(downloadDir, files[files.length - 1]);
      try {
        const txt = fs.readFileSync(full, 'utf8');
        if (txt.trim().length > 0) return { name: files[files.length - 1], text: txt, path: full };
      } catch (e) { /* still writing */ }
    }
    await sleep(100);
  }
  throw new Error('等待下载超时：' + regex + '；当前目录：' + JSON.stringify(fs.readdirSync(downloadDir)));
}

function exportSamplePack() {
  const samples = S.getSamples();
  const heat = samples[0];
  const weekly = {
    schemaVersion: 1, eventId: 'event_weekly_market_001', name: '周末集市', category: 'market',
    description: '周末集市开张，小吃更抢手。', priority: 50, durationMinutes: 180,
    trigger: { type: 'scheduled', season: 'spring', dayRange: [5, 5], startMinuteOfDay: 600, conditions: [] },
    effects: [{ type: 'category_demand_multiplier', targetId: 'category_snacks', value: 1.2 }],
    tags: ['spring', 'market'], cooldownDays: 2
  };
  return { schemaVersion: 1, packVersion: '1.2.0', events: [heat, weekly] };
}

async function main() {
  /* ---------- 静态服务器（随机空闲端口；不占用 7456） ---------- */
  server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url, 'http://127.0.0.1');
      let p = decodeURIComponent(u.pathname);
      if (p === '/') p = '/index.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); return;
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(fs.readFileSync(file));
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  console.log('Event Studio E2E · 临时服务器：' + base);

  /* ---------- 启动无头 Chrome（独立临时用户目录） ---------- */
  chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update',
    '--disable-sync', '--mute-audio', '--hide-scrollbars',
    `--user-data-dir=${userDir}`, '--remote-debugging-port=0', '--window-size=1440,900', 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'ignore'] });

  const devtoolsFile = path.join(userDir, 'DevToolsActivePort');
  let dport = null;
  for (let i = 0; i < 150; i++) {
    await sleep(100);
    if (fs.existsSync(devtoolsFile)) {
      dport = Number(fs.readFileSync(devtoolsFile, 'utf8').trim().split('\n')[0]);
      if (dport) break;
    }
  }
  if (!dport) throw new Error('Chrome DevTools 端口未就绪');
  let pages = [];
  for (let i = 0; i < 80; i++) {
    try { pages = await (await fetch(`http://127.0.0.1:${dport}/json/list`)).json(); if (pages.some((p) => p.type === 'page')) break; } catch (e) { /* retry */ }
    await sleep(100);
  }
  const page = pages.find((p) => p.type === 'page');
  if (!page) throw new Error('未找到页面 target');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
  ws.addEventListener('message', (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.id) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error))); else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push('exception: ' + (msg.params.exceptionDetails?.text || '') + ' ' + (msg.params.exceptionDetails?.exception?.description || ''));
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push('console.error: ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') consoleErrors.push('log: ' + msg.params.entry.text);
    if (msg.method === 'Network.requestWillBeSent') networkRequests.push(msg.params.request.url);
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try { await send('Browser.grantPermissions', { origin: base, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }); } catch (e) { /* optional */ }
  try { await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir, eventsEnabled: true }); } catch (e) { /* fallback below */ }
  await send('Page.navigate', { url: base + '/index.html' });
  await waitFor(`document.readyState === 'complete' && !!document.getElementById('eventList')`, 6000, '页面加载');
  await sleep(450);
  await send('Page.bringToFront');

  /* ================================================================== *
   * 1. 首次打开：三个示例、标题、无横向溢出、主界面截图
   * ================================================================== */
  console.log('\n[1] 首次打开 · 预置示例');
  assert.equal(await evalJS('document.title'), '小城有间店 · 事件生成器 Event Studio');
  assert.equal((await text('.brand-title')).replace(/\s+/g, ' ').trim(), '小城有间店 · 事件生成器 Event Studio');
  const initialNames = await evalJS(`[...document.querySelectorAll('.event-card .ev-name')].map(e => e.textContent)`);
  assert.deepEqual(initialNames, ['持续高温', '连续阴雨', '学校运动会']);
  assert.equal(await evalJS(`document.getElementById('packVersion').value`), '1.0.0');
  assert.equal(await evalJS(`document.getElementById('validationPill').textContent`), '校验通过');
  assert.equal(await count('.event-card'), 3);
  assert.equal(await count('.filter-chip'), 8);
  const catValues = await evalJS(`[...document.querySelectorAll('#category option')].map(o => o.value)`);
  assert.deepEqual(catValues, ['market', 'festival', 'weather', 'town', 'npc', 'shop', 'random']);
  const initialOverflow = await evalJS(`document.documentElement.scrollWidth - innerWidth`);
  assert.ok(initialOverflow <= 1, '初始页面不应横向溢出：' + initialOverflow);
  assert.ok(!(await text('#previewBody')).includes('先修正校验问题'));
  assert.ok((await text('#previewBody')).includes('饮料分类需求'));
  assert.ok((await text('#previewBody')).includes('×1.30'));
  assert.ok((await text('#previewBody')).includes('生效期间没有其它定时事件重叠'));
  assert.equal(await evalJS(`Object.keys(localStorage).length`), 0, '首次打开不应预写 localStorage');
  await evalJS('window.scrollTo(0, 0)');
  await sleep(200);
  await capture('01-studio-desktop.png');
  pass('首次打开即加载 3 个示例（真实配置 ID、名称、packVersion 1.0.0）');
  pass('标题、7 分类筛选、实时预览与无横向溢出检查通过；截图 01-studio-desktop.png');

  /* ================================================================== *
   * 2. 三个示例的隔离测试
   * ================================================================== */
  console.log('\n[2] 隔离试跑 · 三个示例');
  const simCases = [
    {
      index: 0, name: '持续高温', rows: 97, active: 72, endAbs: 40800 + 4320, endLabel: '夏季 第4日 08:00',
      headline: [/夏季 第1日 08:00 触发/, /饮料需求 ×1\.30/, /夏季 第4日 08:00 结束 → 恢复基线/],
      metric: [/categoryDemandBps\.category_drinks/, /10000 bps/, /13000 bps/]
    },
    {
      index: 1, name: '连续阴雨', rows: 73, active: 48, endAbs: 10560 + 2880, endLabel: '春季 第10日 08:00',
      headline: [/春季 第8日 08:00 触发/, /小店客流 ×0\.65/, /春季 第10日 08:00 结束 → 恢复基线/],
      metric: [/footfallMultiplier/, /×1\.00/, /×0\.65/]
    },
    {
      index: 2, name: '学校运动会', rows: 37, active: 12, endAbs: 6240 + 720, endLabel: '春季 第5日 20:00',
      headline: [/春季 第5日 08:00 触发/, /学生生成权重 ×1\.50/, /饮料需求 ×1\.25/, /零食需求 ×1\.15/, /春季 第5日 20:00 结束 → 恢复基线/],
      metric: [/spawnArchetypeWeights\.customer_student/, /categoryDemandBps\.category_drinks/, /categoryDemandBps\.category_snacks/, /×1\.50/, /12500 bps/, /11500 bps/]
    }
  ];
  for (const c of simCases) {
    await evalJS('window.scrollTo(0, 0)');
    await sleep(100);
    await click(`.event-card[data-index="${c.index}"]`, 180);
    assert.equal(await evalJS(`document.getElementById('editorTitle').textContent`), c.name);
    assert.ok((await text('#simOutput')).includes('等待一次隔离试跑'), '切换事件后应重置试跑输出');
    await click('#btnRunSim', 240);
    const rows = await count('#simOutput [data-sim-row]');
    const active = await count('#simOutput [data-sim-row][data-active="1"]');
    assert.equal(rows, c.rows, c.name + ' 时间线采样点数');
    assert.equal(active, c.active, c.name + ' 生效采样点数');
    const headline = await text('.sim-headline');
    for (const re of c.headline) assert.match(headline, re, c.name + ' 结论：' + headline);
    const metric = await text('.sim-metric-table tbody');
    for (const re of c.metric) assert.match(metric, re, c.name + ' 倍率表');
    const endRowInfo = await evalJS(`(() => {
      const r = document.querySelector('#simOutput [data-sim-row][data-abs-minute="${c.endAbs}"]');
      return r ? { active: r.dataset.active, text: r.innerText } : null;
    })()`);
    assert.ok(endRowInfo, c.name + ' 应有结束时刻采样行 ' + c.endAbs);
    assert.equal(endRowInfo.active, '0', c.name + ' 结束时刻应不再生效');
    assert.match(endRowInfo.text, /结束/);
    assert.match(endRowInfo.text, /恢复基线/);
    const firstRow = await evalJS(`document.querySelector('#simOutput [data-sim-row]').innerText`);
    assert.match(firstRow, /生效中/);
    assert.match(firstRow, /触发/);
    pass(c.name + '：' + rows + ' 个采样点，生效 ' + active + ' 个；' + c.headline.map((r) => r.source).join(' / '));
  }

  // 热浪测试台截图
  await evalJS('window.scrollTo(0, 0)');
  await click('.event-card[data-index="0"]', 160);
  await click('#btnRunSim', 220);
  await evalJS(`document.getElementById('testbench').scrollIntoView({ block: 'start' })`);
  await sleep(250);
  await capture('02-testbench-heat.png');
  const tbText = await text('#testbench');
  assert.ok(tbText.includes('隔离测试会话，不读写游戏正式存档'));
  assert.ok(tbText.includes('重算') === false);
  pass('隔离试跑台明确标注「隔离测试会话，不读写游戏正式存档」；截图 02-testbench-heat.png');

  /* ================================================================== *
   * 3. 校验错误：字段级 + 校验清单 + 点击跳转
   * ================================================================== */
  console.log('\n[3] 严格校验 · 错误展示与跳转');
  await evalJS('window.scrollTo(0, 0)');
  await click('.event-card[data-index="0"]', 160);
  await setValue('#eventId', 'Bad ID', 180);
  assert.match(await text('#validationPill'), /需修正 1 项/);
  const vbPaths = await evalJS(`[...document.querySelectorAll('.vb-error .vb-path')].map(e => e.textContent)`);
  assert.deepEqual(vbPaths, ['eventId']);
  assert.match(await text('.vb-error .vb-msg'), /a-z/);
  assert.equal(await evalJS(`document.getElementById('eventId').classList.contains('is-invalid')`), true);
  assert.ok((await text('#previewBody')).includes('先修正校验问题'));
  await click('.vb-error', 200);
  assert.equal(await evalJS('document.activeElement.id'), 'eventId');
  await setValue('#eventId', 'event_summer_heat_001', 160);
  assert.equal(await evalJS(`document.getElementById('validationPill').textContent`), '校验通过');
  assert.equal(await count('.vb-error'), 0);
  pass('非法 eventId 报错含路径与原因、输入框标红、预览阻断、点击清单跳到字段、修复后恢复通过');

  // 标签重复校验
  await setValue('#tagsText', 'summer, weather, summer', 160);
  assert.match(await text('#validationPill'), /需修正 1 项/);
  const tagPaths = await evalJS(`[...document.querySelectorAll('.vb-error .vb-path')].map(e => e.textContent)`);
  assert.deepEqual(tagPaths, ['tags[2]']);
  assert.equal(await evalJS(`document.getElementById('tagsText').classList.contains('is-invalid')`), true);
  await setValue('#tagsText', 'summer, weather, market', 160);
  assert.equal(await evalJS(`document.getElementById('validationPill').textContent`), '校验通过');
  pass('tags 重复报错路径 tags[2]，修复后通过');

  /* ================================================================== *
   * 4. 搜索与分类筛选、复制与删除
   * ================================================================== */
  console.log('\n[4] 搜索 / 筛选 / 复制 / 删除');
  await setValue('#searchInput', '雨', 160);
  assert.equal(await count('.event-card'), 1);
  assert.equal(await text('.event-card .ev-name'), '连续阴雨');
  assert.equal(await count('.filter-chip[data-category="weather"]'), 1);
  await click('.filter-chip[data-category="weather"]', 160);
  assert.equal(await count('.event-card'), 1);
  await setValue('#searchInput', '', 160);
  assert.equal(await count('.event-card'), 2, '天气分类应有 2 个事件');
  await click('.filter-chip[data-category="all"]', 160);
  assert.equal(await count('.event-card'), 3);
  pass('搜索「雨」、天气分类筛选与恢复全部正常');

  await click('.event-card[data-index="0"]', 160);
  await click('#btnDuplicate', 280);
  assert.equal(await count('.event-card'), 4);
  assert.equal(await evalJS(`document.getElementById('eventId').value`), 'event_summer_heat_001_copy');
  assert.equal(await evalJS(`document.getElementById('name').value`), '持续高温（副本）');
  assert.equal(await evalJS(`document.getElementById('editorTitle').textContent`), '持续高温（副本）');
  await click('#btnDelete', 220);
  assert.equal(await evalJS(`!document.getElementById('modalLayer').hidden`), true);
  assert.match(await text('#modalTitle'), /删除事件/);
  assert.match(await text('#modalBody'), /持续高温（副本）/);
  await click('.modal-actions .btn-brick', 350);
  assert.equal(await evalJS(`!document.getElementById('modalLayer').hidden`), false);
  assert.equal(await count('.event-card'), 3);
  assert.ok(!(await evalJS(`[...document.querySelectorAll('.ev-id')].map(e => e.textContent)`)).includes('event_summer_heat_001_copy'));
  pass('复制自动生成新 ID + 「（副本）」名称；删除需确认弹窗并成功移除');

  /* ================================================================== *
   * 5. 新建随机事件 + 条件 + 效果增删 + 保存草稿 + 重新载入
   * ================================================================== */
  console.log('\n[5] 新建、编辑、草稿保存与自动恢复');
  await click('#btnNewEvent', 260);
  assert.equal(await count('.event-card'), 4);
  assert.equal(await evalJS(`document.getElementById('eventId').value`), 'event_market_001');
  assert.equal(await evalJS('document.activeElement.id'), 'name');
  await setValue('#name', '夜市书摊', 100);
  await setValue('#eventId', 'event_night_stall_001', 100);
  await setValue('#category', 'shop', 100);
  await setValue('#description', '夜市开张，街坊来逛。', 100);
  await setValue('#durationMinutes', '90', 120);
  await setValue('#tagsText', 'night, market', 100);
  assert.match(await text('#durationBreakdown'), /90 分钟 ≈ 1\.5 小时 ≈ 0\.0625 天/);
  await click('#triggerTabRandom', 160);
  assert.equal(await evalJS(`document.getElementById('scheduledPanel').hidden`), true);
  assert.equal(await evalJS(`document.getElementById('randomPanel').hidden`), false);
  assert.equal(await evalJS(`document.getElementById('simSeedWrap').hidden`), false);
  assert.equal(await evalJS(`document.getElementById('btnAlignTrigger').hidden`), true);
  await setValue('#chanceBps', '2500', 100);
  await setValue('#checkIntervalMinutes', '30', 100);
  assert.match(await text('#chanceHint'), /25\.00%/);
  assert.match(await text('#intervalHint'), /每 30 分钟检查一次 · 每日 48 次/);

  await click('#btnAddCondition', 180);
  assert.equal(await count('.cond-row'), 1);
  assert.equal(await evalJS(`document.getElementById('simCondWrap').hidden`), false);
  await setValue('.cond-row [data-cond="value"]', '10', 100);
  await click('#btnFillConditions', 160);
  assert.equal(await evalJS(`document.getElementById('simOrders').value`), '10');
  assert.match(await text('#simCondHint'), /累计完成订单数下限 = 10/);

  await click('#btnAddEffect', 200);
  assert.equal(await count('.effect-row'), 2);
  assert.equal(await evalJS(`document.getElementById('effectsCount').textContent`), '2 / 8');
  await evalJS(`(() => {
    const row = document.querySelectorAll('.effect-row')[1];
    const s = row.querySelector('[data-eff="type"]');
    s.value = 'customer_spawn_multiplier';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sleep(220);
  assert.equal(await count('.effect-row .eff-field-arch'), 1, '切换为顾客生成倍率后应出现 archetypeId 选择');
  await setValue('.effect-row:nth-child(2) [data-eff="value"]', '1.5', 100);
  await setValue('.effect-row:nth-child(2) [data-eff="archetypeId"]', 'customer_student', 140);
  assert.ok((await text('#previewBody')).includes('学生顾客生成权重'));
  assert.ok((await text('#previewBody')).includes('×1.50'));
  assert.ok((await text('#previewBody')).includes('随机触发没有固定开始 / 结束时间'));
  assert.equal(await evalJS(`document.getElementById('validationPill').textContent`), '校验通过');

  // 预览 CTA 运行随机隔离测试
  await click('.pv-run-btn', 350);
  assert.ok(await count('#simOutput [data-sim-row]') >= 30, '随机事件应生成时间线');
  assert.ok((await text('#simOutput')).includes('随机检查记录') || (await text('#simOutput')).includes('条件未满足'));
  assert.match(await text('.sim-headline'), /春季 第1日 08:00|条件未满足|未触发/);
  await evalJS('window.scrollTo(0, 0)');
  await sleep(150);

  await click('#btnSaveDraft', 260);
  assert.equal(await evalJS(`document.getElementById('saveChipText').textContent`), '草稿已保存');
  assert.deepEqual(await evalJS('Object.keys(localStorage)'), ['town_shop.event_studio.draft.v1']);
  const stored = JSON.parse(await evalJS(`localStorage.getItem('town_shop.event_studio.draft.v1')`));
  assert.equal(stored.kind, 'town_shop_event_studio_draft');
  assert.equal(stored.events.length, 4);
  assert.equal(stored.events[3].eventId, 'event_night_stall_001');
  assert.equal(stored.events[3].triggerType, 'random');
  assert.equal(stored.selectedIndex, 3);
  pass('新建随机事件：ID 自动生成、随机参数、条件上下文、顾客生成原型、实时预览均正常');

  await send('Page.reload');
  await waitFor(`document.readyState === 'complete' && document.querySelectorAll('.event-card').length === 4`, 5000, '刷新后恢复草稿');
  await sleep(420);
  assert.equal(await count('.event-card'), 4);
  assert.deepEqual(await evalJS(`[...document.querySelectorAll('.event-card .ev-name')].map(e => e.textContent)`), ['持续高温', '连续阴雨', '学校运动会', '夜市书摊']);
  assert.equal(await evalJS(`document.getElementById('editorTitle').textContent`), '夜市书摊');
  assert.equal(await evalJS(`document.getElementById('saveChipText').textContent`), '草稿已保存');
  assert.equal(await evalJS(`document.getElementById('btnRestoreDraft').disabled`), false);
  assert.match(await text('#toastStack'), /已自动恢复上次保存的草稿/);
  assert.equal(await evalJS(`document.getElementById('triggerTabRandom').getAttribute('aria-pressed')`), 'true');
  assert.equal(await evalJS(`document.getElementById('packVersion').value`), '1.0.0');
  assert.equal(await evalJS(`document.getElementById('validationPill').textContent`), '校验通过');
  await send('Page.bringToFront');
  pass('刷新后自动恢复草稿（4 个事件、选中项、随机触发 UI），草稿只写自有 key');

  /* ================================================================== *
   * 6. packVersion + 导出：校验当前 JSON / 复制 / 下载 .json
   * ================================================================== */
  console.log('\n[6] packVersion 与导出 JSON');
  await click('#bumpVersion', 180);
  assert.equal(await evalJS(`document.getElementById('packVersion').value`), '1.0.1');
  assert.equal(await evalJS(`document.getElementById('packVersionError').textContent`), '');
  await setValue('#packVersion', '1.0.0', 160);
  assert.equal(await evalJS(`document.getElementById('saveChipText').textContent`), '草稿已保存');

  await click('#btnExport', 300);
  assert.equal(await evalJS(`document.getElementById('modalTitle').textContent`), '导出 JSON');
  assert.equal(await evalJS(`document.getElementById('exportText').readOnly`), true);
  const eventExportText = await evalJS(`document.getElementById('exportText').value`);
  const eventExportObj = JSON.parse(eventExportText);
  assert.equal(S.validateEvent(eventExportObj).ok, true);
  assert.equal(eventExportObj.eventId, 'event_night_stall_001');
  assert.equal(eventExportObj.trigger.type, 'random');
  assert.deepEqual(eventExportObj.trigger.conditions, [{ type: 'min_completed_orders', value: 10 }]);
  assert.equal(eventExportObj.effects[1].archetypeId, 'customer_student');
  assert.equal('visuals' in eventExportObj, false);
  const meta1 = await text('.export-meta');
  assert.match(meta1, /town-shop-event-event_night_stall_001-\d{8}\.json/);
  await click('#btnVerifyJson', 200);
  const verify1 = await text('#exportVerify');
  assert.match(verify1, /校验通过 · JSON 回读成功（单事件对象）/);
  assert.match(verify1, /效果总数/);
  assert.match(verify1, /2/);
  assert.equal(await evalJS(`document.getElementById('exportVerify').classList.contains('is-ok')`), true);

  await realClick('#btnExportCopy');
  await waitFor(`/已复制/.test(document.getElementById('toastStack').innerText)`, 2500, '复制成功提示');
  const clip = await evalJS(`navigator.clipboard.readText()`);
  assert.equal(clip, eventExportText, '剪贴板内容应与只读 JSON 文本一致');
  await click('#btnExportDownload', 250);
  const dl1 = await waitForDownload(/^town-shop-event-event_night_stall_001-\d{8}\.json$/);
  assert.equal(dl1.text, eventExportText);
  assert.equal(S.validateEvent(JSON.parse(dl1.text)).ok, true);

  // 切换整包导出
  await click('.export-scope-btn[data-scope="pack"]', 260);
  const packText = await evalJS(`document.getElementById('exportText').value`);
  const packObj = JSON.parse(packText);
  assert.equal(packObj.packVersion, '1.0.0');
  assert.equal(packObj.events.length, 4);
  assert.equal(S.validatePack(packObj).ok, true);
  assert.deepEqual(Object.keys(packObj), ['schemaVersion', 'packVersion', 'events']);
  assert.match(await text('.export-meta'), /town-shop-events-ping-\d{8}\.json/);
  await click('#btnVerifyJson', 200);
  assert.match(await text('#exportVerify'), /校验通过 · JSON 回读成功（内容包）/);
  assert.match(await text('#exportVerify'), /packVersion/);
  assert.equal(await evalJS(`document.getElementById('exportVerify').classList.contains('is-ok')`), true);
  await click('#btnExportDownload', 250);
  const dl2 = await waitForDownload(/^town-shop-events-ping-\d{8}\.json$/);
  assert.equal(dl2.text, packText);
  assert.equal(S.validatePack(JSON.parse(dl2.text)).ok, true);
  assert.equal(JSON.parse(dl2.text).events.length, 4);
  await click('#exportCloseBtn', 180);
  assert.equal(await evalJS(`document.getElementById('modalLayer').hidden`), true);
  pass('当前事件导出：只读预览 + 校验通过摘要 + 真实用户手势复制 + 下载 .json（文件名/契约正确）');
  pass('整包导出：packVersion 1.0.0、4 事件；回读校验通过并下载 town-shop-events-ping-<日期>.json');

  // 非法 packVersion 阻止整包导出
  await setValue('#packVersion', '1.2', 160);
  assert.match(await text('#packVersionError'), /1\.0\.0/);
  await click('#btnExport', 280);
  await click('.export-scope-btn[data-scope="pack"]', 220);
  const blockErr = await text('#exportRoot .report.is-err');
  assert.match(blockErr, /无法导出/);
  assert.match(blockErr, /packVersion/);
  assert.equal(await count('#exportText'), 0, '不合法时不得出现 JSON 预览');
  assert.equal(await count('#btnExportDownload'), 0, '不合法时不得提供下载按钮');
  await click('#exportCloseBtn', 160);
  await setValue('#packVersion', '1.0.0', 140);
  pass('packVersion 非法时：输入框提示 + 整包导出被阻止、不生成 JSON、不提供下载');

  /* ================================================================== *
   * 7. 导入：语法/字段错误、内容包冲突三策略、单事件
   * ================================================================== */
  console.log('\n[7] 导入 JSON · 校验与冲突处理');
  const importPack = exportSamplePack();
  const badPack = JSON.parse(JSON.stringify(importPack));
  badPack.events[0].extraField = 1;
  badPack.events[0].trigger.dayRange = [6, 2];
  badPack.events[0].effects[0].targetId = 'category_bogus';
  await click('#btnImport', 260);
  assert.equal(await evalJS(`document.activeElement.id`), 'importText');
  await setTextarea('#importText', JSON.stringify(badPack));
  await click('#btnImportValidate', 240);
  const importErrs = await evalJS(`[...document.querySelectorAll('#importReport .error-item')].map(e => e.querySelector('.error-path').textContent + ' | ' + e.querySelector('.error-msg').textContent)`);
  assert.equal(importErrs.length, 3);
  assert.ok(importErrs.some((s) => s.startsWith('events[0].extraField | 未知字段')));
  assert.ok(importErrs.some((s) => s.startsWith('events[0].trigger.dayRange | 需为')));
  assert.ok(importErrs.some((s) => s.startsWith('events[0].effects[0].targetId | 需为分类')));
  assert.equal(await evalJS(`document.getElementById('btnImportApply').disabled`), true);
  assert.equal(await count('.import-event-row'), 0);
  pass('内容包非法：未知字段 / dayRange / targetId 均给出「字段路径 + 中文原因」，禁止应用');

  // 语法错误
  await setTextarea('#importText', '{ "schemaVersion": 1, ');
  await click('#btnImportValidate', 200);
  assert.match(await text('#importReport .report.is-err'), /JSON 语法错误/);
  assert.equal(await evalJS(`document.getElementById('btnImportApply').disabled`), true);
  pass('JSON 语法错误有可读提示且不崩溃');

  // 合法内容包：1 冲突（高温）+ 1 新事件（周末集市）
  await setTextarea('#importText', JSON.stringify(importPack));
  await click('#btnImportValidate', 280);
  assert.equal(await evalJS(`document.getElementById('btnImportApply').disabled`), false);
  assert.match(await text('#importReport .report.is-ok'), /校验通过 · 内容包 · 2 个事件/);
  assert.equal(await count('.import-event-row'), 2);
  assert.equal(await count('.import-event-row.is-conflict'), 1);
  assert.equal(await evalJS(`document.querySelector('input[name="importConflictPolicy"]:checked').value`), 'copy');
  assert.ok((await text('#importConfirm')).includes('event_summer_heat_001_copy'));
  assert.equal(await evalJS(`document.getElementById('importAdoptVersion').checked`), true);
  await click('#btnImportApply', 420);
  assert.equal(await evalJS(`document.getElementById('modalLayer').hidden`), true);
  assert.equal(await count('.event-card'), 6);
  let ids = await evalJS(`[...document.querySelectorAll('.ev-id')].map(e => e.textContent)`);
  assert.ok(ids.includes('event_summer_heat_001_copy'), '冲突副本 ID 应存在');
  assert.ok(ids.includes('event_weekly_market_001'), '新事件应存在');
  assert.equal(ids.filter((x) => x === 'event_summer_heat_001').length, 1, '原事件保留且未被覆盖');
  assert.equal(await evalJS(`document.getElementById('eventId').value`), 'event_summer_heat_001_copy');
  assert.equal(await evalJS(`document.getElementById('packVersion').value`), '1.2.0');
  assert.match(await text('#toastStack'), /副本 event_summer_heat_001 → event_summer_heat_001_copy/);
  assert.equal(await evalJS(`document.getElementById('saveChipText').textContent`), '有未保存修改');
  assert.equal(await evalJS(`document.getElementById('validationPill').textContent`), '校验通过');
  pass('合法内容包默认「副本」策略：原事件保留、副本 ID 自动生成、新事件加入、packVersion 采用 1.2.0、打开首条导入事件');

  // 再次导入 → 覆盖
  await click('#btnImport', 240);
  await setTextarea('#importText', JSON.stringify(importPack));
  await click('#btnImportValidate', 260);
  await evalJS(`(() => { document.querySelector('input[name="importConflictPolicy"][value="overwrite"]').click(); return true; })()`);
  await sleep(240);
  assert.equal(await evalJS(`document.querySelector('input[name="importConflictPolicy"]:checked').value`), 'overwrite');
  assert.match(await text('#btnImportApply'), /覆盖并导入（2）/);
  await click('#btnImportApply', 420);
  assert.equal(await count('.event-card'), 6);
  ids = await evalJS(`[...document.querySelectorAll('.ev-id')].map(e => e.textContent)`);
  assert.equal(ids.filter((x) => x === 'event_summer_heat_001').length, 1);
  assert.ok(ids.includes('event_summer_heat_001_copy'));
  assert.equal(await evalJS(`document.getElementById('eventId').value`), 'event_summer_heat_001');
  pass('再次导入选择「覆盖同 ID」：数量不增、事件被替换、其余事件保留');

  // 再次导入 → 跳过（全部冲突 → 应用禁用）
  await click('#btnImport', 240);
  await setTextarea('#importText', JSON.stringify(importPack));
  await click('#btnImportValidate', 260);
  await evalJS(`(() => { document.querySelector('input[name="importConflictPolicy"][value="skip"]').click(); return true; })()`);
  await sleep(240);
  assert.equal(await evalJS(`document.getElementById('btnImportApply').disabled`), true);
  assert.match(await text('#btnImportApply'), /导入其余（0）/);
  assert.ok((await text('#importConfirm')).includes('全部导入事件都与现有 ID 冲突'));
  await click('#importCancel', 180);
  assert.equal(await count('.event-card'), 6);
  pass('「跳过冲突」在全部冲突时禁用应用并给出明确说明，取消不改变列表');

  // 单事件导入（无冲突）—— 走「选择 .json 文件」路径
  const singleEvent = JSON.parse(JSON.stringify(importPack.events[1]));
  singleEvent.eventId = 'event_single_import_001';
  singleEvent.name = '单条导入事件';
  await click('#btnImport', 240);
  await evalJS(`(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([${JSON.stringify(JSON.stringify(singleEvent))}], 'single-event.json', { type: 'application/json' }));
    const inp = document.getElementById('importFile');
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await waitFor(`/校验通过 · 单事件对象 · 1 个事件/.test(document.getElementById('importReport').innerText)`, 3500, '文件选择导入校验');
  assert.match(await text('#importFileName'), /single-event\.json/);
  assert.match(await evalJS(`document.getElementById('importText').value`), /event_single_import_001/);
  assert.equal(await count('.import-event-row.is-conflict'), 0);
  await click('#btnImportApply', 400);
  assert.equal(await count('.event-card'), 7);
  assert.equal(await evalJS(`document.getElementById('eventId').value`), 'event_single_import_001');
  assert.equal(await evalJS(`document.getElementById('editorTitle').textContent`), '单条导入事件');
  pass('单事件对象导入（文件选择 + FileReader）：自动读入文本、校验通过、无冲突、加入列表并打开编辑');

  // 删除当前（单条导入事件）
  await click('#btnDelete', 220);
  assert.match(await text('#modalTitle'), /删除事件/);
  await click('.modal-actions .btn-brick', 360);
  assert.equal(await count('.event-card'), 6);
  pass('删除确认后移除当前事件（6 条）');

  /* ================================================================== *
   * 8. 重置示例 → 恢复草稿 → 刷新
   * ================================================================== */
  console.log('\n[8] 重置示例 / 恢复草稿');
  await click('#btnResetSamples', 240);
  assert.match(await text('#modalTitle'), /重置为示例事件/);
  assert.match(await text('#modalBody'), /草稿不会被删除/);
  await click('.modal-actions .btn-brick', 420);
  assert.equal(await count('.event-card'), 3);
  assert.deepEqual(await evalJS(`[...document.querySelectorAll('.event-card .ev-name')].map(e => e.textContent)`), ['持续高温', '连续阴雨', '学校运动会']);
  assert.equal(await evalJS(`document.getElementById('packVersion').value`), '1.0.0');
  assert.equal(await evalJS(`document.getElementById('saveChipText').textContent`), '示例内容');
  assert.equal(await evalJS(`document.getElementById('btnRestoreDraft').disabled`), false, '重置示例不应删除已保存草稿');
  assert.equal(await evalJS(`document.getElementById('validationPill').textContent`), '校验通过');
  pass('重置示例：需确认、恢复 3 个示例与 packVersion 1.0.0、保留已保存草稿');

  await click('#btnRestoreDraft', 380);
  assert.equal(await count('.event-card'), 4);
  assert.equal(await evalJS(`document.getElementById('editorTitle').textContent`), '夜市书摊');
  assert.equal(await evalJS(`document.getElementById('saveChipText').textContent`), '草稿已保存');
  assert.equal(await evalJS(`document.getElementById('eventId').value`), 'event_night_stall_001');
  pass('「恢复草稿」找回 4 个事件的已保存版本并选中原事件');

  await send('Page.reload');
  await waitFor(`document.readyState === 'complete' && document.querySelectorAll('.event-card').length === 4`, 5000, '再次刷新恢复草稿');
  await sleep(420);
  assert.equal(await evalJS(`document.getElementById('editorTitle').textContent`), '夜市书摊');
  assert.match(await text('#toastStack'), /已自动恢复上次保存的草稿/);
  await send('Page.bringToFront');
  pass('再次刷新仍自动恢复草稿');

  /* ================================================================== *
   * 9. 移动端视口：无横向溢出 + 截图
   * ================================================================== */
  console.log('\n[9] 响应式 · 390×844');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evalJS('window.scrollTo(0, 0)');
  await sleep(400);
  const mob = JSON.parse(await evalJS(`JSON.stringify({ scrollW: document.documentElement.scrollWidth, innerW: innerWidth, bodyW: document.body.scrollWidth })`));
  assert.ok(mob.scrollW <= mob.innerW + 1, '移动端不应横向溢出：' + JSON.stringify(mob));
  assert.ok(await count('.topbar-actions .btn') >= 4);
  await capture('03-studio-mobile.png');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(220);
  pass('390×844 无横向溢出、顶部操作可用；截图 03-studio-mobile.png');

  /* ================================================================== *
   * 10. 网络 / 控制台 / 静态资源审计
   * ================================================================== */
  console.log('\n[10] 无外网请求 / 无控制台错误审计');
  const external = networkRequests.filter((u) => !(u.startsWith(base + '/') || u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('about:')));
  assert.deepEqual(external, [], '不应请求任何外部网络：' + external.join(', '));
  assert.ok(networkRequests.some((u) => u.endsWith('/index.html')));
  assert.ok(networkRequests.some((u) => u.endsWith('/schema.js')));
  assert.ok(networkRequests.some((u) => u.endsWith('/app.js')));
  assert.ok(networkRequests.some((u) => u.endsWith('/styles.css')));
  assert.deepEqual(consoleErrors, [], '页面不应产生控制台错误：' + consoleErrors.join(' | '));
  pass('网络请求全部为同源静态资源（index/styles/schema/app）或 data/blob URI，无外部请求；控制台 0 错误');

  console.log('\n========================================');
  console.log('ALL PASS · ' + passed.length + ' 项检查 · 截图 ' + shotCount + ' 张（tests/screenshots/）');
  console.log('下载验证文件：' + dl1.name + ' / ' + dl2.name);
  console.log('========================================');
}

let exitCode = 0;
try {
  await main();
} catch (err) {
  exitCode = 1;
  console.error('\n✖ E2E FAILED:', err && err.stack ? err.stack : err);
  console.error('已通过检查：', passed.length, passed.join(' / '));
  console.error('控制台错误：', consoleErrors.slice(0, 10));
} finally {
  try { if (ws) ws.close(); } catch (e) {}
  try { if (chrome) chrome.kill('SIGTERM'); } catch (e) {}
  try { if (server) server.close(); } catch (e) {}
  await sleep(250);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (e) {}
  process.exit(exitCode);
}

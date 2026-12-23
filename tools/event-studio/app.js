/*
 * 小城有间店 · 事件生成器 Event Studio —— 界面与交互
 *
 * 纯静态前端：只读写自己的 localStorage key（town_shop.event_studio.draft.v1），
 * 不读写游戏存档、不联网、不 eval。用户文本一律用 textContent / value 输出。
 */
(function () {
  'use strict';

  var S = window.EventStudioSchema;
  if (!S) {
    document.body.textContent = '事件生成器初始化失败：schema.js 未加载。';
    return;
  }

  var DRAFT_STORAGE_KEY = 'town_shop.event_studio.draft.v1';
  var DRAFT_KIND = 'town_shop_event_studio_draft';
  var DRAFT_VERSION = 1;
  var MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;

  var CATEGORY_UI = {
    market: { desc: '赶集、摊贩与街边生意', icon: 'market' },
    festival: { desc: '节日与节庆活动', icon: 'festival' },
    weather: { desc: '天气变化带来的影响', icon: 'weather' },
    town: { desc: '小镇公共生活与集体活动', icon: 'town' },
    npc: { desc: '街坊邻里的人物故事', icon: 'npc' },
    shop: { desc: '小店经营相关的小插曲', icon: 'shop' },
    random: { desc: '随机触发的生活小事件', icon: 'random' }
  };

  var CONDITION_HINTS = {
    min_completed_orders: '累计完成订单数 ≥ 该值才满足（单位：单）',
    min_shop_level: '小店等级 ≥ 该值才满足（至少 1 级）',
    min_wallet_cents: '钱包余额 ≥ 该值才满足（单位：分，100 分 = 1 元）',
    max_wallet_cents: '钱包余额 ≤ 该值才满足（单位：分，100 分 = 1 元）'
  };

  var ICON_OPTIONS = ['icon_event_heat', 'icon_event_rain', 'icon_event_sports'];
  var CUSTOM_ICON_VALUE = '__custom__';

  var PIXEL_PALETTE = {
    '.': null,
    k: '#263632', K: '#142421', w: '#fff8e8', s: '#f1dfbd', S: '#d9c39c',
    r: '#c4563a', R: '#8f3a26', y: '#e6b24f', Y: '#b3822e', g: '#779766', G: '#4c6f4b',
    b: '#6f9aa5', B: '#44707b', t: '#2c5558', T: '#183638', m: '#8a623e', M: '#5d4028',
    p: '#9b6d86', P: '#70465c', o: '#e28e4c', d: '#d8b77f'
  };

  /* 16×16 像素小图（每行必须 16 格）。仅作为常量 SVG 注入，不含用户数据。 */
  var PIXEL_ART = {
    shop: [
      '................',
      '....rrrrrrrr....',
      '...rrrrrrrrrr...',
      '..rwrwrwrwrwrr..',
      '..rwrwrwrwrwrr..',
      '..RRRRRRRRRRRR..',
      '..rrrrrrrrrrrr..',
      '..rwwwwwwwwwwr..',
      '..rwyyyyyyyywr..',
      '..rwwwwwwwwwwr..',
      '..rrrrrrrrrrrr..',
      '..rwwwwmmwwwwr..',
      '..rwwwwmmwwwwr..',
      '..rwwwwmmwwwwr..',
      '..rwwwwmmwwwwr..',
      '..rrrrrrrrrrrr..'
    ],
    market: [
      '................',
      '................',
      '...RRRRRRRRRR...',
      '..RrRrRrRrRrRr..',
      '..RrRrRrRrRrRr..',
      '..RRRRRRRRRRRR..',
      '...w........w...',
      '...w.mmmmmm.w...',
      '...w.mggggm.w...',
      '...w.mggggm.w...',
      '...w.mmmmmm.w...',
      '...wwwwwwwwww...',
      '..mmmmmmmmmmmm..',
      '..mMmmmmmmmmMm..',
      '................',
      '................'
    ],
    festival: [
      '................',
      '.......kk.......',
      '......kyyk......',
      '......kyyk......',
      '.....kkkkkk.....',
      '....rrrrrrrr....',
      '...rrryyyyrrr...',
      '...rryyyyyyrr...',
      '...rryyyyyyrr...',
      '...rrryyyyrrr...',
      '....rrrrrrrr....',
      '.....kkkkkk.....',
      '......kyyk......',
      '......kyyk......',
      '......k..k......',
      '......k..k......'
    ],
    weather: [
      '................',
      '.......yy.......',
      '..y....yy....y..',
      '...y..yyyy..y...',
      '....yyyyyyyy....',
      '...yyyyyyyyyy...',
      '..yyyyYYYYyyyy..',
      '..yyyYYYYYYyyy..',
      '..yyyYYYYYYyyy..',
      '..yyyyYYYYyyyy..',
      '...yyyyyyyyyy...',
      '....yyyyyyyy....',
      '...y..yyyy..y...',
      '..y....yy....y..',
      '.......yy.......',
      '................'
    ],
    town: [
      '................',
      '................',
      '....rrrr........',
      '...rrrrrr.......',
      '...rwwwwr.......',
      '...rwkkwr.......',
      '...rwwwwr.......',
      '...rrrrrr.......',
      '..rrrrrrrrrrrr..',
      '.rrrrrrrrrrrrrr.',
      '.rwwwwrrwwwwwwr.',
      '.rwkkwrrwkkkkwr.',
      '.rwwwwrrwwwwwwr.',
      '.rrrrrrrrrrrrrr.',
      '.mmmmmmmmmmmmmm.',
      '................'
    ],
    npc: [
      '................',
      '......kkkk......',
      '.....kwwwwk.....',
      '.....kwkkwk.....',
      '.....kwwwwk.....',
      '......kkkk......',
      '....rrrrrrrr....',
      '...rrryyyyrrr...',
      '...rrryyyyrrr...',
      '...rrrrrrrrrr...',
      '...rrrrrrrrrr...',
      '....rrrrrrrr....',
      '....mmmmmmmm....',
      '....mmm..mmm....',
      '....mmm..mmm....',
      '....kkk..kkk....'
    ],
    random: [
      '................',
      '...kkkkkkkkkk...',
      '..kwwwwwwwwwwk..',
      '..kwwwwwwwwwwk..',
      '..kwkkwwwwkkwk..',
      '..kwkkwwwwkkwk..',
      '..kwwwwwwwwwwk..',
      '..kwwwwkkwwwwk..',
      '..kwwwwkkwwwwk..',
      '..kwwwwwwwwwwk..',
      '..kwkkwwwwkkwk..',
      '..kwkkwwwwkkwk..',
      '..kwwwwwwwwwwk..',
      '...kkkkkkkkkk...',
      '................',
      '................'
    ],
    search: [
      '................',
      '.....kkkkk......',
      '....kwwwwwk.....',
      '...kwwwwwwwk....',
      '...kwwwwwwwk....',
      '...kwwwwwwwk....',
      '...kwwwwwwwk....',
      '....kwwwwwk.....',
      '.....kkkkkkk....',
      '..........kkk...',
      '...........kkk..',
      '............kk..',
      '................',
      '................',
      '................',
      '................'
    ],
    all: [
      '................',
      '..rrrrrr..gggggg',
      '..rrrrrr..gggggg',
      '..rrrrrr..gggggg',
      '..rrrrrr..gggggg',
      '..rrrrrr..gggggg',
      '..rrrrrr..gggggg',
      '................',
      '..yyyyyy..bbbbbb',
      '..yyyyyy..bbbbbb',
      '..yyyyyy..bbbbbb',
      '..yyyyyy..bbbbbb',
      '..yyyyyy..bbbbbb',
      '..yyyyyy..bbbbbb',
      '................',
      '................'
    ]
  };

  /* ------------------------------------------------------------------ *
   * 基础工具
   * ------------------------------------------------------------------ */

  function $(id) { return document.getElementById(id); }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function prefersReducedMotion() {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }
  function scrollBehavior() { return prefersReducedMotion() ? 'auto' : 'smooth'; }

  function appendChildren(node, children) {
    for (var i = 0; i < children.length; i++) {
      var c = children[i];
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) { appendChildren(node, c); continue; }
      if (c instanceof Node) node.appendChild(c);
      else node.appendChild(document.createTextNode(String(c)));
    }
  }

  /**
   * 小型 DOM 构造器：字符串子节点一律走 textContent，不会解析成 HTML。
   * `html` 仅用于本文件内的常量 SVG 字符串。
   */
  function el(tag, props) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        var v = props[key];
        if (v === null || v === undefined || v === false) return;
        if (key === 'class') node.className = v;
        else if (key === 'text') node.textContent = v;
        else if (key === 'html') node.innerHTML = v;
        else if (key === 'dataset') {
          Object.keys(v).forEach(function (dk) {
            if (v[dk] !== null && v[dk] !== undefined) node.dataset[dk] = String(v[dk]);
          });
        } else if (key === 'attrs') {
          Object.keys(v).forEach(function (ak) {
            if (v[ak] !== null && v[ak] !== undefined && v[ak] !== false) node.setAttribute(ak, String(v[ak]));
          });
        } else if (key === 'on') {
          Object.keys(v).forEach(function (ev) { node.addEventListener(ev, v[ev]); });
        } else if (key === 'value' || key === 'checked' || key === 'disabled' || key === 'readOnly' || key === 'selected' || key === 'hidden') {
          node[key] = v;
        } else {
          node.setAttribute(key, v === true ? '' : String(v));
        }
      });
    }
    for (var i = 2; i < arguments.length; i++) appendChildren(node, [arguments[i]]);
    return node;
  }

  function iconSvg(name) {
    var rows = PIXEL_ART[name];
    if (!rows) return '';
    var out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true" focusable="false">';
    for (var y = 0; y < rows.length; y++) {
      var row = rows[y];
      var x = 0;
      while (x < row.length) {
        var ch = row[x];
        var color = PIXEL_PALETTE[ch];
        if (!color) { x++; continue; }
        var run = 1;
        while (x + run < row.length && row[x + run] === ch) run++;
        out += '<rect x="' + x + '" y="' + y + '" width="' + run + '" height="1" fill="' + color + '"/>';
        x += run;
      }
    }
    return out + '</svg>';
  }

  var iconCache = {};
  function pixelIcon(name) {
    if (!iconCache[name]) iconCache[name] = iconSvg(name);
    return iconCache[name];
  }

  /* ------------------------------------------------------------------ *
   * 应用状态
   * ------------------------------------------------------------------ */

  var state = {
    packVersion: S.SAMPLE_PACK_VERSION,
    events: [],
    selectedIndex: 0,
    filterCategory: 'all',
    searchQuery: '',
    savedDraft: null,
    baseline: { kind: 'samples', snapshot: '' },
    validation: { perEvent: [], packVersionOk: true, packIssueCount: 0, allValid: false },
    sim: { ran: false, stale: false, result: null, eventIndex: null },
    modal: { open: false, lastFocus: null }
  };

  function getDraft() { return state.events[state.selectedIndex] || null; }
  function currentResult() { return state.validation.perEvent[state.selectedIndex] || null; }
  function currentValidEvent() {
    var r = currentResult();
    return r && r.ok ? r.event : null;
  }

  function snapshot() {
    return JSON.stringify({ packVersion: state.packVersion, events: state.events });
  }
  function isDirty() { return snapshot() !== state.baseline.snapshot; }
  function sampleSnapshot() {
    return JSON.stringify({ packVersion: S.SAMPLE_PACK_VERSION, events: S.getSamples().map(S.eventToDraft) });
  }

  /* ------------------------------------------------------------------ *
   * Toast
   * ------------------------------------------------------------------ */

  function toast(message, type) {
    var stack = $('toastStack');
    if (!stack) return;
    var tone = type === 'error' ? 'error' : type === 'success' ? 'success' : type === 'warn' ? 'warn' : 'info';
    var mark = tone === 'error' ? '!' : tone === 'success' ? '✓' : tone === 'warn' ? '△' : '·';
    var node = el('div', { class: 'toast is-' + tone, attrs: { role: 'status' } },
      el('span', { class: 'toast-icon', text: mark }),
      el('span', { class: 'toast-text', text: String(message) })
    );
    stack.appendChild(node);
    while (stack.children.length > 4) stack.removeChild(stack.firstChild);
    window.setTimeout(function () {
      node.classList.add('is-leaving');
      window.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 240);
    }, tone === 'error' ? 5200 : 3200);
  }

  /* ------------------------------------------------------------------ *
   * 弹窗基础
   * ------------------------------------------------------------------ */

  function getFocusable(root) {
    var sel = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(root.querySelectorAll(sel)).filter(function (node) {
      return node.offsetParent !== null || node === document.activeElement;
    });
  }

  function openModal(options) {
    var layer = $('modalLayer');
    var panel = $('modalPanel');
    state.modal.lastFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    state.modal.open = true;
    $('modalEyebrow').textContent = options.eyebrow || 'JSON';
    $('modalTitle').textContent = options.title || '';
    panel.classList.toggle('is-wide', !!options.wide);
    panel.classList.toggle('is-confirm', !!options.confirm);
    var body = $('modalBody');
    clear(body);
    body.appendChild(options.body);
    layer.hidden = false;
    document.body.classList.add('modal-open');
    var target = null;
    if (options.initialFocus) target = panel.querySelector(options.initialFocus);
    if (!target) target = getFocusable(panel)[0] || panel;
    try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) {} }
  }

  function closeModal() {
    if (!state.modal.open) return;
    $('modalLayer').hidden = true;
    document.body.classList.remove('modal-open');
    var last = state.modal.lastFocus;
    state.modal.open = false;
    state.modal.lastFocus = null;
    clear($('modalBody'));
    if (last && document.contains(last) && typeof last.focus === 'function') {
      try { last.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function modalKeydown(event) {
    if (!state.modal.open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key === 'Tab') {
      var panel = $('modalPanel');
      var focusable = getFocusable(panel);
      if (!focusable.length) { event.preventDefault(); panel.focus(); return; }
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      var active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !panel.contains(active)) { event.preventDefault(); last.focus(); }
      } else if (active === last || !panel.contains(active)) {
        event.preventDefault(); first.focus();
      }
    }
  }

  function openConfirm(options) {
    var children = [el('p', { class: 'eyebrow confirm-eyebrow', text: options.eyebrow || 'CONFIRM · 请确认' })];
    (options.paragraphs || []).forEach(function (p) {
      children.push(typeof p === 'string' ? el('p', {}, p) : p);
    });
    if (options.warning) children.push(el('div', { class: 'confirm-warn' }, options.warning));
    var cancelBtn = el('button', { type: 'button', class: 'btn btn-paper' }, options.cancelText || '取消');
    var okBtn = el('button', { type: 'button', class: 'btn btn-brick' }, options.confirmText || '确认');
    cancelBtn.addEventListener('click', closeModal);
    okBtn.addEventListener('click', function () {
      closeModal();
      options.onConfirm();
    });
    children.push(el('div', { class: 'modal-actions' }, cancelBtn, el('span', { class: 'spacer' }), okBtn));
    openModal({ title: options.title || '请确认', eyebrow: options.eyebrow || 'CONFIRM · 请确认', confirm: true, body: el('div', { class: 'confirm-body' }, children) });
    try { cancelBtn.focus({ preventScroll: true }); } catch (e) {}
  }

  /* ------------------------------------------------------------------ *
   * 草稿持久化（仅自己的 key）
   * ------------------------------------------------------------------ */

  function bytesLabel(text) {
    var n = new Blob([text]).size;
    if (n < 1024) return n + ' B';
    return (n / 1024).toFixed(1) + ' KB';
  }

  function readStoredDraft() {
    var raw = null;
    try {
      raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    } catch (e) {
      return { present: false, valid: false, error: '浏览器不允许读取本地存储' };
    }
    if (raw === null) return { present: false, valid: false };
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return { present: true, valid: false, error: '本地草稿不是合法 JSON' };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        data.kind !== DRAFT_KIND || data.version !== DRAFT_VERSION ||
        !Array.isArray(data.events) || !data.events.every(S.isDraftShape) ||
        typeof data.savedAt !== 'string' ||
        (data.packVersion !== undefined && typeof data.packVersion !== 'string') ||
        (data.selectedIndex !== undefined && !Number.isInteger(data.selectedIndex))) {
      return { present: true, valid: false, error: '本地草稿结构不完整或版本不匹配' };
    }
    var payload = {
      kind: DRAFT_KIND,
      version: DRAFT_VERSION,
      savedAt: data.savedAt,
      packVersion: data.packVersion === undefined ? S.SAMPLE_PACK_VERSION : data.packVersion,
      selectedIndex: data.selectedIndex === undefined ? 0 : data.selectedIndex,
      events: data.events
    };
    return { present: true, valid: true, data: payload };
  }

  function formatSavedAt(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return String(iso || '未知时间');
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function updateDraftMeta() {
    var meta = $('draftMeta');
    var btn = $('btnRestoreDraft');
    if (state.savedDraft) {
      meta.textContent = '草稿：' + formatSavedAt(state.savedDraft.savedAt) + ' 已保存 · 仅本机浏览器';
      btn.disabled = false;
      btn.title = '读取本机保存的草稿（' + formatSavedAt(state.savedDraft.savedAt) + '）';
    } else {
      meta.textContent = '尚未保存草稿';
      btn.disabled = true;
      btn.title = '还没有保存过草稿';
    }
  }

  function updateSaveChip() {
    var chip = $('saveChip');
    var text = $('saveChipText');
    var dirty = isDirty();
    if (dirty) {
      chip.dataset.state = 'dirty';
      text.textContent = '有未保存修改';
    } else if (state.baseline.kind === 'samples') {
      chip.dataset.state = 'samples';
      text.textContent = '示例内容';
    } else {
      chip.dataset.state = 'saved';
      text.textContent = '草稿已保存';
    }
    chip.title = dirty ? '修改尚未写入草稿；点击「保存草稿」或 Ctrl/⌘ + S' : (state.baseline.kind === 'samples' ? '内置示例尚未保存为草稿' : '草稿已保存在本机浏览器');
  }

  function applyDraftPayload(payload) {
    state.events = clone(payload.events);
    state.packVersion = typeof payload.packVersion === 'string' ? payload.packVersion : S.SAMPLE_PACK_VERSION;
    var len = state.events.length;
    state.selectedIndex = len === 0 ? 0 : Math.max(0, Math.min(len - 1, Number(payload.selectedIndex) || 0));
    state.filterCategory = 'all';
    state.searchQuery = '';
    $('searchInput').value = '';
    $('packVersion').value = state.packVersion;
    state.savedDraft = payload;
    state.baseline = { kind: 'draft', snapshot: snapshot() };
    fillForm();
    updateDraftMeta();
    refreshDerived();
    resetSimForEvent();
  }

  function saveDraft() {
    var payload = {
      kind: DRAFT_KIND,
      version: DRAFT_VERSION,
      savedAt: new Date().toISOString(),
      packVersion: state.packVersion,
      selectedIndex: state.selectedIndex,
      events: state.events
    };
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      toast('保存草稿失败：浏览器不允许本地存储（' + ((e && e.name) || '未知原因') + '）。可以用「导出 JSON」备份。', 'error');
      return false;
    }
    state.savedDraft = payload;
    state.baseline = { kind: 'saved', snapshot: snapshot() };
    updateDraftMeta();
    updateSaveChip();
    revalidate();
    var bad = state.validation.perEvent.filter(function (r) { return !r.ok; }).length + (state.validation.packVersionOk ? 0 : 1);
    if (bad > 0) toast('草稿已保存（有 ' + bad + ' 项校验待修正；导出前需全部通过）', 'warn');
    else toast('草稿已保存到本机浏览器', 'success');
    return true;
  }

  function restoreDraft() {
    var stored = readStoredDraft();
    if (!stored.present || !stored.valid) {
      if (!stored.present) toast('还没有可恢复的草稿，先点「保存草稿」吧', 'warn');
      else toast('本地草稿无法读取：' + stored.error, 'error');
      updateDraftMeta();
      return;
    }
    var doRestore = function () {
      applyDraftPayload(stored.data);
      toast('已恢复 ' + formatSavedAt(stored.data.savedAt) + ' 保存的草稿', 'success');
    };
    if (isDirty()) {
      openConfirm({
        title: '恢复已保存的草稿？',
        eyebrow: 'RESTORE · 恢复草稿',
        paragraphs: [
          '将载入 ' + formatSavedAt(stored.data.savedAt) + ' 保存的草稿（' + stored.data.events.length + ' 个事件）。',
          '当前未保存的修改会丢失。'
        ],
        warning: '草稿仅保存在本机浏览器，不会影响游戏存档。',
        confirmText: '恢复草稿',
        onConfirm: doRestore
      });
    } else {
      doRestore();
    }
  }

  function resetSamples() {
    if (snapshot() === sampleSnapshot()) {
      toast('当前已是内置示例内容', 'info');
      return;
    }
    var n = state.events.length;
    openConfirm({
      title: '重置为示例事件？',
      eyebrow: 'RESET · 重置示例',
      paragraphs: [
        '将用内置的 3 个示例事件替换当前列表（当前 ' + n + ' 个事件）。',
        '当前未保存的修改会丢失；已保存的草稿不会被删除，可稍后「恢复草稿」找回。'
      ],
      warning: '示例触发日已对齐运行时基线：春季第 5 日（学校运动会）、春季第 8 日（连续阴雨）、夏季第 1 日（持续高温）；春季第 1–2 日不触发任何内置事件。',
      confirmText: '载入示例',
      onConfirm: function () {
        state.events = S.getSamples().map(S.eventToDraft);
        state.packVersion = S.SAMPLE_PACK_VERSION;
        state.selectedIndex = 0;
        state.filterCategory = 'all';
        state.searchQuery = '';
        $('searchInput').value = '';
        $('packVersion').value = state.packVersion;
        state.baseline = { kind: 'samples', snapshot: snapshot() };
        fillForm();
        refreshDerived();
        resetSimForEvent();
        updateDraftMeta();
        toast('已重置为 3 个示例事件', 'success');
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * 校验缓存 & 编辑区标题 / 校验提示
   * ------------------------------------------------------------------ */

  function revalidate() {
    var perEvent = state.events.map(function (d) { return S.draftToEvent(d); });
    var groups = new Map();
    state.events.forEach(function (d, i) {
      var id = String(d.eventId === undefined || d.eventId === null ? '' : d.eventId).trim();
      if (!S.EVENT_ID_RE.test(id)) return;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(i);
    });
    groups.forEach(function (indices, id) {
      if (indices.length < 2) return;
      indices.forEach(function (i) {
        var others = indices.filter(function (j) { return j !== i; }).map(function (j) {
          var nm = String(state.events[j].name || '').trim() || '未命名';
          return '《' + nm + '》';
        }).join('、');
        var r = perEvent[i];
        r.errors.push({ path: 'eventId', message: 'eventId "' + id + '" 与 ' + others + ' 重复；内容包内 eventId 必须唯一' });
        r.ok = false;
        r.event = null;
      });
    });
    state.validation.perEvent = perEvent;
    state.validation.packVersionOk = S.isValidPackVersion(state.packVersion);
    state.validation.packIssueCount = (state.validation.packVersionOk ? 0 : 1) + perEvent.filter(function (r) { return !r.ok; }).length;
    state.validation.allValid = state.validation.packVersionOk && perEvent.every(function (r) { return r.ok; });
  }

  function renderEditorMeta() {
    var d = getDraft();
    if (!d) {
      $('btnDuplicate').disabled = true;
      $('btnDelete').disabled = true;
      return;
    }
    $('editorTitle').textContent = String(d.name || '').trim() || '未命名事件';
    var cat = S.getEventCategory(d.category);
    var badge = $('editorCatBadge');
    badge.textContent = cat ? cat.name : '未选择分类';
    badge.className = 'cat-badge' + (cat ? ' cat-' + cat.id : '');
    $('editorIdText').textContent = String(d.eventId || '').trim() || '（未填写 eventId）';
    $('editorCounter').textContent = pad2(state.selectedIndex + 1) + ' / ' + pad2(state.events.length);
    $('btnDuplicate').disabled = false;
    $('btnDelete').disabled = false;
  }

  function inputErrorMatch(errPath, dataPath) {
    if (errPath === dataPath) return true;
    // 数组级错误（effects / trigger.conditions 的数量、类型）只由列表提示与行错误展示，不把整组输入都标红
    if (errPath === 'effects' || errPath === 'trigger.conditions') return false;
    if (dataPath.indexOf(errPath + '.') === 0 || dataPath.indexOf(errPath + '[') === 0) return true;
    if (errPath.indexOf(dataPath + '.') === 0 || errPath.indexOf(dataPath + '[') === 0) return true;
    return false;
  }

  function errorsMatching(errors, key, scope) {
    if (scope === 'self') return errors.filter(function (e) { return e.path === key; });
    return errors.filter(function (e) {
      return e.path === key || e.path.indexOf(key + '.') === 0 || e.path.indexOf(key + '[') === 0;
    });
  }

  function renderValidation() {
    var d = getDraft();
    var res = currentResult();
    var errors = res ? res.errors : [];
    var pill = $('validationPill');
    var banner = $('validationBanner');

    // 1) 顶栏状态胶囊
    if (!d || !res) {
      pill.className = 'status-pill is-muted';
      pill.textContent = '未选择事件';
    } else if (res.ok) {
      pill.className = 'status-pill is-ok';
      pill.textContent = '校验通过';
    } else {
      pill.className = 'status-pill is-error';
      pill.textContent = '需修正 ' + errors.length + ' 项';
    }

    // 2) 表单字段内联错误 + 标红
    var allErrorSlots = document.querySelectorAll('[data-error-for]');
    Array.prototype.forEach.call(allErrorSlots, function (slot) {
      if (slot.id === 'packVersionError') return;
      var key = slot.getAttribute('data-error-for');
      var scope = slot.getAttribute('data-error-scope') || 'prefix';
      var list = errorsMatching(errors, key, scope);
      slot.textContent = list.map(function (e) { return e.message; }).join('；');
    });

    var inputs = $('editorForm').querySelectorAll('[data-path]');
    Array.prototype.forEach.call(inputs, function (input) {
      var dp = input.getAttribute('data-path');
      var bad = errors.some(function (e) { return inputErrorMatch(e.path, dp); });
      input.classList.toggle('is-invalid', bad);
      if (bad) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    });

    // 行级错误
    var rowSlots = $('editorForm').querySelectorAll('[data-error-for-row]');
    Array.prototype.forEach.call(rowSlots, function (slot) {
      var rp = slot.getAttribute('data-error-for-row');
      var list = errors.filter(function (e) { return e.path === rp || e.path.indexOf(rp + '.') === 0 || e.path.indexOf(rp + '[') === 0; });
      slot.textContent = list.map(function (e) { return e.message; }).join('；');
    });

    // packVersion 独立校验
    var pvBad = !S.isValidPackVersion(state.packVersion);
    var pvInput = $('packVersion');
    pvInput.classList.toggle('is-invalid', pvBad);
    if (pvBad) pvInput.setAttribute('aria-invalid', 'true'); else pvInput.removeAttribute('aria-invalid');
    $('packVersionError').textContent = pvBad ? '需匹配 ^\\d+\\.\\d+\\.\\d+$（如 1.0.0）' : '';

    // 3) 校验清单 banner
    clear(banner);
    if (!d || !res) {
      banner.classList.add('is-hidden');
      return;
    }
    banner.classList.remove('is-hidden');
    if (res.ok) {
      banner.className = 'validation-banner is-ok';
      var okCopy = el('div', { class: 'vb-copy' },
        el('b', {}, '校验通过 · 当前事件符合事件契约'),
        el('span', {}, '字段、枚举、取值范围与引用均合法，可保存草稿、隔离试跑或导出 JSON。')
      );
      var otherInvalid = state.validation.perEvent.filter(function (r, i) { return i !== state.selectedIndex && !r.ok; }).length;
      var packNotes = [];
      if (pvBad) packNotes.push('packVersion 格式不正确');
      if (otherInvalid > 0) packNotes.push('另有 ' + otherInvalid + ' 个事件未通过校验');
      if (packNotes.length) {
        okCopy.appendChild(el('span', { class: 'vb-pack-note', text: '整包导出仍会被阻止：' + packNotes.join('；') + '。' }));
      }
      banner.appendChild(el('div', { class: 'vb-ok-row' }, el('span', { class: 'vb-icon', 'aria-hidden': 'true', text: '✓' }), okCopy, el('span', { class: 'vb-count', text: '0 项问题' })));
      return;
    }

    banner.className = 'validation-banner is-error';
    var head = el('div', { class: 'vb-head' },
      el('span', { class: 'vb-icon', 'aria-hidden': 'true', text: '!' }),
      el('div', { class: 'vb-copy' },
        el('b', {}, '需要修正 ' + errors.length + ' 项校验问题'),
        el('span', {}, '修正后才能隔离试跑 / 导出 JSON；草稿仍可保存。点击条目可跳到对应字段。')
      ),
      el('span', { class: 'vb-count', text: errors.length + ' 项' })
    );
    var list = el('ul', { class: 'vb-errors' });
    errors.forEach(function (err) {
      var btn = el('button', { type: 'button', class: 'vb-error', title: '点击跳到该字段' },
        el('code', { class: 'vb-path', text: err.path || '$' }),
        el('span', { class: 'vb-msg', text: err.message })
      );
      btn.addEventListener('click', function () { focusError(err.path); });
      list.appendChild(el('li', {}, btn));
    });
    banner.appendChild(head);
    banner.appendChild(list);
  }

  function focusError(path) {
    var target = null;
    var form = $('editorForm');
    var exact = form.querySelectorAll('[data-path]');
    for (var i = 0; i < exact.length; i++) {
      if (exact[i].getAttribute('data-path') === path && exact[i].offsetParent !== null) { target = exact[i]; break; }
    }
    if (!target) {
      if (path === 'trigger.dayRange') target = $('dayStart');
      else if (path === 'trigger.conditions') target = $('btnAddCondition');
      else if (path === 'effects') target = $('btnAddEffect');
      else if (path === 'visuals') target = $('iconSelect');
      else if (path === 'trigger.type' || path === 'trigger') target = $('triggerTabScheduled');
      else if (path === 'trigger.conditions') target = $('btnAddCondition');
    }
    if (!target) {
      var rowRe = /^(effects|trigger\.conditions)\[(\d+)\]/;
      var m = rowRe.exec(path || '');
      if (m) {
        var row = form.querySelector('[data-row-path="' + m[1] + '[' + m[2] + ']"]');
        if (row) {
          var fieldMatch = /^[^.]*\.([A-Za-z0-9_]+)$/.exec(path.slice(m[0].length));
          if (fieldMatch) {
            if (m[1] === 'effects') target = row.querySelector('[data-eff="' + fieldMatch[1] + '"]');
            else target = row.querySelector('[data-cond="' + fieldMatch[1] + '"]');
          }
          if (!target) target = row.querySelector('select, input, button') || row;
        }
      }
    }
    if (!target) {
      var map = {
        season: 'season', dayRange: 'dayStart', startMinuteOfDay: 'startTime',
        chanceBps: 'chanceBps', checkIntervalMinutes: 'checkIntervalMinutes', conditions: 'btnAddCondition'
      };
      if (path && path.indexOf('trigger.') === 0) {
        var key = path.slice('trigger.'.length);
        target = $(map[key] || 'triggerTabScheduled');
      }
    }
    if (!target) target = $('eventId') || $('name');
    if (!target) return;
    target.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    try { target.focus({ preventScroll: true }); } catch (e) {}
  }

  /* ------------------------------------------------------------------ *
   * 字符计数 / 即时提示 / 标签
   * ------------------------------------------------------------------ */

  function safeIntFromRaw(raw) {
    var s = String(raw === undefined || raw === null ? '' : raw).trim();
    if (s === '') return NaN;
    var n = Number(s);
    return Number.isFinite(n) && Number.isInteger(n) ? n : NaN;
  }

  function updateTagPreview() {
    var wrap = $('tagPreview');
    var text = $('tagsText').value;
    var tokens = text.split(/[,，]/).map(function (s) { return s.trim(); }).filter(function (s) { return s !== ''; });
    clear(wrap);
    var seen = Object.create(null);
    tokens.forEach(function (tag, i) {
      var bad = !S.TAG_RE.test(tag) || !!seen[tag];
      if (S.TAG_RE.test(tag)) seen[tag] = true;
      var limit = i >= 10;
      wrap.appendChild(el('span', { class: 'tag-chip' + (bad || limit ? ' is-bad' : ''), text: tag }));
    });
    $('tagCount').textContent = tokens.length + ' / 10';
    $('tagCount').classList.toggle('is-over', tokens.length > 10);
  }

  function updateLiveHints() {
    var d = getDraft();
    if (!d) return;

    $('nameCount').textContent = S.charLength($('name').value) + ' / 40';
    $('descriptionCount').textContent = S.charLength($('description').value) + ' / 500';

    var dur = safeIntFromRaw($('durationMinutes').value);
    $('durationBreakdown').textContent = (dur >= 1 && dur <= 525600)
      ? S.formatDurationBreakdown(dur)
      : '请输入 1–525600 的整数（分钟）';

    var cool = safeIntFromRaw($('cooldownDays').value);
    if (cool >= 0 && cool <= 365) {
      $('cooldownHint').textContent = cool === 0 ? '0 天 · 结束后可立即重新触发' : cool + ' 天 · 结束后 ' + cool + ' 天内不再触发';
    } else {
      $('cooldownHint').textContent = '0–365 天；结束后冷却期内不重复触发。';
    }

    var tm = S.timeToMinute($('startTime').value);
    $('startTimeHint').textContent = tm === null
      ? '请选择 00:00–23:59 的时刻'
      : '= ' + tm + ' 分钟 · ' + S.minuteToTime(tm) + ' · 24 小时制';

    var chance = safeIntFromRaw($('chanceBps').value);
    $('chanceHint').textContent = (chance >= 1 && chance <= 10000)
      ? '= ' + S.formatChanceBps(chance) + ' · 10000 bps = 100%'
      : '1–10000 的整数；10000 bps = 100%';

    var interval = safeIntFromRaw($('checkIntervalMinutes').value);
    $('intervalHint').textContent = (interval >= 5 && interval <= 1440)
      ? '每 ' + interval + ' 分钟检查一次 · 每日 ' + S.trimNum(1440 / interval, 2) + ' 次'
      : '5–1440 分钟';

    var cat = S.getEventCategory($('category').value);
    $('categoryHint').textContent = cat ? (cat.name + ' · ' + CATEGORY_UI[cat.id].desc) : '选择事件的分类';

    updateTagPreview();
    syncEffectRowDescriptions();
  }

  function setTriggerUI(type) {
    var scheduled = type !== 'random';
    $('scheduledPanel').hidden = !scheduled;
    $('randomPanel').hidden = scheduled;
    [['triggerTabScheduled', scheduled], ['triggerTabRandom', !scheduled]].forEach(function (pair) {
      var btn = $(pair[0]);
      btn.classList.toggle('is-active', pair[1]);
      btn.setAttribute('aria-pressed', pair[1] ? 'true' : 'false');
    });
  }

  /* ------------------------------------------------------------------ *
   * 动态行：条件 / 效果
   * ------------------------------------------------------------------ */

  function conditionHint(type) {
    return (CONDITION_HINTS[type] || '条件数值') + ' · ' + type;
  }

  function buildConditionRow(cond, index) {
    var def = S.getConditionDef(cond.type) || S.CONDITIONS[0];
    var select = el('select', { class: 'select select-sm', dataset: { cond: 'type', path: 'trigger.conditions[' + index + '].type' }, attrs: { 'aria-label': '第 ' + (index + 1) + ' 条条件的类型' } },
      S.CONDITIONS.map(function (c) { return el('option', { value: c.id }, c.name); })
    );
    select.value = def.id;
    var input = el('input', { class: 'input input-sm', type: 'number', step: '1', inputmode: 'numeric', placeholder: '数值', dataset: { cond: 'value', path: 'trigger.conditions[' + index + '].value' }, attrs: { 'aria-label': '第 ' + (index + 1) + ' 条条件的数值', min: String(def.min) } });
    input.value = cond.value === undefined || cond.value === null ? '' : String(cond.value);
    var remove = el('button', { type: 'button', class: 'row-remove', title: '删除该条件', attrs: { 'aria-label': '删除第 ' + (index + 1) + ' 条条件' } }, '×');
    remove.dataset.action = 'remove-condition';
    remove.dataset.index = String(index);
    return el('div', { class: 'cond-row', dataset: { rowPath: 'trigger.conditions[' + index + ']' } },
      el('span', { class: 'row-index', 'aria-hidden': 'true', text: pad2(index + 1) }),
      select,
      input,
      remove,
      el('p', { class: 'row-hint', text: conditionHint(def.id) }),
      el('p', { class: 'row-error', 'data-error-for-row': 'trigger.conditions[' + index + ']' })
    );
  }

  function renderConditions() {
    var d = getDraft();
    var list = $('conditionsList');
    clear(list);
    var conds = d && Array.isArray(d.conditions) ? d.conditions : [];
    conds.forEach(function (c, i) { list.appendChild(buildConditionRow(c, i)); });
    $('conditionsEmpty').hidden = conds.length > 0;
  }

  function renderEffects() {
    var d = getDraft();
    var list = $('effectsList');
    clear(list);
    var effects = d && Array.isArray(d.effects) ? d.effects : [];
    effects.forEach(function (eff, i) { list.appendChild(buildEffectRow(eff, i, effects.length)); });
    $('effectsCount').textContent = effects.length + ' / 8';
    $('btnAddEffect').disabled = effects.length >= 8;
    $('effectsLimitHint').textContent = effects.length >= 8 ? '已达上限 8 条；至少保留 1 条。' : '最多 8 条；至少保留 1 条。';
  }

  function buildEffectRow(eff, index, total) {
    var def = S.getEffectTypeDef(eff.type) || S.EFFECT_TYPES[0];
    var typeSelect = el('select', { class: 'select', dataset: { eff: 'type', path: 'effects[' + index + '].type' }, attrs: { 'aria-label': '第 ' + (index + 1) + ' 条效果的类型' } },
      S.EFFECT_TYPES.map(function (t) { return el('option', { value: t.id }, t.name + ' · ' + t.id); })
    );
    typeSelect.value = def.id;

    var targetList = S.allowedTargetsFor(def.id);
    var targetSelect = el('select', { class: 'select', dataset: { eff: 'targetId', path: 'effects[' + index + '].targetId' }, attrs: { 'aria-label': '第 ' + (index + 1) + ' 条效果的作用对象' } },
      targetList.map(function (t) { return el('option', { value: t.id }, t.name + ' · ' + t.id); })
    );
    targetSelect.value = targetList.some(function (t) { return t.id === eff.targetId; }) ? eff.targetId : targetList[0].id;

    var valueControl;
    if (def.valueKind === 'availability') {
      valueControl = el('select', { class: 'select', dataset: { eff: 'value', path: 'effects[' + index + '].value' }, attrs: { 'aria-label': '第 ' + (index + 1) + ' 条效果的供货状态' } },
        el('option', { value: '1' }, '1 · 正常供货'),
        el('option', { value: '0' }, '0 · 停供')
      );
      valueControl.value = String(eff.value) === '0' ? '0' : '1';
    } else {
      valueControl = el('input', { class: 'input', type: 'number', step: '0.01', inputmode: 'decimal', placeholder: '0.01–5', dataset: { eff: 'value', path: 'effects[' + index + '].value' }, attrs: { 'aria-label': '第 ' + (index + 1) + ' 条效果的倍率数值', min: '0.01', max: '5' } });
      valueControl.value = eff.value === undefined || eff.value === null ? '' : String(eff.value);
    }

    var fields = [el('label', { class: 'eff-field' },
      el('span', {}, '作用对象 ', el('code', { text: 'targetId' })),
      targetSelect
    ), el('label', { class: 'eff-field' },
      el('span', {}, def.valueKind === 'availability' ? '供货状态 ' : '倍率 ', el('code', { text: 'value' })),
      valueControl
    )];

    if (def.hasArchetype) {
      var archSelect = el('select', { class: 'select', dataset: { eff: 'archetypeId', path: 'effects[' + index + '].archetypeId' }, attrs: { 'aria-label': '第 ' + (index + 1) + ' 条效果的适用原型' } },
        el('option', { value: '' }, '全部顾客（整体生成概率）'),
        S.ARCHETYPES.map(function (a) { return el('option', { value: a.id }, a.name + ' · ' + a.id); })
      );
      archSelect.value = S.ARCHETYPE_IDS.indexOf(eff.archetypeId) !== -1 ? eff.archetypeId : '';
      fields.push(el('label', { class: 'eff-field eff-field-arch' },
        el('span', {}, '适用原型 ', el('code', { text: 'archetypeId' }), '（可选）'),
        archSelect
      ));
    }

    var remove = el('button', { type: 'button', class: 'row-remove', title: total <= 1 ? '至少保留 1 条效果' : '删除该效果', attrs: { 'aria-label': '删除第 ' + (index + 1) + ' 条效果' } }, '×');
    remove.dataset.action = 'remove-effect';
    remove.dataset.index = String(index);
    remove.disabled = total <= 1;

    var desc = el('p', { class: 'eff-desc' });
    fillEffectDesc(desc, { type: def.id, targetId: targetSelect.value, value: valueControl.value, archetypeId: def.hasArchetype ? archSelect.value : '' });

    var row = el('div', { class: 'effect-row', dataset: { rowPath: 'effects[' + index + ']' } },
      el('div', { class: 'eff-top' },
        el('span', { class: 'row-index', 'aria-hidden': 'true', text: pad2(index + 1) }),
        el('div', { class: 'eff-type-wrap' }, typeSelect),
        remove
      ),
      el('div', { class: 'effect-fields' + (def.hasArchetype ? ' has-arch' : '') }, fields),
      desc,
      el('p', { class: 'row-error', 'data-error-for-row': 'effects[' + index + ']' })
    );
    return row;
  }

  function fillEffectDesc(node, eff) {
    var def = S.getEffectTypeDef(eff.type);
    if (!def) { node.textContent = ''; return; }
    var target = S.allowedTargetsFor(def.id).filter(function (t) { return t.id === eff.targetId; })[0];
    var targetName = target ? target.name : String(eff.targetId || '未选择对象');
    var extra = '';
    if (def.hasArchetype) {
      var arch = S.getArchetype(eff.archetypeId);
      extra = arch ? ' 当前仅作用于「' + arch.name + '（' + arch.id + '）」的生成权重。' : ' 当前作用于整体顾客生成概率。';
    } else if (def.valueKind === 'availability') {
      extra = String(eff.value) === '0' ? ' 当前值：停供。' : ' 当前值：正常供货。';
    }
    node.textContent = def.name + ' · 作用对象「' + targetName + '（' + eff.targetId + '）」：' + def.description + extra;
    node.title = def.description;
  }

  function syncEffectRowDescriptions() {
    var d = getDraft();
    if (!d || !Array.isArray(d.effects)) return;
    var rows = $('effectsList').querySelectorAll('.effect-row');
    Array.prototype.forEach.call(rows, function (row) {
      var path = row.getAttribute('data-row-path') || '';
      var m = /^effects\[(\d+)\]$/.exec(path);
      if (!m) return;
      var eff = d.effects[Number(m[1])];
      var desc = row.querySelector('.eff-desc');
      if (eff && desc) fillEffectDesc(desc, eff);
    });
  }

  /* ------------------------------------------------------------------ *
   * 表单 <-> 草稿同步
   * ------------------------------------------------------------------ */

  function readConditionsFromDom() {
    var out = [];
    var rows = $('conditionsList').querySelectorAll('.cond-row');
    Array.prototype.forEach.call(rows, function (row) {
      var typeSel = row.querySelector('[data-cond="type"]');
      var valueInput = row.querySelector('[data-cond="value"]');
      if (!typeSel || !valueInput) return;
      out.push({ type: typeSel.value, value: valueInput.value });
    });
    return out;
  }

  function readEffectsFromDom() {
    var out = [];
    var rows = $('effectsList').querySelectorAll('.effect-row');
    Array.prototype.forEach.call(rows, function (row) {
      var typeSel = row.querySelector('[data-eff="type"]');
      var targetSel = row.querySelector('[data-eff="targetId"]');
      var valueCtl = row.querySelector('[data-eff="value"]');
      var archSel = row.querySelector('[data-eff="archetypeId"]');
      if (!typeSel || !targetSel || !valueCtl) return;
      out.push({
        type: typeSel.value,
        targetId: targetSel.value,
        value: valueCtl.value,
        archetypeId: archSel ? archSel.value : ''
      });
    });
    return out;
  }

  function readFormIntoDraft() {
    var d = getDraft();
    if (!d) return;
    d.name = $('name').value;
    d.eventId = $('eventId').value;
    d.category = $('category').value;
    d.description = $('description').value;
    d.priority = $('priority').value;
    d.durationMinutes = $('durationMinutes').value;
    d.cooldownDays = $('cooldownDays').value;
    d.tagsText = $('tagsText').value;
    d.background = $('background').value;
    var iconSel = $('iconSelect').value;
    d.icon = iconSel === CUSTOM_ICON_VALUE ? $('iconCustom').value : iconSel;
    d.season = $('season').value;
    d.dayStart = $('dayStart').value;
    d.dayEnd = $('dayEnd').value;
    d.startTime = $('startTime').value;
    d.chanceBps = $('chanceBps').value;
    d.checkIntervalMinutes = $('checkIntervalMinutes').value;
    d.conditions = readConditionsFromDom();
    d.effects = readEffectsFromDom();
  }

  function syncIconUIFromDraft() {
    var d = getDraft();
    if (!d) return;
    var icon = String(d.icon || '');
    var sel = $('iconSelect');
    if (icon === '') {
      sel.value = '';
      $('iconCustomWrap').hidden = true;
      $('iconCustom').value = '';
    } else if (ICON_OPTIONS.indexOf(icon) !== -1) {
      sel.value = icon;
      $('iconCustomWrap').hidden = true;
      $('iconCustom').value = '';
    } else {
      sel.value = CUSTOM_ICON_VALUE;
      $('iconCustomWrap').hidden = false;
      $('iconCustom').value = icon;
    }
  }

  function fillForm() {
    var d = getDraft();
    if (!d) {
      $('editorEmpty').hidden = false;
      $('editorTop').hidden = true;
      $('editorForm').hidden = true;
      return;
    }
    $('editorEmpty').hidden = true;
    $('editorTop').hidden = false;
    $('editorForm').hidden = false;
    $('name').value = d.name || '';
    $('eventId').value = d.eventId || '';
    $('category').value = d.category || 'market';
    $('description').value = d.description || '';
    $('priority').value = d.priority === undefined ? '' : String(d.priority);
    $('durationMinutes').value = d.durationMinutes === undefined ? '' : String(d.durationMinutes);
    $('cooldownDays').value = d.cooldownDays === undefined ? '' : String(d.cooldownDays);
    $('tagsText').value = d.tagsText || '';
    $('background').value = d.background || '';
    syncIconUIFromDraft();
    $('season').value = S.SEASON_IDS.indexOf(d.season) !== -1 ? d.season : 'spring';
    $('dayStart').value = d.dayStart === undefined ? '' : String(d.dayStart);
    $('dayEnd').value = d.dayEnd === undefined ? '' : String(d.dayEnd);
    $('startTime').value = S.minuteToTime(S.timeToMinute(d.startTime)) || '';
    $('chanceBps').value = d.chanceBps === undefined ? '' : String(d.chanceBps);
    $('checkIntervalMinutes').value = d.checkIntervalMinutes === undefined ? '' : String(d.checkIntervalMinutes);
    setTriggerUI(d.triggerType);
    renderConditions();
    renderEffects();
    updateLiveHints();
    $('nameCount').textContent = S.charLength($('name').value) + ' / 40';
    $('descriptionCount').textContent = S.charLength($('description').value) + ' / 500';
  }

  function onFormEdited() {
    if (!getDraft()) return;
    readFormIntoDraft();
    updateLiveHints();
    refreshDerived({ markStale: true });
  }

  function handleFormInput(event) {
    var target = event.target;
    if (!target || !getDraft()) return;
    if (target.tagName === 'SELECT') return; // 统一由 change 处理
    onFormEdited();
  }

  function handleFormChange(event) {
    var target = event.target;
    if (!target || !getDraft()) return;

    if (target.matches && target.matches('[data-eff="type"]')) {
      var effRow = target.closest('[data-row-path]');
      var em = effRow ? /^effects\[(\d+)\]$/.exec(effRow.getAttribute('data-row-path') || '') : null;
      if (em) { handleEffectTypeChange(Number(em[1])); return; }
    }

    if (target.matches && target.matches('[data-cond="type"]')) {
      readFormIntoDraft();
      var condRow = target.closest('[data-row-path]');
      var cm = condRow ? /^trigger\.conditions\[(\d+)\]$/.exec(condRow.getAttribute('data-row-path') || '') : null;
      if (cm) {
        var d = getDraft();
        var cond = d.conditions[Number(cm[1])];
        var def = cond ? S.getConditionDef(cond.type) : null;
        var hint = condRow.querySelector('.row-hint');
        var valInput = condRow.querySelector('[data-cond="value"]');
        if (def && hint) hint.textContent = conditionHint(def.id);
        if (def && valInput) valInput.setAttribute('min', String(def.min));
      }
      onFormEdited();
      return;
    }

    if (target.id === 'iconSelect') {
      var prevIcon = String(getDraft().icon || '');
      if (target.value === CUSTOM_ICON_VALUE) {
        $('iconCustom').value = prevIcon;
        $('iconCustomWrap').hidden = false;
        try { $('iconCustom').focus(); } catch (e) {}
      } else {
        $('iconCustomWrap').hidden = true;
        $('iconCustom').value = '';
      }
      onFormEdited();
      return;
    }

    onFormEdited();
  }

  function handleEffectTypeChange(index) {
    readFormIntoDraft();
    var d = getDraft();
    if (!d || !Array.isArray(d.effects) || !d.effects[index]) { onFormEdited(); return; }
    var row = d.effects[index];
    var def = S.getEffectTypeDef(row.type);
    var targets = S.allowedTargetsFor(row.type);
    var oldValue = Number(row.value);
    row.targetId = targets.length ? targets[0].id : '';
    if (def && def.valueKind === 'availability') {
      row.value = oldValue === 0 ? '0' : '1';
    } else if (def) {
      row.value = (Number.isFinite(oldValue) && oldValue >= 0.01 && oldValue <= 5) ? String(oldValue) : '1.20';
    }
    if (def && def.hasArchetype) {
      row.archetypeId = S.ARCHETYPE_IDS.indexOf(row.archetypeId) !== -1 ? row.archetypeId : '';
    } else {
      row.archetypeId = '';
    }
    renderEffects();
    refreshDerived({ markStale: true });
    var sel = $('effectsList').querySelector('[data-row-path="effects[' + index + ']"] [data-eff="type"]');
    if (sel) { try { sel.focus({ preventScroll: true }); } catch (e) {} }
  }

  function handleDynamicClick(event) {
    var btn = event.target.closest ? event.target.closest('[data-action]') : null;
    if (!btn || !getDraft()) return;
    var action = btn.getAttribute('data-action');
    var idx = Number(btn.getAttribute('data-index'));
    if (action === 'remove-condition') {
      readFormIntoDraft();
      var d = getDraft();
      d.conditions.splice(idx, 1);
      renderConditions();
      refreshDerived({ markStale: true });
      var condAdd = $('btnAddCondition');
      if (condAdd) { try { condAdd.focus({ preventScroll: true }); } catch (e) {} }
    } else if (action === 'remove-effect') {
      readFormIntoDraft();
      var dd = getDraft();
      if (dd.effects.length <= 1) { toast('至少保留 1 条效果', 'warn'); return; }
      dd.effects.splice(idx, 1);
      renderEffects();
      refreshDerived({ markStale: true });
      var effAdd = $('btnAddEffect');
      if (effAdd) { try { effAdd.focus({ preventScroll: true }); } catch (e) {} }
    } else if (action === 'add-condition') {
      readFormIntoDraft();
      var d2 = getDraft();
      d2.conditions.push({ type: 'min_completed_orders', value: '10' });
      renderConditions();
      refreshDerived({ markStale: true });
      var rows = $('conditionsList').querySelectorAll('.cond-row');
      var lastRow = rows[rows.length - 1];
      if (lastRow) {
        var inp = lastRow.querySelector('[data-cond="value"]');
        if (inp) { inp.focus({ preventScroll: false }); try { inp.select(); } catch (e) {} }
      }
    } else if (action === 'add-effect') {
      readFormIntoDraft();
      var d3 = getDraft();
      if (d3.effects.length >= 8) { toast('最多 8 条效果', 'warn'); return; }
      d3.effects.push({ type: 'category_demand_multiplier', targetId: 'category_drinks', value: '1.20', archetypeId: '' });
      renderEffects();
      refreshDerived({ markStale: true });
      var erows = $('effectsList').querySelectorAll('.effect-row');
      var lastEff = erows[erows.length - 1];
      if (lastEff) {
        var target = lastEff.querySelector('[data-eff="targetId"]');
        if (target) { target.focus({ preventScroll: false }); target.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() }); }
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * 侧栏：筛选、搜索、事件列表
   * ------------------------------------------------------------------ */

  function renderFilters() {
    var wrap = $('catFilters');
    clear(wrap);
    var counts = { all: state.events.length };
    S.EVENT_CATEGORY_IDS.forEach(function (id) { counts[id] = 0; });
    state.events.forEach(function (d) {
      if (counts[d.category] !== undefined) counts[d.category]++;
    });
    var entries = [{ id: 'all', name: '全部', icon: 'all' }].concat(S.EVENT_CATEGORIES.map(function (c) {
      return { id: c.id, name: c.short, icon: CATEGORY_UI[c.id].icon };
    }));
    entries.forEach(function (entry) {
      var active = state.filterCategory === entry.id;
      var btn = el('button', {
        type: 'button',
        class: 'filter-chip cat-' + entry.id + (active ? ' is-active' : ''),
        attrs: { 'aria-pressed': active ? 'true' : 'false', title: entry.id === 'all' ? '显示全部事件' : (S.getEventCategory(entry.id).name + ' · ' + CATEGORY_UI[entry.id].desc) }
      },
        el('span', { class: 'filter-ic', 'aria-hidden': 'true', html: pixelIcon(entry.icon) }),
        el('span', { text: entry.name }),
        el('em', { text: String(counts[entry.id] || 0) })
      );
      btn.dataset.category = entry.id;
      wrap.appendChild(btn);
    });
  }

  function renderSidebar() {
    renderFilters();
    var list = $('eventList');
    var prevScroll = list.scrollTop;
    clear(list);
    var q = state.searchQuery.trim().toLowerCase();
    var visible = [];
    state.events.forEach(function (d, i) {
      var catOk = state.filterCategory === 'all' || d.category === state.filterCategory;
      var name = String(d.name || '').toLowerCase();
      var id = String(d.eventId || '').toLowerCase();
      var searchOk = q === '' || name.indexOf(q) !== -1 || id.indexOf(q) !== -1;
      if (catOk && searchOk) visible.push(i);
    });
    $('eventCount').textContent = String(state.events.length);
    $('listMeta').textContent = (state.filterCategory === 'all' && q === '')
      ? '共 ' + state.events.length + ' 个事件'
      : '显示 ' + visible.length + ' / ' + state.events.length + ' 个事件';
    var metaBits = [];
    if (state.filterCategory !== 'all') {
      var fcat = S.getEventCategory(state.filterCategory);
      metaBits.push(fcat ? fcat.name : state.filterCategory);
    }
    if (q !== '') metaBits.push('搜索 “' + state.searchQuery.trim() + '”');
    $('listFilterMeta').textContent = metaBits.join(' · ');

    if (state.events.length === 0) {
      list.appendChild(el('div', { class: 'list-empty' },
        el('p', {}, '还没有事件。点「新建事件」或「重置示例」开始。')
      ));
      return;
    }
    if (visible.length === 0) {
      var clearBtn = el('button', { type: 'button', class: 'text-btn', text: '清除筛选与搜索' });
      clearBtn.addEventListener('click', function () {
        state.filterCategory = 'all';
        state.searchQuery = '';
        $('searchInput').value = '';
        renderSidebar();
      });
      list.appendChild(el('div', { class: 'list-empty' },
        el('p', {}, '没有匹配的事件。试试别的关键词或分类。'), clearBtn
      ));
      return;
    }

    visible.forEach(function (i) {
      var d = state.events[i];
      var cat = S.getEventCategory(d.category) || S.EVENT_CATEGORIES[0];
      var ui = CATEGORY_UI[cat.id] || { icon: 'random' };
      var res = state.validation.perEvent[i];
      var active = i === state.selectedIndex;
      var btn = el('button', {
        type: 'button',
        class: 'event-card cat-' + cat.id + (active ? ' is-active' : ''),
        attrs: { 'aria-current': active ? 'true' : null, title: (String(d.name || '').trim() || '未命名事件') + ' · ' + (String(d.eventId || '').trim() || '无 ID') }
      });
      btn.dataset.index = String(i);
      var iconSpan = el('span', { class: 'ev-icon', 'aria-hidden': 'true', html: pixelIcon(ui.icon) });
      var meta = el('span', { class: 'ev-meta' },
        el('span', { class: 'mini-badge', text: cat.name }),
        el('span', { class: 'mini-badge is-plain', text: d.triggerType === 'random' ? '随机' : '定时' }),
        el('span', { class: 'mini-badge is-plain', text: ((d.effects || []).length) + ' 条效果' })
      );
      if (res && !res.ok) meta.appendChild(el('span', { class: 'mini-badge is-error', text: '需修正' }));
      var body = el('span', { class: 'ev-body' },
        el('span', { class: 'ev-name', text: String(d.name || '').trim() || '未命名事件' }),
        el('span', { class: 'ev-id', text: String(d.eventId || '').trim() || '（未填写 eventId）' }),
        meta
      );
      btn.appendChild(el('span', { class: 'ev-stripe', 'aria-hidden': 'true' }));
      btn.appendChild(iconSpan);
      btn.appendChild(body);
      if (active) btn.appendChild(el('span', { class: 'ev-current-mark', 'aria-hidden': 'true', text: '编辑中' }));
      list.appendChild(el('div', { role: 'listitem' }, btn));
    });
    list.scrollTop = prevScroll;
  }

  /* ------------------------------------------------------------------ *
   * 预览面板
   * ------------------------------------------------------------------ */

  function rangeText(a, b) {
    return a === b ? ('第 ' + a + ' 日') : ('第 ' + a + '–' + b + ' 日');
  }

  function renderPreview() {
    var body = $('previewBody');
    clear(body);
    var d = getDraft();
    var res = currentResult();

    if (!d || !res) {
      body.appendChild(el('div', { class: 'preview-placeholder is-empty' },
        el('div', { class: 'pp-icon is-empty', 'aria-hidden': 'true', text: '◇' }),
        el('h3', {}, '还没有可预览的事件'),
        el('p', {}, '在左侧选择或新建事件后，这里会实时计算生效窗口、单独效果与叠加提示。')
      ));
      return;
    }
    if (!res.ok) {
      var btn = el('button', { type: 'button', class: 'btn btn-paper btn-small', text: '↑ 查看校验问题' });
      btn.addEventListener('click', function () { focusError(res.errors.length ? res.errors[0].path : 'name'); });
      body.appendChild(el('div', { class: 'preview-placeholder' },
        el('div', { class: 'pp-icon', 'aria-hidden': 'true', text: '!' }),
        el('h3', {}, '先修正校验问题'),
        el('p', {}, '当前事件有 ', el('b', {}, String(res.errors.length)), ' 项校验未通过，修正后会在这里实时计算生效窗口、单独效果与叠加提示。'),
        btn
      ));
      return;
    }

    var ev = res.event;
    var validEvents = state.validation.perEvent.filter(function (r) { return r.ok && r.event; }).map(function (r) { return r.event; });
    var otherInvalid = state.validation.perEvent.filter(function (r, i) { return i !== state.selectedIndex && !r.ok; }).length;
    var cat = S.getEventCategory(ev.category) || S.EVENT_CATEGORIES[0];

    /* ---- 生效窗口 ---- */
    var block = el('div', { class: 'pv-block' });
    block.appendChild(el('h3', { class: 'pv-title' }, el('span', { class: 'pv-title-mark', 'aria-hidden': 'true' }), '生效窗口', el('span', { class: 'pv-title-note', text: ev.trigger.type === 'scheduled' ? '定时 scheduled' : '随机 random' })));
    var win = el('div', { class: 'pv-window' });
    if (ev.trigger.type === 'scheduled') {
      var w = S.getScheduledWindow(ev);
      win.appendChild(el('div', { class: 'pv-row' }, el('span', { class: 'k', text: '开始' }), el('span', { class: 'v pv-start', text: w.startClock.label })));
      win.appendChild(el('div', { class: 'pv-row' }, el('span', { class: 'k', text: '结束' }), el('span', { class: 'v pv-end', text: w.endClock.label })));
      win.appendChild(el('div', { class: 'pv-row' }, el('span', { class: 'k', text: '持续' }), el('span', { class: 'v' }, S.formatDurationShort(ev.durationMinutes), ' ', el('small', { text: '· ' + ev.durationMinutes + ' 分钟' }))));
      block.appendChild(win);
      block.appendChild(el('div', { class: 'pv-chips' },
        el('span', { class: 'info-chip', text: cat.name }),
        el('span', { class: 'info-chip', text: '优先级 ' + ev.priority }),
        el('span', { class: 'info-chip', text: '冷却 ' + ev.cooldownDays + ' 天' }),
        el('span', { class: 'info-chip', text: '最早触发日 ' + w.startClock.dayLabel })
      ));
      var seasonName = S.getSeason(ev.trigger.season).name;
      block.appendChild(el('p', { class: 'pv-note' },
        '定时触发：每年', seasonName, rangeText(ev.trigger.dayRange[0], ev.trigger.dayRange[1]), '窗口；最早 ', el('b', {}, w.startClock.dayLabel + ' ' + w.startClock.timeLabel), ' 触发，最晚 ', w.latestStartClock.dayLabel + ' ' + w.latestStartClock.timeLabel, ' 可触发。按最早触发日计算窗口。'
      ));
    } else {
      win.appendChild(el('div', { class: 'pv-row' }, el('span', { class: 'k', text: '触发方式' }), el('span', { class: 'v pv-start', text: '随机 · 每 ' + ev.trigger.checkIntervalMinutes + ' 分钟检查' })));
      win.appendChild(el('div', { class: 'pv-row' }, el('span', { class: 'k', text: '每次概率' }), el('span', { class: 'v pv-end', text: S.formatChanceBps(ev.trigger.chanceBps) })));
      win.appendChild(el('div', { class: 'pv-row' }, el('span', { class: 'k', text: '单次持续' }), el('span', { class: 'v' }, S.formatDurationShort(ev.durationMinutes), ' ', el('small', { text: '· ' + ev.durationMinutes + ' 分钟' }))));
      win.appendChild(el('div', { class: 'pv-row' }, el('span', { class: 'k', text: '冷却' }), el('span', { class: 'v', text: ev.cooldownDays + ' 天' })));
      block.appendChild(win);
      block.appendChild(el('div', { class: 'pv-chips' },
        el('span', { class: 'info-chip', text: cat.name }),
        el('span', { class: 'info-chip', text: '优先级 ' + ev.priority }),
        el('span', { class: 'info-chip', text: 'chanceBps ' + ev.trigger.chanceBps })
      ));
      block.appendChild(el('p', { class: 'pv-note' }, '随机触发没有固定开始 / 结束时间：每次检查命中后立即生效，持续 ', el('b', {}, S.formatDurationShort(ev.durationMinutes)), ' 后结束；冷却 ', String(ev.cooldownDays), ' 天内不再触发。可到下方隔离试跑用固定种子观察。'));
    }
    if (ev.trigger.conditions.length > 0) {
      block.appendChild(el('p', { class: 'pv-note' }, el('b', {}, '附加条件：'), ev.trigger.conditions.map(function (c) { return S.describeCondition(c); }).join('；'), '（全部满足才触发）'));
    } else {
      block.appendChild(el('p', { class: 'pv-note' }, '附加条件：无。'));
    }
    if (ev.visuals) {
      var vchips = el('div', { class: 'pv-chips' });
      if (ev.visuals.icon) vchips.appendChild(el('span', { class: 'info-chip', text: 'icon · ' + ev.visuals.icon }));
      if (ev.visuals.background) vchips.appendChild(el('span', { class: 'info-chip', text: 'background · ' + ev.visuals.background }));
      block.appendChild(vchips);
    }
    body.appendChild(block);

    /* ---- 当前事件单独效果 ---- */
    var effBlock = el('div', { class: 'pv-block' });
    effBlock.appendChild(el('h3', { class: 'pv-title' }, el('span', { class: 'pv-title-mark', 'aria-hidden': 'true' }), '当前事件效果', el('span', { class: 'pv-title-note', text: '单独生效' })));
    var effList = el('div', { class: 'pv-effects' });
    ev.effects.forEach(function (eff) {
      var desc = S.describeEffect(eff);
      var bps = '';
      if (eff.type === 'category_demand_multiplier' || eff.type === 'item_demand_multiplier' || eff.type === 'category_price_acceptance_multiplier') {
        bps = ' · ' + Math.round(eff.value * 10000) + ' bps';
      } else if (eff.type === 'shop_footfall_multiplier') {
        bps = ' · footfallMultiplier';
      }
      var stop = eff.type === 'supplier_availability' && eff.value === 0;
      effList.appendChild(el('div', { class: 'pv-effect tone-' + desc.tone + (stop ? ' is-stop' : '') },
        el('div', { class: 'pv-eff-main' },
          el('div', { class: 'pv-eff-title', text: desc.title + (eff.type === 'supplier_availability' ? (stop ? ' · 停供' : ' · 正常供货') : '') }),
          el('div', { class: 'pv-eff-sub', text: desc.detail + bps })
        ),
        el('span', { class: 'pv-eff-val', text: desc.valueText })
      ));
    });
    effBlock.appendChild(effList);
    effBlock.appendChild(el('p', { class: 'pv-note' }, '以上是当前事件单独生效时的效果；同刻叠加时的合并倍率见下方「叠加与冲突」。'));
    body.appendChild(effBlock);

    /* ---- 叠加与冲突 ---- */
    var stack = S.computeStackPreview(ev, validEvents);
    var stackBlock = el('div', { class: 'pv-block' });
    stackBlock.appendChild(el('h3', { class: 'pv-title' }, el('span', { class: 'pv-title-mark', 'aria-hidden': 'true' }), '叠加与冲突', el('span', { class: 'pv-title-note', text: stack.mode === 'scheduled' ? '同刻生效试算' : '规则提示' })));
    var stackBox = el('div', { class: 'pv-stack' });

    if (stack.mode === 'scheduled') {
      if (stack.hasOverlap) {
        var names = el('span', { class: 'pv-overlap-names' });
        stack.overlapping.forEach(function (o) { names.appendChild(el('span', { class: 'pv-overlap-chip', text: '《' + o.name + '》' })); });
        var lead = el('p', { class: 'pv-stack-lead' }, '在 ', el('b', {}, stack.referenceClock.label), ' 与 ', names, ' 同时生效：');
        stackBox.appendChild(lead);
        stack.changes.forEach(function (c) {
          stackBox.appendChild(el('div', { class: 'pv-change-row' },
            el('span', { class: 'pv-change-name', text: c.label }),
            el('span', { class: 'pv-change-vals' }, S.changeValueText(c, c.alone), ' → ', el('b', {}, S.changeValueText(c)))
          ));
        });
        stackBox.appendChild(el('p', { class: 'pv-note' }, '叠加按「效果类型 + targetId」相乘：左为单独生效，右为同刻合并。'));
      } else {
        stackBox.appendChild(el('p', { class: 'pv-stack-ok' }, '生效期间没有其它定时事件重叠。'));
        stackBox.appendChild(el('p', { class: 'pv-note' }, '同刻生效的倍率按「效果类型 + targetId」相乘；supplier_availability 任一为 0 则停供。随机事件是否同刻生效取决于触发。'));
      }
      if (stack.supplierStopped) {
        var warn = stack.hasOverlap
          ? '叠加时段内 农贸市场批发商 将停供（任一 supplier_availability 为 0 即停供）。'
          : '本事件生效期间 农贸市场批发商 将停供。';
        stackBlock.appendChild(el('div', { class: 'pv-warning' }, '⚠ ', warn));
      }
      if (stack.hasOverlap) {
        stackBlock.appendChild(el('p', { class: 'pv-note' }, '重叠按最早触发窗口与其它定时事件求交估算（假设条件满足）；随机事件是否叠加取决于运行时触发。'));
      }
      if (stack.othersRandom > 0) {
        stackBlock.appendChild(el('p', { class: 'pv-note' }, '包内另有 ' + stack.othersRandom + ' 个随机事件，是否与当前事件同刻生效取决于触发。'));
      }
    } else {
      stackBox.appendChild(el('p', { class: 'pv-stack-lead' }, '随机事件没有固定窗口，无法预先判定与谁重叠。'));
      stackBox.appendChild(el('p', { class: 'pv-note' }, '同刻生效的规则不变：同效果类型 + 同 targetId 的倍率相乘；supplier_availability 任一为 0 则停供。'));
      if (stack.othersScheduled > 0 || stack.othersRandom > 0) {
        stackBox.appendChild(el('p', { class: 'pv-note' }, '包内另有 ' + stack.othersScheduled + ' 个定时事件、' + stack.othersRandom + ' 个随机事件；是否叠加取决于触发与运行时调度。'));
      }
      if (stack.aloneSupplierStopped) {
        stackBlock.appendChild(el('div', { class: 'pv-warning' }, '⚠ 本事件生效时，农贸市场批发商将停供。'));
      }
    }
    if (otherInvalid > 0) {
      stackBox.appendChild(el('p', { class: 'pv-note' }, '另有 ' + otherInvalid + ' 个事件未通过校验，未参与本次叠加试算。'));
    }
    stackBlock.appendChild(stackBox);
    body.appendChild(stackBlock);

    /* ---- 运行隔离测试 CTA ---- */
    var ctaBlock = el('div', { class: 'pv-block pv-cta-block' });
    var runBtn = el('button', { type: 'button', class: 'btn btn-brick pv-run-btn', text: '▶ 运行隔离测试' });
    runBtn.setAttribute('data-action', 'run-test');
    ctaBlock.appendChild(runBtn);
    ctaBlock.appendChild(el('p', { class: 'pv-cta-note' }, el('b', {}, '独立会话'), ' · 60 分钟步进 · 不读写游戏存档'));
    body.appendChild(ctaBlock);
  }

  /* ------------------------------------------------------------------ *
   * 隔离试跑
   * ------------------------------------------------------------------ */

  function nextSeedValue(seed) {
    var s = String(seed === undefined || seed === null ? '' : seed).trim() || S.DEFAULT_SEED;
    var m = /^(.*?)(\d+)$/.exec(s);
    if (m) {
      var digits = m[2];
      if (digits.length <= 15) return m[1] + String(Number(digits) + 1).padStart(digits.length, '0');
      return s + '1';
    }
    return s + '-2';
  }

  function resetSimForEvent() {
    var d = getDraft();
    state.sim = { ran: false, stale: false, result: null, eventIndex: state.selectedIndex };
    $('simParamError').textContent = '';
    $('simSeed').value = S.DEFAULT_SEED;
    $('simOrders').value = '0';
    $('simLevel').value = '1';
    $('simWallet').value = '0';
    $('simSeason').value = 'spring';
    $('simDay').value = '1';
    $('simTime').value = '08:00';
    if (d) {
      if (d.triggerType === 'random') {
        $('simSeason').value = 'spring';
        $('simDay').value = '1';
        $('simTime').value = '08:00';
      } else {
        $('simSeason').value = S.SEASON_IDS.indexOf(d.season) !== -1 ? d.season : 'spring';
        $('simDay').value = /^\d+$/.test(String(d.dayStart || '').trim()) ? String(d.dayStart).trim() : '1';
        $('simTime').value = S.minuteToTime(S.timeToMinute(d.startTime)) || '08:00';
      }
    }
    syncSimChrome();
    renderSimOutput();
  }

  function syncSimChrome() {
    var d = getDraft();
    var name = d ? (String(d.name || '').trim() || '未命名事件') : '';
    var id = d ? (String(d.eventId || '').trim() || '未填写 ID') : '';
    $('tbEventChip').textContent = d ? ('当前事件：' + name + ' · ' + id) : '未选择事件';
    $('simSeedWrap').hidden = !(d && d.triggerType === 'random');
    $('btnAlignTrigger').hidden = !(d && d.triggerType === 'scheduled');
    var conds = d && Array.isArray(d.conditions) ? d.conditions : [];
    $('simCondWrap').hidden = conds.length === 0;
    if (conds.length > 0) {
      var bits = conds.map(function (c) {
        var def = S.getConditionDef(c.type);
        var val = String(c.value === undefined || c.value === null ? '' : c.value).trim();
        return (def ? def.name : c.type) + ' = ' + (val === '' ? '未填' : val);
      });
      $('simCondHint').textContent = '当前条件：' + bits.join('；') + '。全部满足才会触发；只影响隔离模拟，不改游戏数据。';
    }
  }

  function simPlaceholder(title, text, withArt) {
    var box = el('div', { class: 'tb-placeholder' });
    if (withArt) {
      var art = el('div', { class: 'tb-placeholder-art', 'aria-hidden': 'true' });
      for (var i = 0; i < 7; i++) art.appendChild(el('i'));
      box.appendChild(art);
    }
    box.appendChild(el('p', { class: 'tb-placeholder-title', text: title }));
    box.appendChild(el('p', {}, text));
    return box;
  }

  function renderSimOutput() {
    var out = $('simOutput');
    clear(out);
    var d = getDraft();
    var res = currentResult();
    if (!d || !res) {
      out.appendChild(simPlaceholder('还没有选中的事件', '先在左侧选择或新建一个事件，再来隔离试跑。', true));
      return;
    }
    if (!res.ok) {
      out.appendChild(simPlaceholder('隔离试跑前需要先通过校验', '当前事件有 ' + res.errors.length + ' 项校验问题，修正后才能推演时间线。', true));
      var fix = el('button', { type: 'button', class: 'text-btn', text: '↑ 查看校验问题' });
      fix.addEventListener('click', function () { focusError(res.errors[0] ? res.errors[0].path : 'name'); });
      out.lastChild.appendChild(fix);
      return;
    }
    if (!state.sim.ran || !state.sim.result) {
      var ph = simPlaceholder('等待一次隔离试跑', '点击「▶ 运行隔离测试」，从事件最早触发日 08:00 起按 60 分钟步进，查看逐小时状态、触发 / 结束日志，以及基线 vs 生效后的有效倍率。', true);
      ph.appendChild(el('p', { class: 'tb-placeholder-note' }, '隔离测试会话，不读写游戏正式存档。模拟全程使用固定种子与内存中的事件数据；「换种子」可重掷随机事件。'));
      out.appendChild(ph);
      return;
    }

    var result = state.sim.result;
    var wrap = el('div', { class: 'sim-result' });

    // 过期提示（始终渲染，便于实时切换 hidden）
    var stale = el('div', { class: 'sim-stale', id: 'simStaleBanner' });
    stale.hidden = !state.sim.stale;
    stale.textContent = '事件内容已修改，以下为上一次运行结果 —— 请重新运行「隔离测试」刷新。';
    if (state.sim.stale && (!res || !res.ok)) {
      stale.classList.add('is-invalid');
      stale.textContent = '事件内容已修改，当前校验未通过；以下为上一次运行结果。修正后请重新运行「隔离测试」刷新。';
    }
    wrap.appendChild(stale);

    // 结论
    var triggered = result.summary.outcome === 'triggered';
    var headline = el('div', { class: 'sim-headline' + (triggered ? '' : ' is-miss') },
      el('p', { class: 'sim-headline-kicker', text: '模拟结论 · ' + (triggered ? 'TRIGGERED' : 'NOT TRIGGERED') })
    );
    result.headline.forEach(function (line) { headline.appendChild(el('p', {}, line)); });
    wrap.appendChild(headline);

    // 指标条
    var stats = el('div', { class: 'sim-stats' });
    var statItems = [
      { k: '模拟区间', v: result.params.simStartClock.label + ' → ' + result.horizonClock.label },
      { k: '步进', v: result.stepMinutes + ' 分钟' + (result.adaptiveStep ? '（自适应）' : '') },
      { k: '采样点', v: String(result.summary.sampleCount), note: '生效 ' + result.summary.activePoints + ' 点' },
      { k: '触发次数', v: String(result.summary.triggerCount) },
      { k: result.triggerType === 'random' ? '随机种子' : '触发方式', v: result.triggerType === 'random' ? result.params.seed : '定时 · 不掷骰' }
    ];
    statItems.forEach(function (item) {
      var val = el('div', { class: 'v', text: item.v });
      if (item.note) { val.appendChild(document.createTextNode(' ')); val.appendChild(el('small', { text: '/ ' + item.note })); }
      stats.appendChild(el('div', { class: 'sim-stat' }, el('div', { class: 'k', text: item.k }), val));
    });
    wrap.appendChild(stats);

    // 有效倍率对照
    wrap.appendChild(el('h4', { class: 'sim-section-title' }, el('span', { class: 'sim-title-sq', 'aria-hidden': 'true' }), '有效倍率 · 基线 vs 生效后', el('span', { class: 'sim-count', text: result.changes.length + ' 项变化' })));
    if (result.changes.length === 0) {
      wrap.appendChild(el('div', { class: 'sim-metric-wrap' }, el('div', { class: 'sim-metric-empty', text: result.summary.activePoints > 0 ? '生效期间所有指标保持基线（效果数值均为 1.00）。' : '本次模拟区间内事件未生效，全部指标保持基线。' })));
    } else {
      var table = el('table', { class: 'sim-metric-table' });
      var thead = el('thead', {}, el('tr', {}, el('th', {}, '指标（运行时字段）'), el('th', {}, '基线'), el('th', {}, '生效后')));
      var tbody = el('tbody');
      result.changes.forEach(function (c) {
        tbody.appendChild(el('tr', {},
          el('td', {}, el('div', { class: 'metric-name' }, el('span', { class: 'metric-key', text: c.key }), el('span', { class: 'metric-label', text: c.label }))),
          el('td', { class: 'metric-val', text: S.changeBaselineText(c) }),
          el('td', {}, el('span', { class: 'metric-arrow', text: '→' }), el('span', { class: 'metric-val is-new', text: S.changeValueText(c) }))
        ));
      });
      table.appendChild(thead);
      table.appendChild(tbody);
      wrap.appendChild(el('div', { class: 'sim-metric-wrap' }, table,
        el('div', { class: 'sim-metric-note', text: '未列出的指标保持基线：bps 类 10000（=1.00）；倍率类 1.00；supplierAvailability 1（正常供货）。同类型 + 同 targetId 的倍率相乘，供货任一为 0 则停供。' })
      ));
    }

    // 时间线
    wrap.appendChild(el('h4', { class: 'sim-section-title' }, el('span', { class: 'sim-title-sq', 'aria-hidden': 'true' }), '逐小时时间线', el('span', { class: 'sim-count', text: result.points.length + ' 行 · ' + result.stepMinutes + ' 分钟步进' }), el('span', { class: 'sim-sec-note', text: result.adaptiveStep ? '长区间已自动放大步长' : '0 → 持续 + 24h' })));
    var tlWrap = el('div', { class: 'sim-timeline-wrap' });
    var tl = el('table', { class: 'sim-timeline' });
    tl.appendChild(el('thead', {}, el('tr', {}, el('th', {}, '模拟时刻'), el('th', {}, '状态'), el('th', {}, '生效倍率（基线 → 生效）'), el('th', {}, '触发 / 结束日志'))));
    var tb = el('tbody');
    result.points.forEach(function (p) {
      var logText = p.logs.join('；');
      var isTrigger = p.logs.some(function (l) { return /触发|命中/.test(l); });
      var isEnd = !isTrigger && p.logs.some(function (l) { return /结束/.test(l); });
      var isFail = p.logs.some(function (l) { return /条件未满足/.test(l); });
      var tr = el('tr', { class: (p.active ? 'is-active ' : '') + (isTrigger ? 'is-trigger ' : '') + (isEnd ? 'is-end ' : '') + (isFail ? 'is-fail' : '') });
      tr.dataset.simRow = '1';
      tr.dataset.active = p.active ? '1' : '0';
      tr.dataset.absMinute = String(p.absMinute);
      tr.appendChild(el('td', { class: 'sim-time', text: p.clock.label }));
      tr.appendChild(el('td', {}, el('span', { class: 'st-badge ' + (p.active ? 'is-on' : 'is-off'), text: p.active ? '生效中' : '未生效' })));
      var chips = el('div', { class: 'sim-chips' });
      if (p.active) {
        if (p.changes.length > 0) {
          p.changes.forEach(function (c) {
            chips.appendChild(el('span', { class: 'sim-chip' + (c.unit === 'availability' && c.value === 0 ? ' is-supply-stop' : ''), text: S.changeShortText(c) }));
          });
        } else {
          chips.appendChild(el('span', { class: 'sim-baseline', text: '无变化（×1.00）' }));
        }
      } else {
        chips.appendChild(el('span', { class: 'sim-baseline', text: '基线' }));
      }
      tr.appendChild(el('td', {}, chips));
      var logCell = el('td');
      if (p.logs.length === 0) {
        logCell.appendChild(el('span', { class: 'sim-baseline', text: '—' }));
      } else {
        var logList = el('div', { class: 'sim-log-list' });
        p.logs.forEach(function (line) {
          var cls = 'sim-log';
          if (/触发|命中/.test(line)) cls += ' is-hit';
          else if (/结束/.test(line)) cls += ' is-end';
          else if (/条件未满足/.test(line)) cls += ' is-fail';
          logList.appendChild(el('span', { class: cls, text: line }));
        });
        logCell.appendChild(logList);
      }
      tr.appendChild(logCell);
      tb.appendChild(tr);
    });
    tl.appendChild(tb);
    tlWrap.appendChild(tl);
    wrap.appendChild(tlWrap);

    // 随机检查记录
    if (result.triggerType === 'random') {
      var cs = result.checks.summary;
      var details = el('details', { class: 'sim-checks' });
      details.appendChild(el('summary', {}, '随机检查记录 · 命中 ' + cs.hits + ' 次 / 有效掷骰 ' + cs.rolled + ' 次'));
      var cbody = el('div', { class: 'sim-checks-body' });
      cbody.appendChild(el('p', { class: 'sim-check-summary' },
        '计划检查 ', el('b', {}, String(cs.scheduled)), ' 次 · 有效掷骰 ', el('b', {}, String(cs.rolled)), ' 次 · 命中 ', el('b', {}, String(cs.hits)), ' 次 · 生效中跳过 ', String(cs.skippedActive), ' 次 · 冷却跳过 ', String(cs.skippedCooldown), ' 次。'
      ));
      if (result.checks.entries.length > 0) {
        var clog = el('div', { class: 'sim-check-list' });
        result.checks.entries.forEach(function (e) {
          var line = el('div', { class: 'sim-check-line' });
          line.appendChild(el('span', { text: '#' + e.seq + ' ' + S.clockFromAbsMinute(e.absMinute).label }));
          if (e.outcome === 'hit') {
            line.appendChild(el('span', { class: 'hit', text: 'roll ' + e.roll.toFixed(4) + ' < ' + (result.checks.chanceBps / 10000).toFixed(4) + ' → 命中触发' }));
          } else if (e.outcome === 'cooldown') {
            line.appendChild(el('span', { class: 'cool', text: '冷却 / 生效中，未掷骰' }));
          } else {
            line.appendChild(el('span', { text: 'roll ' + e.roll.toFixed(4) + ' ≥ ' + (result.checks.chanceBps / 10000).toFixed(4) + ' → 未命中' }));
          }
          clog.appendChild(line);
        });
        cbody.appendChild(clog);
      } else {
        cbody.appendChild(el('p', { class: 'sim-check-summary', text: '条件未满足，没有进行掷骰；调整上方「条件上下文」后重新运行。' }));
      }
      cbody.appendChild(el('p', { class: 'sim-checks-note', text: result.checks.truncated ? '检查记录较多：仅展示前 24 条、全部命中与最近 8 条检查。' : '固定种子 + FNV-1a / mulberry32；同一事件、同一参数与种子得到相同掷骰序列。' }));
      details.appendChild(cbody);
      wrap.appendChild(details);
    }

    wrap.appendChild(el('p', { class: 'sim-footnote', text: '模拟假设：四季 × 28 日（每年 112 日）；定时事件按最早触发日触发一次；随机事件在固定种子检查点掷骰；条件使用上方上下文；冷却期内不重复触发。仅用于创作预览，不代表游戏运行时最终结算。' }));
    out.appendChild(wrap);
  }

  function buildSimOptions() {
    var dayRaw = $('simDay').value.trim();
    var day = dayRaw === '' ? NaN : Number(dayRaw);
    var tm = S.timeToMinute($('simTime').value);
    var minuteOfDay = tm === null ? NaN : tm;
    var parseCtx = function (raw) {
      var s = String(raw === undefined || raw === null ? '' : raw).trim();
      return s === '' ? NaN : Number(s);
    };
    var orders = parseCtx($('simOrders').value);
    var level = parseCtx($('simLevel').value);
    var walletYuan = parseCtx($('simWallet').value);
    var walletCents = Number.isFinite(walletYuan) ? Math.round(walletYuan * 100) : NaN;
    return {
      season: $('simSeason').value,
      day: day,
      minuteOfDay: minuteOfDay,
      seed: String($('simSeed').value || '').trim() || S.DEFAULT_SEED,
      context: { completedOrders: orders, shopLevel: level, walletCents: walletCents }
    };
  }

  function markSimStale() {
    if (!state.sim.ran || !state.sim.result) return;
    state.sim.stale = true;
    var banner = $('simStaleBanner');
    if (!banner) return;
    var res = currentResult();
    var invalidNow = !res || !res.ok;
    banner.hidden = false;
    banner.classList.toggle('is-invalid', invalidNow);
    banner.textContent = invalidNow
      ? '事件内容已修改，当前校验未通过；以下为上一次运行结果。修正后请重新运行「隔离测试」刷新。'
      : '事件内容已修改，以下为上一次运行结果 —— 请重新运行「隔离测试」刷新。';
  }

  function runSim(options) {
    options = options || {};
    if (!getDraft()) { toast('还没有选中的事件', 'warn'); return false; }
    readFormIntoDraft();
    revalidate();
    var res = currentResult();
    if (!res || !res.ok) {
      var n = res ? res.errors.length : 0;
      toast('当前事件还有 ' + n + ' 项校验问题，先修正后再运行隔离测试', 'error');
      if (options.scroll) {
        var banner = $('validationBanner');
        banner.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
        if (res && res.errors.length) focusError(res.errors[0].path);
      }
      renderSimOutput();
      return false;
    }
    var simRes = S.simulateEvent(res.event, buildSimOptions());
    if (!simRes.ok) {
      $('simParamError').textContent = '模拟参数有误：' + simRes.errors.map(function (e) { return e.path + ' ' + e.message; }).join('；');
      if (options.scroll) $('testbench').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      return false;
    }
    $('simParamError').textContent = '';
    state.sim = { ran: true, stale: false, result: simRes.result, eventIndex: state.selectedIndex };
    renderSimOutput();
    if (options.scroll) $('testbench').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    return true;
  }

  function handleSimParamChange() {
    if (!getDraft()) return;
    var cur = currentResult();
    if (!cur || !cur.ok) { markSimStale(); return; }
    if (state.sim.ran && state.sim.result) {
      runSim({ scroll: false });
    }
  }

  function handleReseed() {
    var next = nextSeedValue($('simSeed').value);
    $('simSeed').value = next;
    if (state.sim.ran && state.sim.result) runSim({ scroll: false });
    else toast('随机种子已换成 ' + next + '，点击「运行隔离测试」查看结果', 'info');
  }

  function handleAlignTrigger() {
    var d = getDraft();
    if (!d || d.triggerType !== 'scheduled') return;
    readFormIntoDraft();
    d = getDraft();
    $('simSeason').value = S.SEASON_IDS.indexOf(d.season) !== -1 ? d.season : 'spring';
    $('simDay').value = /^\d+$/.test(String(d.dayStart || '').trim()) ? String(d.dayStart).trim() : '1';
    $('simTime').value = S.minuteToTime(S.timeToMinute(d.startTime)) || '08:00';
    if (state.sim.ran && state.sim.result) runSim({ scroll: false });
    toast('模拟起点已对齐最早触发日', 'info');
  }

  function handleFillConditions() {
    var d = getDraft();
    if (!d) return;
    readFormIntoDraft();
    d = getDraft();
    var conds = (d.conditions || []).map(function (c) { return { type: c.type, value: Number(c.value) }; });
    if (conds.some(function (c) { return !Number.isFinite(c.value); })) {
      $('simParamError').textContent = '条件数值里有未填写或非数字的内容，无法自动填入。';
      return;
    }
    var sug = S.suggestContext(conds);
    if (!sug.ok) {
      $('simParamError').textContent = sug.reason;
      toast(sug.reason, 'warn');
      return;
    }
    $('simParamError').textContent = '';
    $('simOrders').value = String(sug.context.completedOrders);
    $('simLevel').value = String(sug.context.shopLevel);
    $('simWallet').value = String(sug.context.walletCents / 100);
    toast('已填入满足全部条件的最小上下文', 'success');
    if (state.sim.ran && state.sim.result) runSim({ scroll: false });
  }

  /* ------------------------------------------------------------------ *
   * 汇总刷新
   * ------------------------------------------------------------------ */

  function refreshDerived(options) {
    options = options || {};
    var has = !!getDraft();
    $('editorEmpty').hidden = has;
    $('editorTop').hidden = !has;
    $('editorForm').hidden = !has;
    $('validationBanner').classList.toggle('is-hidden', !has);
    revalidate();
    renderEditorMeta();
    renderValidation();
    renderSidebar();
    renderPreview();
    updateSaveChip();
    syncSimChrome();
    if (options.markStale) markSimStale();
    if (!has || !state.sim.ran || !state.sim.result) renderSimOutput();
  }

  /* ------------------------------------------------------------------ *
   * 事件操作：选择 / 新建 / 复制 / 删除 / 生成 ID / 切换触发类型
   * ------------------------------------------------------------------ */

  function selectEventByIndex(index) {
    if (!Number.isInteger(index) || index < 0 || index >= state.events.length) return;
    if (index === state.selectedIndex) return;
    readFormIntoDraft();
    state.selectedIndex = index;
    fillForm();
    refreshDerived();
    resetSimForEvent();
    if (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) {
      $('editorTop').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    }
  }

  function newEvent() {
    if (getDraft()) readFormIntoDraft();
    var category = state.filterCategory !== 'all' ? state.filterCategory : 'market';
    var ids = state.events.map(function (d) { return String(d.eventId || '').trim(); });
    var id = S.generateEventId('新事件', category, ids);
    var draft = S.createEmptyDraft({ eventId: id, category: category, name: '新事件' });
    state.events.push(draft);
    state.selectedIndex = state.events.length - 1;
    state.searchQuery = '';
    $('searchInput').value = '';
    if (state.filterCategory !== 'all' && state.filterCategory !== category) state.filterCategory = 'all';
    fillForm();
    refreshDerived();
    resetSimForEvent();
    $('editorTop').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    try { $('name').focus({ preventScroll: true }); $('name').select(); } catch (e) {}
    toast('已新建事件 ' + id + '，改个名字吧', 'info');
  }

  function duplicateCurrent() {
    if (!getDraft()) return;
    readFormIntoDraft();
    var d = getDraft();
    var ids = state.events.map(function (x) { return String(x.eventId || '').trim(); });
    var sourceId = String(d.eventId || '').trim();
    var newId = S.EVENT_ID_RE.test(sourceId)
      ? S.nextCopyId(sourceId, ids)
      : S.generateEventId(String(d.name || '').trim() || '新事件', d.category, ids);
    var copy = clone(d);
    copy.eventId = newId;
    copy.name = S.makeCopyName(String(d.name || '').trim() || '新事件');
    state.events.splice(state.selectedIndex + 1, 0, copy);
    state.selectedIndex = state.selectedIndex + 1;
    fillForm();
    refreshDerived();
    resetSimForEvent();
    $('editorTop').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    toast('已复制为 ' + newId, 'success');
  }

  function deleteCurrent() {
    if (!getDraft()) return;
    readFormIntoDraft();
    var d = getDraft();
    var name = String(d.name || '').trim() || '未命名事件';
    var id = String(d.eventId || '').trim() || '无 ID';
    var idx = state.selectedIndex;
    openConfirm({
      title: '删除事件？',
      eyebrow: 'DELETE · 删除事件',
      paragraphs: [
        '将删除《' + name + '》（' + id + '）。',
        '删除后立即从清单移除，不可撤销；若之前保存过草稿，可用「恢复草稿」找回上次保存的版本。'
      ],
      warning: '只影响本站当前列表与草稿，不会读写游戏存档。',
      confirmText: '删除事件',
      onConfirm: function () {
        state.events.splice(idx, 1);
        state.selectedIndex = state.events.length === 0 ? 0 : Math.min(idx, state.events.length - 1);
        fillForm();
        refreshDerived();
        resetSimForEvent();
        toast('已删除《' + name + '》', 'info');
      }
    });
  }

  function generateIdFromName() {
    if (!getDraft()) return;
    readFormIntoDraft();
    var d = getDraft();
    var ids = state.events.filter(function (_, i) { return i !== state.selectedIndex; }).map(function (x) {
      return String(x.eventId || '').trim();
    });
    var old = String(d.eventId || '').trim();
    var next = S.generateEventId(d.name, d.category, ids);
    d.eventId = next;
    $('eventId').value = next;
    refreshDerived({ markStale: true });
    toast(old === next ? '当前 eventId 已符合生成结果：' + next : '已按名称生成 eventId：' + next, old === next ? 'info' : 'success');
    try { $('eventId').focus({ preventScroll: true }); $('eventId').select(); } catch (e) {}
  }

  function setTriggerType(type) {
    if (!getDraft() || (type !== 'scheduled' && type !== 'random')) return;
    readFormIntoDraft();
    var d = getDraft();
    if (d.triggerType === type) return;
    d.triggerType = type;
    setTriggerUI(type);
    refreshDerived({ markStale: true });
  }

  function addConditionRow() {
    if (!getDraft()) return;
    readFormIntoDraft();
    var d = getDraft();
    d.conditions.push({ type: 'min_completed_orders', value: '10' });
    renderConditions();
    refreshDerived({ markStale: true });
    var rows = $('conditionsList').querySelectorAll('.cond-row');
    var last = rows[rows.length - 1];
    if (last) {
      var input = last.querySelector('[data-cond="value"]');
      if (input) { try { input.focus(); input.select(); } catch (e) {} }
    }
  }

  function addEffectRow() {
    if (!getDraft()) return;
    readFormIntoDraft();
    var d = getDraft();
    if (d.effects.length >= 8) { toast('最多 8 条效果', 'warn'); return; }
    d.effects.push({ type: 'category_demand_multiplier', targetId: 'category_drinks', value: '1.20', archetypeId: '' });
    renderEffects();
    refreshDerived({ markStale: true });
    var rows = $('effectsList').querySelectorAll('.effect-row');
    var last = rows[rows.length - 1];
    if (last) {
      var target = last.querySelector('[data-eff="targetId"]');
      if (target) {
        last.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
        try { target.focus({ preventScroll: true }); } catch (e) {}
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * 版本号
   * ------------------------------------------------------------------ */

  function onPackVersionInput() {
    state.packVersion = $('packVersion').value;
    revalidate();
    renderValidation();
    updateSaveChip();
  }

  function bumpPackVersion() {
    var next = S.bumpPatch(state.packVersion);
    if (!next) {
      toast('packVersion 格式不正确：需为 x.y.z（例如 1.0.0）后才能递增', 'error');
      try { $('packVersion').focus(); $('packVersion').select(); } catch (e) {}
      return;
    }
    state.packVersion = next;
    $('packVersion').value = next;
    revalidate();
    renderValidation();
    updateSaveChip();
    toast('内容包版本已递增为 ' + next, 'success');
  }

  /* ------------------------------------------------------------------ *
   * 错误报告 / 摘要通用件
   * ------------------------------------------------------------------ */

  function buildErrorList(errors) {
    var list = el('ul', { class: 'error-list' });
    errors.forEach(function (e) {
      list.appendChild(el('li', { class: 'error-item' },
        el('code', { class: 'error-path', text: e.path || '$' }),
        el('span', { class: 'error-msg', text: e.message })
      ));
    });
    return list;
  }

  function summarizeEvents(events) {
    var effects = 0;
    var conditions = 0;
    var scheduled = 0;
    var random = 0;
    var cats = {};
    events.forEach(function (ev) {
      effects += ev.effects.length;
      conditions += ev.trigger.conditions.length;
      cats[ev.category] = true;
      if (ev.trigger.type === 'scheduled') scheduled++; else random++;
    });
    return { count: events.length, effects: effects, conditions: conditions, scheduled: scheduled, random: random, categories: Object.keys(cats).length };
  }

  function kindLabel(kind) {
    if (kind === 'event') return '单事件对象';
    if (kind === 'events') return '事件数组';
    if (kind === 'pack') return '内容包';
    return '导入内容';
  }

  /* ------------------------------------------------------------------ *
   * 导入 JSON 弹窗
   * ------------------------------------------------------------------ */

  function openImportModal() {
    var imp = {
      report: null,
      policy: 'copy',
      openFirst: true,
      adoptPackVersion: true
    };

    var textarea = el('textarea', {
      class: 'jtext', id: 'importText', spellcheck: 'false',
      placeholder: '在此粘贴 JSON：\n· 单事件对象 { "schemaVersion": 1, "eventId": "event_...", ... }\n· 事件数组 [ {...}, {...} ]\n· 内容包 { "schemaVersion": 1, "packVersion": "1.0.0", "events": [ ... ] }',
      attrs: { 'aria-label': '要导入的 JSON 文本', rows: '8', wrap: 'off' }
    });
    var fileInput = el('input', { type: 'file', id: 'importFile', accept: '.json,application/json,text/plain', attrs: { 'aria-label': '选择 JSON 文件' } });
    var fileName = el('span', { class: 'file-name', id: 'importFileName', text: '未选择文件（≤ 2 MB）' });
    var reportWrap = el('div', { id: 'importReport' });
    var confirmWrap = el('div', { id: 'importConfirm' });
    var validateBtn = el('button', { type: 'button', class: 'btn btn-brick btn-small', id: 'btnImportValidate' }, '解析并校验');
    var cancelBtn = el('button', { type: 'button', class: 'btn btn-paper', id: 'importCancel' }, '取消');
    var applyBtn = el('button', { type: 'button', class: 'btn btn-brick', id: 'btnImportApply' }, '加入事件列表');
    applyBtn.disabled = true;

    var body = el('div', { class: 'import-modal' },
      el('p', { class: 'modal-lead' }, '支持 ', el('b', {}, '单事件对象'), '、', el('b', {}, '事件数组'), '、', el('b', {}, '内容包'), '（', el('code', { text: '{ schemaVersion, packVersion, events }' }), '）三种输入。严格校验：未知字段、越界数值、未知 targetId 都会被拒绝，并给出字段路径与中文原因。'),
      textarea,
      el('div', { class: 'file-drop' },
        el('label', { class: 'file-label', for: 'importFile', text: '或选择 .json 文件：' }),
        fileInput,
        fileName
      ),
      el('div', { class: 'import-tools' },
        validateBtn,
        el('span', { class: 'import-hint', text: '只解析数据，不执行任何脚本；校验通过并确认后才会改动事件列表。也可在文本框内按 Ctrl/⌘ + Enter 校验。' })
      ),
      reportWrap,
      confirmWrap,
      el('div', { class: 'modal-actions' },
        cancelBtn,
        el('span', { class: 'spacer' }),
        applyBtn
      )
    );

    /* ---- 冲突处理计划：与当前列表比对，自动副本 ID 按出现顺序去重 ---- */
    function planImport(res, policy) {
      var existingMap = new Map();
      state.events.forEach(function (d, i) {
        var id = String(d.eventId === undefined || d.eventId === null ? '' : d.eventId).trim();
        if (id !== '' && !existingMap.has(id)) existingMap.set(id, i);
      });
      var used = new Set();
      state.events.forEach(function (d) {
        var id = String(d.eventId === undefined || d.eventId === null ? '' : d.eventId).trim();
        if (id !== '') used.add(id);
      });
      var items = [];
      res.events.forEach(function (ev) {
        var existingIndex = existingMap.has(ev.eventId) ? existingMap.get(ev.eventId) : -1;
        var item = { event: ev, originalId: ev.eventId, finalId: ev.eventId, existingIndex: existingIndex, action: 'add' };
        if (existingIndex !== -1) {
          item.existingName = String(state.events[existingIndex].name || '').trim() || '未命名';
          if (policy === 'overwrite') {
            item.action = 'replace';
          } else if (policy === 'skip') {
            item.action = 'skip';
          } else {
            item.finalId = S.nextCopyId(ev.eventId, Array.from(used));
            used.add(item.finalId);
            item.action = 'add';
          }
        } else {
          used.add(item.finalId);
        }
        items.push(item);
      });
      var conflicts = items.filter(function (it) { return it.existingIndex !== -1; });
      return {
        items: items,
        conflictCount: conflicts.length,
        importableCount: items.filter(function (it) { return it.action !== 'skip'; }).length,
        copies: items.filter(function (it) { return it.action === 'add' && it.finalId !== it.originalId; })
      };
    }

    function applyState(plan) {
      if (!imp.report || !imp.report.ok || !plan) {
        applyBtn.disabled = true;
        applyBtn.textContent = '加入事件列表';
        return;
      }
      var n = plan.importableCount;
      applyBtn.disabled = n === 0;
      if (plan.conflictCount > 0 && imp.policy === 'overwrite') applyBtn.textContent = '覆盖并导入（' + n + '）';
      else if (plan.conflictCount > 0 && imp.policy === 'skip') applyBtn.textContent = '导入其余（' + n + '）';
      else applyBtn.textContent = '加入事件列表（' + n + '）';
    }

    function renderImportReport() {
      clear(reportWrap);
      clear(confirmWrap);
      var res = imp.report;
      if (!res) { applyState(null); return; }
      if (!res.ok) {
        reportWrap.appendChild(el('div', { class: 'report is-err' },
          el('div', { class: 'report-head' },
            el('span', { class: 'report-mark', 'aria-hidden': 'true', text: '!' }),
            el('span', {}, '校验未通过 · 发现 ' + res.errors.length + ' 项问题')
          ),
          buildErrorList(res.errors),
          el('div', { class: 'report-detail', text: '没有生成任何可导入事件，也没有改动现有列表。请按字段路径修正后重新校验。' })
        ));
        applyState(null);
        return;
      }

      var sum = summarizeEvents(res.events);
      var summaryBits = [res.events.length + ' 个事件', sum.effects + ' 条效果', sum.conditions + ' 条条件'];
      if (res.kind === 'pack') summaryBits.push('packVersion ' + res.packVersion);
      reportWrap.appendChild(el('div', { class: 'report is-ok' },
        el('div', { class: 'report-head' },
          el('span', { class: 'report-mark', 'aria-hidden': 'true', text: '✓' }),
          el('span', {}, '校验通过 · ' + kindLabel(res.kind) + ' · ' + res.events.length + ' 个事件')
        ),
        el('div', { class: 'report-summary', text: summaryBits.join(' · ') }),
        el('div', { class: 'report-detail', text: '严格校验通过：未知字段与非法取值均为 0。确认下方的冲突处理方式后，点击「加入事件列表」才会改动当前列表。' })
      ));

      var plan = planImport(res, imp.policy);
      var evList = el('div', { class: 'import-event-list' });
      plan.items.forEach(function (it) {
        var ev = it.event;
        var conflict = it.existingIndex !== -1;
        var cat = S.getEventCategory(ev.category) || S.EVENT_CATEGORIES[0];
        var row = el('div', { class: 'import-event-row' + (conflict ? ' is-conflict' : '') });
        var meta = el('div', { class: 'import-ev-meta' },
          el('span', { class: 'mini-badge cat-' + cat.id, text: cat.name }),
          el('span', { class: 'mini-badge is-plain', text: ev.trigger.type === 'random' ? '随机' : '定时' }),
          el('span', { class: 'mini-badge is-plain', text: ev.effects.length + ' 条效果' })
        );
        row.appendChild(el('div', { class: 'import-ev-main' },
          el('div', { class: 'import-ev-name', text: ev.name }),
          el('div', { class: 'import-ev-id', text: ev.eventId }),
          meta
        ));
        row.appendChild(el('span', { class: 'import-ev-flag ' + (conflict ? 'is-dup' : 'is-new'), text: conflict ? 'ID 冲突' : '新事件' }));
        if (conflict) {
          row.appendChild(el('span', { class: 'import-ev-arrow', 'aria-hidden': 'true', text: it.action === 'add' ? '→' : (it.action === 'replace' ? '⇄' : '⊘') }));
          var targetText = it.action === 'add' ? it.finalId : (it.action === 'replace' ? '覆盖现有' : '跳过');
          row.appendChild(el('span', { class: 'import-ev-target', text: targetText }));
        }
        evList.appendChild(row);
      });
      confirmWrap.appendChild(evList);

      if (plan.conflictCount > 0) {
        var conflictBox = el('div', { class: 'conflict-box' });
        conflictBox.appendChild(el('h4', { text: '发现 ' + plan.conflictCount + ' 个 eventId 冲突 —— 请选择处理方式（不会静默丢数据）' }));
        conflictBox.appendChild(el('p', { text: '现有列表里已有相同 eventId。请明确选择：生成副本、覆盖现有，或跳过冲突项。' }));
        var firstConflict = plan.items.filter(function (it) { return it.existingIndex !== -1; })[0];
        var copyExample = firstConflict ? S.nextCopyId(firstConflict.originalId, state.events.map(function (d) { return String(d.eventId || '').trim(); })) : '';
        var options = [
          { value: 'copy', title: '自动生成副本 ID（推荐）', desc: '保留现有事件；冲突项改为 ' + (copyExample || '..._copy') + ' 这类新 ID 后加入。（覆盖 ' + plan.conflictCount + ' 个冲突）' },
          { value: 'overwrite', title: '覆盖现有同 ID 事件', desc: '用导入内容替换现有 ' + plan.conflictCount + ' 个事件；现有内容被替换，可尝试用「恢复草稿」找回上次保存版本。' },
          { value: 'skip', title: '跳过冲突事件', desc: '不导入这 ' + plan.conflictCount + ' 个事件，只加入其余不冲突的事件。' }
        ];
        options.forEach(function (opt) {
          var radio = el('input', { type: 'radio', name: 'importConflictPolicy', value: opt.value });
          radio.checked = imp.policy === opt.value;
          var label = el('label', { class: 'radio-option' + (imp.policy === opt.value ? ' is-selected' : '') },
            radio,
            el('span', {}, el('b', { text: opt.title }), el('small', { text: opt.desc }))
          );
          conflictBox.appendChild(label);
        });
        confirmWrap.appendChild(conflictBox);
      } else {
        confirmWrap.appendChild(el('p', { class: 'modal-note', text: '未发现 eventId 冲突；所有导入事件都会作为新事件加入列表。' }));
      }

      var checkWrap = el('div', { class: 'import-options' });
      var openFirst = el('input', { type: 'checkbox', id: 'importOpenFirst' });
      openFirst.checked = imp.openFirst;
      checkWrap.appendChild(el('label', { class: 'check-option' }, openFirst, el('span', {}, '导入后在编辑器中打开第一条导入的事件', el('small', { text: '（同时加入左侧事件列表）' }))));
      if (res.kind === 'pack' && res.packVersion && res.packVersion !== state.packVersion) {
        var adopt = el('input', { type: 'checkbox', id: 'importAdoptVersion' });
        adopt.checked = imp.adoptPackVersion;
        checkWrap.appendChild(el('label', { class: 'check-option' }, adopt, el('span', {}, '同时把内容包版本从 ' + state.packVersion + ' 更新为 ' + res.packVersion + '（导入包的 packVersion）')));
      }
      confirmWrap.appendChild(checkWrap);

      if (plan.importableCount === 0) {
        confirmWrap.appendChild(el('p', { class: 'modal-note', text: '全部导入事件都与现有 ID 冲突，当前策略为「跳过」——没有可导入内容。请改选副本或覆盖，或取消。' }));
      }
      applyState(plan);
      if (reportWrap.scrollIntoView) {
        try { reportWrap.scrollIntoView({ block: 'nearest' }); } catch (e) {}
      }
    }

    function validateImport() {
      var res = S.parseImportText(textarea.value);
      imp.report = res;
      imp.policy = 'copy';
      imp.openFirst = true;
      imp.adoptPackVersion = true;
      renderImportReport();
    }

    function invalidateImport() {
      if (imp.report === null) return;
      imp.report = null;
      clear(reportWrap);
      clear(confirmWrap);
      reportWrap.appendChild(el('p', { class: 'import-hint', text: '文本已修改 —— 请重新点击「解析并校验」。' }));
      applyState(null);
    }

    function showFileError(message) {
      imp.report = { ok: false, errors: [{ path: '$', message: message }], kind: null, events: [], packVersion: undefined };
      renderImportReport();
      if (reportWrap.scrollIntoView) { try { reportWrap.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    }

    function applyImport() {
      if (!imp.report || !imp.report.ok) return;
      var res = imp.report;
      var plan = planImport(res, imp.policy);
      if (plan.importableCount === 0) { toast('当前策略下没有可导入的事件', 'warn'); return; }

      var wasEmpty = state.events.length === 0;
      var firstResultIndex = -1;
      var added = 0;
      var replaced = 0;
      var copyPairs = [];
      plan.items.forEach(function (it) {
        if (it.action === 'skip') return;
        var draft = S.eventToDraft(it.event);
        if (it.action === 'replace') {
          state.events[it.existingIndex] = draft;
          if (firstResultIndex === -1) firstResultIndex = it.existingIndex;
          replaced++;
        } else {
          draft.eventId = it.finalId;
          state.events.push(draft);
          if (firstResultIndex === -1) firstResultIndex = state.events.length - 1;
          added++;
          if (it.finalId !== it.originalId) copyPairs.push(it.originalId + ' → ' + it.finalId);
        }
      });
      if (res.kind === 'pack' && imp.adoptPackVersion && res.packVersion && S.isValidPackVersion(res.packVersion)) {
        state.packVersion = res.packVersion;
        $('packVersion').value = state.packVersion;
      }
      state.filterCategory = 'all';
      state.searchQuery = '';
      $('searchInput').value = '';
      if (wasEmpty || imp.openFirst) {
        if (firstResultIndex >= 0) state.selectedIndex = firstResultIndex;
      } else if (state.selectedIndex >= state.events.length) {
        state.selectedIndex = Math.max(0, state.events.length - 1);
      }
      if (state.selectedIndex < 0) state.selectedIndex = 0;

      closeModal();
      fillForm();
      refreshDerived();
      resetSimForEvent();
      var skipped = plan.items.length - added - replaced;
      var parts = [];
      if (added > 0) parts.push('新增 ' + added + ' 个');
      if (replaced > 0) parts.push('覆盖 ' + replaced + ' 个');
      if (skipped > 0) parts.push('跳过 ' + skipped + ' 个');
      var msg = '已导入：' + (parts.length ? parts.join('、') : '0 个');
      if (copyPairs.length) msg += '（副本 ' + copyPairs.join('；') + '）';
      toast(msg, 'success');
    }

    textarea.addEventListener('input', invalidateImport);
    textarea.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); validateImport(); }
    });
    validateBtn.addEventListener('click', validateImport);
    cancelBtn.addEventListener('click', closeModal);
    applyBtn.addEventListener('click', applyImport);
    confirmWrap.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.name === 'importConflictPolicy') {
        var of = document.getElementById('importOpenFirst');
        if (of) imp.openFirst = of.checked;
        var av = document.getElementById('importAdoptVersion');
        if (av) imp.adoptPackVersion = av.checked;
        imp.policy = t.value;
        renderImportReport();
        var again = confirmWrap.querySelector('input[name="importConflictPolicy"]:checked');
        if (again) { try { again.focus({ preventScroll: true }); } catch (err) {} }
      }
    });
    confirmWrap.addEventListener('change', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.id === 'importOpenFirst') imp.openFirst = t.checked;
      if (t.id === 'importAdoptVersion') imp.adoptPackVersion = t.checked;
    });

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        fileName.textContent = file.name + ' · 超过 2 MB 上限';
        showFileError('文件过大：上限 2 MB，当前 ' + (file.size / 1024 / 1024).toFixed(2) + ' MB。请精简内容后再导入。');
        fileInput.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        textarea.value = String(reader.result === null || reader.result === undefined ? '' : reader.result);
        fileName.textContent = file.name + ' · ' + bytesLabel(textarea.value);
        fileInput.value = '';
        validateImport();
      };
      reader.onerror = function () {
        fileName.textContent = file.name + ' · 读取失败';
        fileInput.value = '';
        showFileError('读取文件失败：浏览器无法读取该文件。请改用粘贴文本方式。');
      };
      try {
        reader.readAsText(file, 'utf-8');
      } catch (e) {
        showFileError('读取文件失败：' + ((e && e.message) || '未知错误'));
      }
    });

    openModal({
      title: '导入 JSON',
      eyebrow: 'IMPORT · 严格校验 / 三种输入形态',
      wide: true,
      body: body,
      initialFocus: '#importText'
    });
  }

  /* ------------------------------------------------------------------ *
   * 导出 JSON 弹窗
   * ------------------------------------------------------------------ */

  function copyText(text, textarea) {
    return new Promise(function (resolve) {
      var fallback = function () {
        try {
          if (textarea) {
            textarea.focus();
            textarea.select();
            textarea.setSelectionRange(0, textarea.value.length);
          }
          var ok = false;
          try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
          resolve(!!ok);
        } catch (e) {
          resolve(false);
        }
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, fallback);
      } else {
        fallback();
      }
    });
  }

  function downloadText(filename, text) {
    try {
      var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      window.setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        URL.revokeObjectURL(url);
      }, 2000);
      return true;
    } catch (e) {
      toast('下载失败：' + ((e && e.message) || '浏览器不支持 Blob 下载'), 'error');
      return false;
    }
  }

  function openExportModal() {
    readFormIntoDraft();
    revalidate();
    var exp = { scope: getDraft() ? 'event' : 'pack' };

    function compute(scope) {
      var out = { scope: scope, ok: false, errors: [], text: '', filename: '', summary: null, kind: scope === 'event' ? 'event' : 'pack' };
      if (scope === 'event') {
        var res = currentResult();
        if (!res) {
          out.errors = [{ path: '$', message: '没有选中的事件，无法导出当前事件' }];
        } else if (!res.ok) {
          out.errors = res.errors.slice();
        } else {
          out.text = S.safeStringify(res.event);
          out.filename = S.buildExportFileName('event', res.event.eventId, new Date());
          out.summary = summarizeEvents([res.event]);
          out.ok = true;
        }
        return out;
      }
      var errs = [];
      if (state.events.length === 0) errs.push({ path: 'events', message: '事件列表为空，无法导出内容包' });
      if (!S.isValidPackVersion(state.packVersion)) errs.push({ path: 'packVersion', message: '需匹配 ^\\d+\\.\\d+\\.\\d+$（如 1.0.0）' });
      state.validation.perEvent.forEach(function (r, i) {
        if (!r.ok) {
          r.errors.forEach(function (e) {
            errs.push({ path: 'events[' + i + ']' + (e.path ? '.' + e.path : ''), message: e.message });
          });
        }
      });
      if (errs.length === 0) {
        var pack = S.buildPack(state.packVersion, state.validation.perEvent.map(function (r) { return r.event; }));
        var verify = S.validatePack(pack);
        if (!verify.ok) {
          errs = verify.errors;
        } else {
          out.text = S.safeStringify(pack);
          out.filename = S.buildExportFileName('pack', null, new Date());
          out.summary = summarizeEvents(pack.events);
          out.ok = true;
        }
      }
      out.errors = errs;
      return out;
    }

    var body = el('div', { class: 'export-modal' });
    var root = el('div', { id: 'exportRoot' });
    body.appendChild(root);

    function renderVerify(region, parsed) {
      clear(region);
      region.hidden = false;
      region.className = 'verify-panel ' + (parsed.ok ? 'is-ok' : 'is-err');
      if (parsed.ok) {
        var sum = summarizeEvents(parsed.events);
        region.appendChild(el('div', { class: 'verify-head' },
          el('span', { class: 'report-mark', 'aria-hidden': 'true', text: '✓' }),
          el('span', {}, '校验通过 · JSON 回读成功（' + kindLabel(parsed.kind) + '）')
        ));
        var grid = el('div', { class: 'pass-summary-grid' });
        var items = [
          ['输入类型', kindLabel(parsed.kind)],
          ['事件数', String(sum.count)],
          ['效果总数', String(sum.effects)],
          ['条件总数', String(sum.conditions)]
        ];
        if (parsed.kind === 'pack') items.push(['packVersion', parsed.packVersion]);
        items.forEach(function (it) {
          grid.appendChild(el('div', { class: 'pass-summary-item' }, el('div', { class: 'k', text: it[0] }), el('div', { class: 'v', text: it[1] })));
        });
        region.appendChild(grid);
        region.appendChild(el('p', { class: 'modal-note', text: '摘要来自对文本框当前内容的重新解析与严格校验；只解析数据，不执行任何脚本。' }));
      } else {
        region.appendChild(el('div', { class: 'verify-head' },
          el('span', { class: 'report-mark', 'aria-hidden': 'true', text: '!' }),
          el('span', {}, '回读校验未通过 · ' + parsed.errors.length + ' 项问题')
        ));
        region.appendChild(buildErrorList(parsed.errors));
      }
    }

    function render() {
      clear(root);
      var scope = exp.scope;
      var data = compute(scope);

      root.appendChild(el('p', { class: 'modal-lead' }, '导出只输出严格契约对象（不会带未知字段）；当前不合法时会阻止导出并列出问题。文件名为 ', el('code', { text: 'town-shop-events-ping-YYYYMMDD.json' }), ' 或 ', el('code', { text: 'town-shop-event-<eventId>-YYYYMMDD.json' }), '，日期取本地日期。'));

      var scopeRow = el('div', { class: 'export-scope-row' });
      var tabs = el('div', { class: 'modal-tabs', attrs: { role: 'group', 'aria-label': '导出范围' } });
      [['event', '当前事件'], ['pack', '整个内容包']].forEach(function (pair) {
        var active = scope === pair[0];
        var btn = el('button', { type: 'button', class: 'modal-tab export-scope-btn' + (active ? ' is-active' : ''), attrs: { 'aria-pressed': active ? 'true' : 'false' } },
          pair[1],
          pair[0] === 'pack' ? el('span', { class: 'tab-count', text: String(state.events.length) }) : null
        );
        btn.dataset.scope = pair[0];
        btn.addEventListener('click', function () {
          if (exp.scope === pair[0]) return;
          exp.scope = pair[0];
          render();
          var again = root.querySelector('.export-scope-btn.is-active');
          if (again) { try { again.focus({ preventScroll: true }); } catch (e) {} }
        });
        tabs.appendChild(btn);
      });
      scopeRow.appendChild(tabs);
      scopeRow.appendChild(el('span', { class: 'hint', text: '当前事件 = 契约单事件对象；整个内容包 = 含 packVersion 与全部事件。' }));
      root.appendChild(scopeRow);

      if (!data.ok) {
        root.appendChild(el('div', { class: 'report is-err' },
          el('div', { class: 'report-head' },
            el('span', { class: 'report-mark', 'aria-hidden': 'true', text: '!' }),
            el('span', {}, '无法导出 · 当前内容未通过严格校验（' + data.errors.length + ' 项）')
          ),
          buildErrorList(data.errors),
          el('div', { class: 'report-detail', text: '没有生成任何 JSON 文本，也没有触发下载。请回到编辑器修正上述问题后重新打开导出。' })
        ));
        var blockedClose = el('button', { type: 'button', class: 'btn btn-paper', id: 'exportCloseBtn' }, '关闭');
        blockedClose.addEventListener('click', closeModal);
        root.appendChild(el('div', { class: 'modal-actions' }, el('span', { class: 'spacer' }), blockedClose));
        return;
      }

      var sum = data.summary;
      root.appendChild(el('div', { class: 'export-meta' },
        el('span', { class: 'file-name', text: '文件名：' + data.filename }),
        el('span', { text: '大小：' + bytesLabel(data.text) + ' · 事件 ' + sum.count + ' 个 · 效果 ' + sum.effects + ' 条 · 条件 ' + sum.conditions + ' 条' })
      ));

      var textarea = el('textarea', {
        class: 'jtext', id: 'exportText', readOnly: true, spellcheck: 'false',
        attrs: { 'aria-label': '导出的 JSON 预览（只读）', rows: '14', wrap: 'off' }
      });
      textarea.value = data.text;
      root.appendChild(textarea);

      var actions = el('div', { class: 'export-actions' });
      var verifyBtn = el('button', { type: 'button', class: 'btn btn-paper btn-small', id: 'btnVerifyJson' }, '校验当前 JSON');
      actions.appendChild(verifyBtn);
      actions.appendChild(el('span', { class: 'hint', text: '回读文本框内容做一次严格校验；通过则显示「通过 + 摘要」。' }));
      root.appendChild(actions);
      var verifyRegion = el('div', { class: 'verify-panel', id: 'exportVerify', hidden: true });
      root.appendChild(verifyRegion);

      var copyBtn = el('button', { type: 'button', class: 'btn btn-paper', id: 'btnExportCopy' }, '复制 JSON');
      var downloadBtn = el('button', { type: 'button', class: 'btn btn-brick', id: 'btnExportDownload' }, '下载 .json');
      var closeBtn = el('button', { type: 'button', class: 'btn btn-paper', id: 'exportCloseBtn' }, '关闭');
      root.appendChild(el('div', { class: 'modal-actions' }, closeBtn, el('span', { class: 'spacer' }), copyBtn, downloadBtn));

      verifyBtn.addEventListener('click', function () {
        var parsed = S.parseImportText(textarea.value);
        renderVerify(verifyRegion, parsed);
        if (verifyRegion.scrollIntoView) { try { verifyRegion.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
      });
      copyBtn.addEventListener('click', function () {
        copyText(textarea.value, textarea).then(function (ok) {
          if (ok) {
            toast('已复制 JSON 到剪贴板', 'success');
            var old = copyBtn.textContent;
            copyBtn.textContent = '已复制 ✓';
            window.setTimeout(function () { if (copyBtn.isConnected) copyBtn.textContent = old; }, 1600);
          } else {
            toast('复制失败：浏览器拒绝访问剪贴板。请手动选中文本框内容复制。', 'error');
          }
        });
      });
      downloadBtn.addEventListener('click', function () {
        if (downloadText(data.filename, textarea.value)) toast('已开始下载 ' + data.filename, 'success');
      });
      closeBtn.addEventListener('click', closeModal);
    }

    render();
    openModal({
      title: '导出 JSON',
      eyebrow: 'EXPORT · 只输出合法契约对象',
      wide: true,
      body: body,
      initialFocus: '#btnVerifyJson'
    });
  }

  /* ------------------------------------------------------------------ *
   * 事件绑定 & 初始化
   * ------------------------------------------------------------------ */

  function injectStaticIcons() {
    $('brandMark').innerHTML = pixelIcon('shop');
    $('searchIcon').innerHTML = pixelIcon('search');
    $('tabIconScheduled').innerHTML = pixelIcon('weather');
    $('tabIconRandom').innerHTML = pixelIcon('random');
    $('emptyArt').innerHTML = pixelIcon('shop');
  }

  function bindEvents() {
    $('btnSaveDraft').addEventListener('click', saveDraft);
    $('btnImport').addEventListener('click', openImportModal);
    $('btnExport').addEventListener('click', openExportModal);
    $('btnRunTestTop').addEventListener('click', function () { runSim({ scroll: true }); });
    $('bumpVersion').addEventListener('click', bumpPackVersion);
    $('packVersion').addEventListener('input', onPackVersionInput);

    $('btnNewEvent').addEventListener('click', newEvent);
    $('btnEmptyNew').addEventListener('click', newEvent);
    $('btnEmptySamples').addEventListener('click', resetSamples);
    $('btnRestoreDraft').addEventListener('click', restoreDraft);
    $('btnResetSamples').addEventListener('click', resetSamples);

    $('searchInput').addEventListener('input', function () {
      state.searchQuery = $('searchInput').value;
      renderSidebar();
    });
    $('catFilters').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.filter-chip') : null;
      if (!btn) return;
      state.filterCategory = btn.getAttribute('data-category') || 'all';
      renderSidebar();
    });
    $('eventList').addEventListener('click', function (e) {
      var card = e.target.closest ? e.target.closest('.event-card') : null;
      if (!card) return;
      var idx = Number(card.getAttribute('data-index'));
      if (Number.isInteger(idx)) selectEventByIndex(idx);
    });

    $('btnDuplicate').addEventListener('click', duplicateCurrent);
    $('btnDelete').addEventListener('click', deleteCurrent);
    $('btnGenerateId').addEventListener('click', generateIdFromName);
    $('triggerTabScheduled').addEventListener('click', function () { setTriggerType('scheduled'); });
    $('triggerTabRandom').addEventListener('click', function () { setTriggerType('random'); });
    $('btnAddCondition').addEventListener('click', addConditionRow);
    $('btnAddEffect').addEventListener('click', addEffectRow);

    $('editorForm').addEventListener('input', handleFormInput);
    $('editorForm').addEventListener('change', handleFormChange);
    $('editorForm').addEventListener('click', handleDynamicClick);

    $('previewBody').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (btn && btn.getAttribute('data-action') === 'run-test') runSim({ scroll: true });
    });

    ['simSeason', 'simDay', 'simTime', 'simSeed', 'simOrders', 'simLevel', 'simWallet'].forEach(function (id) {
      $(id).addEventListener('change', handleSimParamChange);
    });
    $('btnRunSim').addEventListener('click', function () { runSim({ scroll: false }); });
    $('btnReseed').addEventListener('click', handleReseed);
    $('btnAlignTrigger').addEventListener('click', handleAlignTrigger);
    $('btnFillConditions').addEventListener('click', handleFillConditions);

    $('modalClose').addEventListener('click', closeModal);
    $('modalLayer').addEventListener('click', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-modal-close') === 'true') closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (state.modal.open) { modalKeydown(e); return; }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        saveDraft();
      }
    });
    window.addEventListener('beforeunload', function (e) {
      if (isDirty()) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
      return undefined;
    });
  }

  function init() {
    injectStaticIcons();
    bindEvents();
    var stored = readStoredDraft();
    if (stored.valid) {
      state.events = clone(stored.data.events);
      state.packVersion = stored.data.packVersion;
      state.selectedIndex = state.events.length === 0 ? 0 : Math.max(0, Math.min(state.events.length - 1, stored.data.selectedIndex));
      state.savedDraft = stored.data;
      state.baseline = { kind: 'draft', snapshot: snapshot() };
      $('packVersion').value = state.packVersion;
      fillForm();
      updateDraftMeta();
      refreshDerived();
      resetSimForEvent();
      toast('已自动恢复上次保存的草稿（' + formatSavedAt(stored.data.savedAt) + '）', 'info');
    } else {
      state.events = S.getSamples().map(S.eventToDraft);
      state.packVersion = S.SAMPLE_PACK_VERSION;
      state.selectedIndex = 0;
      state.savedDraft = null;
      state.baseline = { kind: 'samples', snapshot: snapshot() };
      $('packVersion').value = state.packVersion;
      fillForm();
      updateDraftMeta();
      refreshDerived();
      resetSimForEvent();
      if (stored.present) toast('本地草稿无法读取（' + stored.error + '），已载入内置示例。', 'warn');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

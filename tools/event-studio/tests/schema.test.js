'use strict';

/**
 * Event Studio 契约/模拟核心单元测试
 * 运行：node --test tests/schema.test.js
 * 仅依赖 Node 内置模块，不需要安装依赖。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const S = require(path.join(__dirname, '..', 'schema.js'));

function clone(v) { return JSON.parse(JSON.stringify(v)); }

function heat() { return S.getSamples()[0]; }
function rain() { return S.getSamples()[1]; }
function sports() { return S.getSamples()[2]; }

function baseEvent(overrides) {
  const e = heat();
  if (overrides) Object.assign(e, overrides);
  return e;
}

function errorAt(result, path) {
  return result.errors.find((e) => e.path === path);
}

function assertError(result, path, pattern) {
  assert.equal(result.ok, false, '期望校验失败');
  const err = errorAt(result, path);
  assert.ok(err, '未找到路径 ' + path + ' 的错误；实际：' + JSON.stringify(result.errors));
  if (pattern) assert.match(err.message, pattern);
  return err;
}

/* ================================================================== *
 * 1. 预置示例与导出契约
 * ================================================================== */

test('内置示例：3 个，真实配置 ID，触发日期与运行时 V0.2 对齐', () => {
  const samples = S.getSamples();
  assert.equal(samples.length, 3);
  assert.deepEqual(samples.map((e) => e.eventId), [
    'event_summer_heat_001', 'event_spring_rain_001', 'event_school_sports_001'
  ]);
  assert.deepEqual(samples.map((e) => e.name), ['持续高温', '连续阴雨', '学校运动会']);

  assert.deepEqual(samples[0].trigger, { type: 'scheduled', season: 'summer', dayRange: [1, 3], startMinuteOfDay: 480, conditions: [] });
  assert.equal(samples[0].durationMinutes, 4320);
  assert.equal(samples[0].priority, 60);
  assert.equal(samples[0].cooldownDays, 7);
  assert.deepEqual(samples[0].effects, [{ type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.3 }]);
  assert.deepEqual(samples[0].tags, ['summer', 'weather', 'market']);
  assert.deepEqual(samples[0].visuals, { icon: 'icon_event_heat', background: 'event_summer_heat' });

  assert.deepEqual(samples[1].trigger, { type: 'scheduled', season: 'spring', dayRange: [8, 10], startMinuteOfDay: 480, conditions: [] });
  assert.equal(samples[1].durationMinutes, 2880);
  assert.equal(samples[1].priority, 40);
  assert.equal(samples[1].cooldownDays, 3);
  assert.deepEqual(samples[1].effects, [{ type: 'shop_footfall_multiplier', targetId: 'shop_main', value: 0.65 }]);
  assert.deepEqual(samples[1].tags, ['spring', 'rain', 'footfall']);
  assert.deepEqual(samples[1].visuals, { icon: 'icon_event_rain' });
  assert.equal('background' in samples[1].visuals, false);

  assert.deepEqual(samples[2].trigger, { type: 'scheduled', season: 'spring', dayRange: [5, 5], startMinuteOfDay: 480, conditions: [] });
  assert.equal(samples[2].durationMinutes, 720);
  assert.equal(samples[2].priority, 55);
  assert.equal(samples[2].cooldownDays, 5);
  assert.deepEqual(samples[2].effects, [
    { type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.5, archetypeId: 'customer_student' },
    { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.25 },
    { type: 'category_demand_multiplier', targetId: 'category_snacks', value: 1.15 }
  ]);
  assert.deepEqual(samples[2].tags, ['spring', 'school', 'sports']);
  assert.deepEqual(samples[2].visuals, { icon: 'icon_event_sports' });

  for (const e of samples) {
    const r = S.validateEvent(e);
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.deepEqual(r.event, e, '归一化结果应与示例完全一致');
  }
  assert.ok(S.validatePack(S.buildPack('1.0.0', samples)).ok);
});

test('示例为独立副本，getSamples 修改不影响后续调用', () => {
  const a = S.getSamples();
  a[0].effects[0].value = 999;
  assert.equal(S.getSamples()[0].effects[0].value, 1.3);
});

test('validateEvent 归一化：字段顺序固定、无未知/多余字段、visuals 按需输出', () => {
  const r = S.validateEvent(heat());
  assert.deepEqual(Object.keys(r.event), [
    'schemaVersion', 'eventId', 'name', 'category', 'description', 'priority',
    'durationMinutes', 'trigger', 'effects', 'tags', 'cooldownDays', 'visuals'
  ]);
  assert.deepEqual(Object.keys(r.event.trigger), ['type', 'season', 'dayRange', 'startMinuteOfDay', 'conditions']);
  assert.deepEqual(Object.keys(r.event.effects[0]), ['type', 'targetId', 'value']);
  assert.deepEqual(Object.keys(r.event.visuals), ['icon', 'background']);

  const rainRes = S.validateEvent(rain());
  assert.deepEqual(Object.keys(rainRes.event.visuals), ['icon']);
  assert.equal('background' in rainRes.event.visuals, false);

  const spawn = S.validateEvent(sports());
  assert.deepEqual(Object.keys(spawn.event.effects[0]), ['type', 'targetId', 'value', 'archetypeId']);
  assert.deepEqual(Object.keys(spawn.event.effects[1]), ['type', 'targetId', 'value']);

  // 输入里的字段顺序不影响输出顺序
  const shuffled = {
    tags: ['a'], cooldownDays: 0, description: '', priority: 1, name: 'x', eventId: 'event_xyz',
    schemaVersion: 1, category: 'market', durationMinutes: 60, effects: [{ value: 2, targetId: 'shop_main', type: 'shop_footfall_multiplier' }],
    trigger: { conditions: [], startMinuteOfDay: 0, dayRange: [1, 1], season: 'spring', type: 'scheduled' }
  };
  const ok = S.validateEvent(shuffled);
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.deepEqual(Object.keys(ok.event), Object.keys(r.event).filter((k) => k !== 'visuals'));
  assert.equal('visuals' in ok.event, false);
  assert.deepEqual(Object.keys(ok.event.trigger), ['type', 'season', 'dayRange', 'startMinuteOfDay', 'conditions']);
});

test('validateEvent：缺少必填字段逐项报错', () => {
  const r = S.validateEvent({});
  assert.equal(r.ok, false);
  for (const key of ['schemaVersion', 'eventId', 'name', 'category', 'description', 'priority', 'durationMinutes', 'trigger', 'effects', 'tags', 'cooldownDays']) {
    assert.ok(errorAt(r, key), '缺少 ' + key + ' 的报错');
  }
  assert.equal(r.event, null);
});

test('validateEvent：schemaVersion / eventId / name / category / description 校验', () => {
  assertError(S.validateEvent(baseEvent({ schemaVersion: 2 })), 'schemaVersion', /必须为 1/);
  assertError(S.validateEvent(baseEvent({ schemaVersion: '1' })), 'schemaVersion');
  assertError(S.validateEvent(baseEvent({ eventId: 'Bad ID' })), 'eventId', /a-z/);
  assertError(S.validateEvent(baseEvent({ eventId: 'ab' })), 'eventId');
  assertError(S.validateEvent(baseEvent({ eventId: '1event_x' })), 'eventId');
  assertError(S.validateEvent(baseEvent({ eventId: 'event-x' })), 'eventId');
  assertError(S.validateEvent(baseEvent({ eventId: 'a' + 'x'.repeat(64) })), 'eventId', /64/);
  assert.equal(S.validateEvent(baseEvent({ eventId: 'abc' })).ok, true);
  assert.equal(S.validateEvent(baseEvent({ eventId: 'a' + 'x'.repeat(63) })).ok, true);

  assertError(S.validateEvent(baseEvent({ name: '' })), 'name', /空白|1–40/);
  assertError(S.validateEvent(baseEvent({ name: '   ' })), 'name', /空白/);
  assertError(S.validateEvent(baseEvent({ name: '字'.repeat(41) })), 'name', /40/);
  assert.equal(S.validateEvent(baseEvent({ name: '字'.repeat(40) })).ok, true);
  assert.equal(S.validateEvent(baseEvent({ name: '😀'.repeat(40) })).ok, true, '按字符数而非 UTF-16 码元计数');

  assertError(S.validateEvent(baseEvent({ category: 'unknown' })), 'category');
  assertError(S.validateEvent(baseEvent({ description: '字'.repeat(501) })), 'description', /500/);
  assert.equal(S.validateEvent(baseEvent({ description: '' })).ok, true);
  assert.equal(S.validateEvent(baseEvent({ description: '字'.repeat(500) })).ok, true);
});

test('validateEvent：数值边界 priority / durationMinutes / cooldownDays', () => {
  for (const [field, bad] of [
    ['priority', -1], ['priority', 1001], ['priority', 1.5], ['priority', '5'], ['priority', null],
    ['durationMinutes', 0], ['durationMinutes', 525601], ['durationMinutes', 2.5], ['durationMinutes', '60'],
    ['cooldownDays', -1], ['cooldownDays', 366], ['cooldownDays', 0.5]
  ]) {
    assertError(S.validateEvent(baseEvent({ [field]: bad })), field);
  }
  assert.equal(S.validateEvent(baseEvent({ priority: 0, durationMinutes: 1, cooldownDays: 0 })).ok, true);
  assert.equal(S.validateEvent(baseEvent({ priority: 1000, durationMinutes: 525600, cooldownDays: 365 })).ok, true);
});

test('validateEvent：tags 数量/格式/唯一性', () => {
  assertError(S.validateEvent(baseEvent({ tags: 'summer' })), 'tags', /数组/);
  assertError(S.validateEvent(baseEvent({ tags: Array.from({ length: 11 }, (_, i) => 't' + i) })), 'tags', /最多 10/);
  assertError(S.validateEvent(baseEvent({ tags: ['Summer'] })), 'tags[0]', /a-z0-9_/);
  assertError(S.validateEvent(baseEvent({ tags: ['a'.repeat(25)] })), 'tags[0]', /1–24/);
  assertError(S.validateEvent(baseEvent({ tags: ['summer', 'summer'] })), 'tags[1]', /重复/);
  assertError(S.validateEvent(baseEvent({ tags: [123] })), 'tags[0]');
  assertError(S.validateEvent(baseEvent({ tags: [''] })), 'tags[0]');
  assert.equal(S.validateEvent(baseEvent({ tags: [] })).ok, true);
  assert.equal(S.validateEvent(baseEvent({ tags: ['a', 'b_2', 'x'.repeat(24)] })).ok, true);
  assert.equal(S.validateEvent(baseEvent({ tags: Array.from({ length: 10 }, (_, i) => 'tag' + i) })).ok, true);
});

test('validateEvent：unknown fields 在事件 / trigger / condition / effect / visuals 各层被拒绝', () => {
  let r = S.validateEvent(baseEvent({ extra: 1 }));
  assertError(r, 'extra', /未知字段/);
  assert.equal(r.event, null);

  let e = heat();
  e.trigger.foo = 1;
  assertError(S.validateEvent(e), 'trigger.foo', /未知字段/);

  e = heat();
  e.trigger.conditions.push({ type: 'min_shop_level', value: 2, note: 'x' });
  assertError(S.validateEvent(e), 'trigger.conditions[0].note', /未知字段/);

  e = heat();
  e.effects[0].note = 'x';
  assertError(S.validateEvent(e), 'effects[0].note', /未知字段/);

  e = heat();
  e.visuals.extra = 'x';
  assertError(S.validateEvent(e), 'visuals.extra', /未知字段/);

  e = heat();
  e.visuals = { icon: '' };
  assertError(S.validateEvent(e), 'visuals.icon');

  e = heat();
  e.visuals = {};
  assertError(S.validateEvent(e), 'visuals', /至少需要/);

  e = heat();
  e.visuals = { icon: 'Icon_Bad' };
  assertError(S.validateEvent(e), 'visuals.icon', /a-z/);

  e = heat();
  e.visuals = { icon: 'icon_event_custom', background: 'event_my_bg' };
  assert.equal(S.validateEvent(e).ok, true);
});

/* ================================================================== *
 * 2. trigger / conditions
 * ================================================================== */

test('scheduled trigger：season / dayRange / startMinuteOfDay 校验', () => {
  for (const bad of ['monsoon', '', 1]) {
    const e = heat(); e.trigger.season = bad;
    assertError(S.validateEvent(e), 'trigger.season');
  }
  for (const bad of [[0, 3], [1, 29], [5, 3], [1], [1, 2, 3], [1.5, 2], ['1', '2'], '1-3']) {
    const e = heat(); e.trigger.dayRange = bad;
    assertError(S.validateEvent(e), 'trigger.dayRange', /1 ≤ 起始日 ≤ 结束日 ≤ 28/);
  }
  for (const bad of [-1, 1440, 480.5, '480', null]) {
    const e = heat(); e.trigger.startMinuteOfDay = bad;
    assertError(S.validateEvent(e), 'trigger.startMinuteOfDay');
  }
  const e = heat(); e.trigger.startMinuteOfDay = 0; e.trigger.dayRange = [1, 28];
  assert.equal(S.validateEvent(e).ok, true);
  const e2 = heat(); e2.trigger.startMinuteOfDay = 1439;
  assert.equal(S.validateEvent(e2).ok, true);
});

test('scheduled / random 字段不能互串（未知字段拒绝）', () => {
  const a = heat(); a.trigger.chanceBps = 500;
  assertError(S.validateEvent(a), 'trigger.chanceBps', /未知字段/);
  const b = heat(); b.trigger.checkIntervalMinutes = 60;
  assertError(S.validateEvent(b), 'trigger.checkIntervalMinutes', /未知字段/);

  const c = makeRandom();
  c.trigger.season = 'spring';
  assertError(S.validateEvent(c), 'trigger.season', /未知字段/);
  const d = makeRandom(); d.trigger.dayRange = [1, 2];
  assertError(S.validateEvent(d), 'trigger.dayRange', /未知字段/);
  const f = makeRandom(); f.trigger.startMinuteOfDay = 480;
  assertError(S.validateEvent(f), 'trigger.startMinuteOfDay', /未知字段/);

  const missing = heat(); delete missing.trigger.conditions;
  assertError(S.validateEvent(missing), 'trigger.conditions', /缺少必填/);
  const missing2 = makeRandom(); delete missing2.trigger.conditions;
  assertError(S.validateEvent(missing2), 'trigger.conditions', /缺少必填/);
});

function makeRandom(overrides) {
  const e = heat();
  e.eventId = 'event_random_night_market_001';
  e.name = '随机夜市';
  e.category = 'random';
  e.trigger = { type: 'random', chanceBps: 1500, checkIntervalMinutes: 60, conditions: [] };
  if (overrides) Object.assign(e, overrides);
  return e;
}

test('random trigger：chanceBps / checkIntervalMinutes 边界', () => {
  assert.equal(S.validateEvent(makeRandom()).ok, true);
  for (const bad of [0, 10001, 1.5, '100', -1]) {
    assertError(S.validateEvent(makeRandom({ trigger: { type: 'random', chanceBps: bad, checkIntervalMinutes: 60, conditions: [] } })), 'trigger.chanceBps');
  }
  for (const bad of [4, 1441, 60.5, '60']) {
    assertError(S.validateEvent(makeRandom({ trigger: { type: 'random', chanceBps: 1500, checkIntervalMinutes: bad, conditions: [] } })), 'trigger.checkIntervalMinutes');
  }
  assert.equal(S.validateEvent(makeRandom({ trigger: { type: 'random', chanceBps: 1, checkIntervalMinutes: 5, conditions: [] } })).ok, true);
  assert.equal(S.validateEvent(makeRandom({ trigger: { type: 'random', chanceBps: 10000, checkIntervalMinutes: 1440, conditions: [] } })).ok, true);
  assert.equal(S.validateEvent(makeRandom({ trigger: { type: 'random', chanceBps: 1500, checkIntervalMinutes: 60, conditions: [] } })).event.trigger.chanceBps, 1500);
});

test('conditions：4 种类型、整数与下限校验、重复不禁止', () => {
  const conds = [
    { type: 'min_completed_orders', value: 0 },
    { type: 'min_shop_level', value: 1 },
    { type: 'min_wallet_cents', value: 0 },
    { type: 'max_wallet_cents', value: 10000 }
  ];
  const e = heat(); e.trigger.conditions = conds;
  const r = S.validateEvent(e);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.event.trigger.conditions, conds);

  const cases = [
    [{ type: 'min_completed_orders', value: -1 }, 'trigger.conditions[0].value'],
    [{ type: 'min_completed_orders', value: 1.5 }, 'trigger.conditions[0].value'],
    [{ type: 'min_shop_level', value: 0 }, 'trigger.conditions[0].value'],
    [{ type: 'min_wallet_cents', value: -1 }, 'trigger.conditions[0].value'],
    [{ type: 'max_wallet_cents', value: 2.2 }, 'trigger.conditions[0].value'],
    [{ type: 'min_players', value: 3 }, 'trigger.conditions[0].type'],
    [{ type: 'min_shop_level', value: '2' }, 'trigger.conditions[0].value'],
    [{ type: 'min_shop_level', value: null }, 'trigger.conditions[0].value']
  ];
  for (const [bad, p] of cases) {
    const ev = heat(); ev.trigger.conditions = [bad];
    assertError(S.validateEvent(ev), p);
  }
  const missing = heat(); missing.trigger.conditions = [{ type: 'min_shop_level' }];
  assertError(S.validateEvent(missing), 'trigger.conditions[0].value', /缺少/);
  const notArray = heat(); notArray.trigger.conditions = { type: 'min_shop_level', value: 2 };
  assertError(S.validateEvent(notArray), 'trigger.conditions', /数组/);

  // 重复条件不违反契约（未声明唯一性）
  const dup = heat(); dup.trigger.conditions = [{ type: 'min_shop_level', value: 2 }, { type: 'min_shop_level', value: 2 }];
  assert.equal(S.validateEvent(dup).ok, true);
});

/* ================================================================== *
 * 3. effects
 * ================================================================== */

test('effects：数量 1–8 与基础类型枚举', () => {
  const zero = heat(); zero.effects = [];
  assertError(S.validateEvent(zero), 'effects', /至少需要 1 条/);

  const nine = heat(); nine.effects = Array.from({ length: 9 }, () => ({ type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.1 }));
  assertError(S.validateEvent(nine), 'effects', /最多 8 条/);

  const eight = heat(); eight.effects = Array.from({ length: 8 }, () => ({ type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.1 }));
  assert.equal(S.validateEvent(eight).ok, true);

  const badType = heat(); badType.effects = [{ type: 'free_money', targetId: 'category_drinks', value: 2 }];
  assertError(S.validateEvent(badType), 'effects[0].type', /允许的效果类型/);
});

test('effects：6 种类型的 targetId 必须属于对应枚举', () => {
  const cases = [
    ['category_demand_multiplier', 'category_drinks', 1.3, 'category_drinks'],
    ['category_demand_multiplier', 'category_food_and_drinks', 1.3, 'category_food_and_drinks'],
    ['item_demand_multiplier', 'item_bottled_water', 1.2, 'item_chewing_gum'],
    ['category_price_acceptance_multiplier', 'category_stationery', 1.1, 'category_education_and_office'],
    ['customer_spawn_multiplier', 'shop_main', 1.5, 'shop_main'],
    ['shop_footfall_multiplier', 'shop_main', 0.65, 'shop_main'],
    ['supplier_availability', 'supplier_market', 0, 'supplier_market']
  ];
  for (const [type, targetGood, value, targetGood2] of cases) {
    const good = heat(); good.effects = [{ type, targetId: targetGood, value }];
    assert.equal(S.validateEvent(good).ok, true, type + ' 应接受 ' + targetGood);
    const good2 = heat(); good2.effects = [{ type, targetId: targetGood2, value }];
    assert.equal(S.validateEvent(good2).ok, true, type + ' 应接受 ' + targetGood2);
  }
  const wrong = [
    ['category_demand_multiplier', 'item_bottled_water'],
    ['category_demand_multiplier', 'shop_main'],
    ['item_demand_multiplier', 'category_drinks'],
    ['item_demand_multiplier', 'item_not_real'],
    ['customer_spawn_multiplier', 'supplier_market'],
    ['shop_footfall_multiplier', 'shop_other'],
    ['supplier_availability', 'shop_main']
  ];
  for (const [type, target] of wrong) {
    const e = heat(); e.effects = [{ type, targetId: target, value: type === 'supplier_availability' ? 0 : 1.2 }];
    assertError(S.validateEvent(e), 'effects[0].targetId');
  }
});

test('effects：倍率 0.01–5（含边界），供货只允许 0 或 1', () => {
  for (const bad of [0, 0.009, 5.0001, 6, -1, '1.2', null, NaN, Infinity]) {
    const e = heat(); e.effects = [{ type: 'category_demand_multiplier', targetId: 'category_drinks', value: bad }];
    assertError(S.validateEvent(e), 'effects[0].value');
  }
  for (const good of [0.01, 5]) {
    const e = heat(); e.effects = [{ type: 'category_demand_multiplier', targetId: 'category_drinks', value: good }];
    assert.equal(S.validateEvent(e).ok, true);
  }
  for (const bad of [0.5, 2, -1]) {
    const e = heat(); e.effects = [{ type: 'supplier_availability', targetId: 'supplier_market', value: bad }];
    assertError(S.validateEvent(e), 'effects[0].value', /0（停供）或 1/);
  }
  { const e = heat(); e.effects = [{ type: 'supplier_availability', targetId: 'supplier_market', value: null }]; assertError(S.validateEvent(e), 'effects[0].value', /必须为数字/); }
  { const e = heat(); e.effects = [{ type: 'supplier_availability', targetId: 'supplier_market', value: '1' }]; assertError(S.validateEvent(e), 'effects[0].value', /必须为数字/); }
  for (const good of [0, 1]) {
    const e = heat(); e.effects = [{ type: 'supplier_availability', targetId: 'supplier_market', value: good }];
    assert.equal(S.validateEvent(e).ok, true);
  }
});

test('effects：archetypeId 只允许出现在 customer_spawn_multiplier 且非空', () => {
  const good = sports();
  assert.equal(S.validateEvent(good).event.effects[0].archetypeId, 'customer_student');

  const noArch = sports();
  delete noArch.effects[0].archetypeId;
  assert.equal(S.validateEvent(noArch).ok, true);
  assert.equal('archetypeId' in S.validateEvent(noArch).event.effects[0], false, '省略 archetypeId 时输出不得包含该键');

  for (const bad of ['customer_teacher', '', 'Student', 123, null]) {
    const e = sports(); e.effects[0].archetypeId = bad;
    assertError(S.validateEvent(e), 'effects[0].archetypeId');
  }
  // 其他类型即使带合法原型 id 也不允许
  const others = [
    { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.2, archetypeId: 'customer_student' },
    { type: 'shop_footfall_multiplier', targetId: 'shop_main', value: 0.8, archetypeId: 'customer_student' },
    { type: 'supplier_availability', targetId: 'supplier_market', value: 0, archetypeId: 'customer_student' }
  ];
  for (const eff of others) {
    const e = heat(); e.effects = [eff];
    assertError(S.validateEvent(e), 'effects[0].archetypeId', /仅 customer_spawn_multiplier/);
  }
  // 整体生成概率（无 archetypeId）与分原型权重（有 archetypeId）都可
  const overall = heat(); overall.effects = [{ type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.2 }];
  const r = S.validateEvent(overall);
  assert.equal(r.ok, true);
  assert.deepEqual(r.event.effects[0], { type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.2 });
});

test('effects：字段缺失与未知字段', () => {
  const missTarget = heat(); missTarget.effects = [{ type: 'category_demand_multiplier', value: 1.2 }];
  assertError(S.validateEvent(missTarget), 'effects[0].targetId', /缺少/);
  const missValue = heat(); missValue.effects = [{ type: 'category_demand_multiplier', targetId: 'category_drinks' }];
  assertError(S.validateEvent(missValue), 'effects[0].value', /缺少/);
  const missType = heat(); missType.effects = [{ targetId: 'category_drinks', value: 1.2 }];
  assertError(S.validateEvent(missType), 'effects[0].type', /缺少/);
  const extra = heat(); extra.effects = [{ type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.2, enabled: true }];
  assertError(S.validateEvent(extra), 'effects[0].enabled', /未知字段/);
  const notObj = heat(); notObj.effects = ['x'];
  assertError(S.validateEvent(notObj), 'effects[0]');
  const notArr = heat(); notArr.effects = { type: 'supplier_availability', targetId: 'supplier_market', value: 0 };
  assertError(S.validateEvent(notArr), 'effects', /数组/);
});

/* ================================================================== *
 * 4. 内容包 / 导入形态
 * ================================================================== */

test('validatePack：包字段、版本、未知字段、重复 eventId', () => {
  const samples = S.getSamples();
  const pack = S.buildPack('1.0.0', samples);
  assert.equal(S.validatePack(pack).ok, true);
  assert.deepEqual(Object.keys(pack), ['schemaVersion', 'packVersion', 'events']);

  for (const bad of ['1.0', 'v1.0.0', '1.0.0.0', '1.0.-1', '', 100, null, ' 1.0.0']) {
    assertError(S.validatePack({ schemaVersion: 1, packVersion: bad, events: samples }), 'packVersion');
  }
  assert.equal(S.validatePack({ schemaVersion: 1, packVersion: '10.20.30', events: samples }).ok, true);
  assertError(S.validatePack({ schemaVersion: 2, packVersion: '1.0.0', events: samples }), 'schemaVersion');
  assertError(S.validatePack({ schemaVersion: 1, packVersion: '1.0.0', events: samples, author: 'me' }), 'author', /未知字段/);
  assertError(S.validatePack({ schemaVersion: 1, packVersion: '1.0.0', events: 'nope' }), 'events');
  assert.equal(S.validatePack({ schemaVersion: 1, packVersion: '1.0.0' }).ok, false);
  // 允许空包（契约未限定最少事件数；导入流程会单独提示）
  assert.equal(S.validatePack({ schemaVersion: 1, packVersion: '1.0.0', events: [] }).ok, true);

  const dup = S.getSamples();
  dup[2].eventId = dup[0].eventId;
  const r = S.validatePack(S.buildPack('1.0.0', dup));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.path === 'events[2].eventId' && /重复/.test(e.message)));
  assert.ok(r.errors.some((e) => e.path === 'events[0].eventId' || /重复/.test(e.message)));
});

test('validatePack：错误路径带 events[i] 前缀', () => {
  const samples = S.getSamples();
  samples[1].effects[0].targetId = 'item_bogus';
  const r = S.validatePack(S.buildPack('1.0.0', samples));
  assert.equal(r.ok, false);
  assertError(r, 'events[1].effects[0].targetId');
  const r2 = S.validatePack(S.buildPack('1.0.0', samples));
  assert.deepEqual(Object.keys(r2), ['ok', 'errors', 'pack']);
});

test('validateImportPayload：三种形态识别 + 数组重复 + 空内容', () => {
  const samples = S.getSamples();

  const single = S.validateImportPayload(clone(samples[0]));
  assert.equal(single.ok, true);
  assert.equal(single.kind, 'event');
  assert.equal(single.events.length, 1);
  assert.equal(single.events[0].eventId, 'event_summer_heat_001');

  const arr = S.validateImportPayload(clone(samples));
  assert.equal(arr.ok, true);
  assert.equal(arr.kind, 'events');
  assert.equal(arr.events.length, 3);

  const pack = S.validateImportPayload(S.buildPack('2.3.4', clone(samples)));
  assert.equal(pack.ok, true);
  assert.equal(pack.kind, 'pack');
  assert.equal(pack.packVersion, '2.3.4');
  assert.equal(pack.events.length, 3);

  const dupArr = clone(samples);
  dupArr[1].eventId = dupArr[0].eventId;
  const dupRes = S.validateImportPayload(dupArr);
  assert.equal(dupRes.ok, false);
  assert.ok(dupRes.errors.some((e) => e.path === '[1].eventId' && /重复/.test(e.message)));

  assert.equal(S.validateImportPayload([]).ok, false);
  assert.match(S.validateImportPayload([]).errors[0].message, /为空/);
  assert.equal(S.validateImportPayload(S.buildPack('1.0.0', [])).ok, false, '空包不可导入');
  assert.equal(S.validateImportPayload(null).ok, false);
  assert.equal(S.validateImportPayload('x').ok, false);
  assert.equal(S.validateImportPayload({ foo: 1 }).ok, false);
  assert.match(S.validateImportPayload({ foo: 1 }).errors[0].message, /无法识别/);
  assert.equal(S.validateImportPayload({ schemaVersion: 1, packVersion: '1.0.0', events: [samples[0]], extra: 1 }).ok, false);
});

test('parseImportText：语法错误可读；合法 JSON 正常校验', () => {
  const empty = S.parseImportText('   ');
  assert.equal(empty.ok, false);
  assert.match(empty.errors[0].message, /请输入/);

  const bad = S.parseImportText('{ "schemaVersion": 1, ');
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].path, '$');
  assert.match(bad.errors[0].message, /JSON 语法错误/);
  assert.ok(bad.errors[0].message.length < 160, '语法错误信息不应堆砌解析器堆栈');

  const bad2 = S.parseImportText('{foo: 1}');
  assert.match(bad2.errors[0].message, /JSON 语法错误/);

  const good = S.parseImportText(JSON.stringify(S.getSamples()[0], null, 2));
  assert.equal(good.ok, true);
  assert.equal(good.kind, 'event');

  const unknown = clone(S.getSamples()[0]);
  unknown.foo = 'bar';
  const r = S.parseImportText(JSON.stringify(unknown));
  assert.equal(r.ok, false);
  assertError(r, 'foo', /未知字段/);
});

/* ================================================================== *
 * 5. 草稿转换与表单校验
 * ================================================================== */

test('eventToDraft / draftToEvent：三个示例往返一致', () => {
  for (const e of S.getSamples()) {
    const draft = S.eventToDraft(e);
    assert.equal(S.isDraftShape(draft), true);
    const back = S.draftToEvent(draft);
    assert.equal(back.ok, true, JSON.stringify(back.errors));
    assert.deepEqual(back.event, e);
    assert.deepEqual(Object.keys(draft), [
      'eventId', 'name', 'category', 'description', 'priority', 'durationMinutes', 'cooldownDays',
      'tagsText', 'icon', 'background', 'triggerType', 'season', 'dayStart', 'dayEnd', 'startTime',
      'chanceBps', 'checkIntervalMinutes', 'conditions', 'effects'
    ]);
  }
});

test('random 事件往返与未启用分支的脏值隔离', () => {
  const e = makeRandom();
  const r = S.validateEvent(e);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const draft = S.eventToDraft(r.event);
  assert.equal(draft.triggerType, 'random');
  assert.equal(draft.chanceBps, '1500');
  assert.equal(draft.checkIntervalMinutes, '60');
  assert.equal(draft.dayStart, '1');
  assert.equal(draft.dayEnd, '2');
  assert.equal(draft.startTime, '08:00');
  // 切到 random 后，scheduled 分支的脏值不应影响校验
  draft.startTime = 'garbage';
  draft.dayStart = '';
  draft.dayEnd = '999';
  draft.season = 'no-season';
  const back = S.draftToEvent(draft);
  assert.equal(back.ok, true, JSON.stringify(back.errors));
  assert.deepEqual(back.event, r.event);
  // 切回 scheduled 后，random 分支的脏值不应影响校验
  const draft2 = S.eventToDraft(r.event);
  draft2.triggerType = 'scheduled';
  draft2.chanceBps = 'garbage';
  draft2.checkIntervalMinutes = '';
  const back2 = S.draftToEvent(draft2);
  assert.equal(back2.ok, true, JSON.stringify(back2.errors));
  assert.equal(back2.event.trigger.type, 'scheduled');
  assert.equal(back2.event.trigger.season, 'spring');
});

test('草稿空值/非数字：中文错误且带路径', () => {
  const d = S.eventToDraft(heat());
  d.priority = '';
  d.durationMinutes = 'abc';
  d.cooldownDays = '1.5';
  const r = S.draftToEvent(d);
  assert.equal(r.ok, false);
  assert.equal(r.event, null);
  assertError(r, 'priority', /必填/);
  assertError(r, 'durationMinutes', /整数/);
  assertError(r, 'cooldownDays', /整数/);

  const d2 = S.eventToDraft(heat());
  d2.dayStart = '0'; d2.dayEnd = '4';
  const r2 = S.draftToEvent(d2);
  assert.equal(r2.ok, false);
  assertError(r2, 'trigger.dayRange', /1 ≤ 起始日/);

  const d3 = S.eventToDraft(heat());
  d3.startTime = '25:00';
  const r3 = S.draftToEvent(d3);
  assert.equal(r3.ok, false);
  assertError(r3, 'trigger.startMinuteOfDay', /时刻/);

  const d4 = S.eventToDraft(heat());
  d4.effects[0].value = '';
  const r4 = S.draftToEvent(d4);
  assert.equal(r4.ok, false);
  assertError(r4, 'effects[0].value', /必填/);

  const d5 = S.eventToDraft(heat());
  d5.eventId = '';
  d5.name = '';
  const r5 = S.draftToEvent(d5);
  assert.equal(r5.ok, false);
  assertError(r5, 'eventId');
  assertError(r5, 'name');
});

test('草稿 tags：逗号解析、去空、重复与非法标签报错', () => {
  const d = S.eventToDraft(heat());
  d.tagsText = 'summer, weather，market,';
  let r = S.draftToEvent(d);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.event.tags, ['summer', 'weather', 'market']);

  d.tagsText = 'summer, Summer';
  r = S.draftToEvent(d);
  assert.equal(r.ok, false);
  assertError(r, 'tags[1]', /a-z0-9_/);

  d.tagsText = 'summer, summer';
  r = S.draftToEvent(d);
  assertError(r, 'tags[1]', /重复/);

  d.tagsText = 'a,b,c,d,e,f,g,h,i,j,k';
  r = S.draftToEvent(d);
  assertError(r, 'tags', /最多 10/);
});

test('草稿 visuals：全空不输出；icon/background 任一非法均报错', () => {
  const d = S.eventToDraft(heat());
  d.icon = ''; d.background = '';
  let r = S.draftToEvent(d);
  assert.equal(r.ok, true);
  assert.equal('visuals' in r.event, false);

  const d2 = S.eventToDraft(rain());
  d2.background = 'event_rain_bg';
  r = S.draftToEvent(d2);
  assert.equal(r.ok, true);
  assert.deepEqual(r.event.visuals, { icon: 'icon_event_rain', background: 'event_rain_bg' });

  d2.background = 'Bad-BG';
  r = S.draftToEvent(d2);
  assert.equal(r.ok, false);
  assertError(r, 'visuals.background');

  d2.background = '';
  d2.icon = 'x';
  r = S.draftToEvent(d2);
  assert.equal(r.ok, false);
  assertError(r, 'visuals.icon');
});

test('草稿 random 数值：chanceBps / checkIntervalMinutes 转换与校验', () => {
  const d = S.eventToDraft(makeRandom());
  d.chanceBps = '0';
  let r = S.draftToEvent(d);
  assertError(r, 'trigger.chanceBps', /1–10000/);
  d.chanceBps = 'abc';
  r = S.draftToEvent(d);
  assertError(r, 'trigger.chanceBps', /整数/);
  d.chanceBps = '1500';
  d.checkIntervalMinutes = '4';
  r = S.draftToEvent(d);
  assertError(r, 'trigger.checkIntervalMinutes', /5–1440/);
  d.checkIntervalMinutes = '60';
  d.conditions = [{ type: 'min_shop_level', value: '' }];
  r = S.draftToEvent(d);
  assertError(r, 'trigger.conditions[0].value', /必填/);
  d.conditions = [{ type: 'min_shop_level', value: '0' }];
  r = S.draftToEvent(d);
  assertError(r, 'trigger.conditions[0].value', /≥ 1/);
});

test('草稿 effects：supplier 0/1、archetype 切换与 target 校验', () => {
  const d = S.eventToDraft(heat());
  d.effects = [{ type: 'supplier_availability', targetId: 'supplier_market', value: '0.5', archetypeId: '' }];
  let r = S.draftToEvent(d);
  assertError(r, 'effects[0].value', /0（停供）或 1/);
  d.effects[0].value = '0';
  r = S.draftToEvent(d);
  assert.equal(r.ok, true);
  assert.deepEqual(r.event.effects, [{ type: 'supplier_availability', targetId: 'supplier_market', value: 0 }]);

  d.effects = [{ type: 'category_demand_multiplier', targetId: 'shop_main', value: '1.2', archetypeId: '' }];
  r = S.draftToEvent(d);
  assertError(r, 'effects[0].targetId');

  d.effects = [{ type: 'customer_spawn_multiplier', targetId: 'shop_main', value: '1.5', archetypeId: 'customer_student' }];
  r = S.draftToEvent(d);
  assert.equal(r.ok, true);
  assert.equal(r.event.effects[0].archetypeId, 'customer_student');

  d.effects[0].archetypeId = '';
  r = S.draftToEvent(d);
  assert.equal(r.ok, true);
  assert.equal('archetypeId' in r.event.effects[0], false, '空 archetypeId 不应输出');

  d.effects[0].archetypeId = 'customer_alien';
  r = S.draftToEvent(d);
  assertError(r, 'effects[0].archetypeId');
});

test('createEmptyDraft：默认值合法（可立即通过校验）', () => {
  const d = S.createEmptyDraft({ eventId: S.generateEventId('新事件', 'market', []) });
  assert.equal(d.eventId, 'event_market_001');
  assert.equal(S.isDraftShape(d), true);
  const r = S.draftToEvent(d);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.event.trigger.type, 'scheduled');
  assert.equal(r.event.effects.length, 1);
});

/* ================================================================== *
 * 6. ID、版本、文件名
 * ================================================================== */

test('generateEventId：ASCII slug / 中文回退 / 冲突规避 / 长度', () => {
  assert.equal(S.generateEventId('Summer Night Market', 'market', []), 'event_summer_night_market');
  assert.equal(S.generateEventId('Summer Night Market', 'market', ['event_summer_night_market']), 'event_summer_night_market_2');
  assert.equal(S.generateEventId('持续高温', 'weather', []), 'event_weather_001');
  assert.equal(S.generateEventId('持续高温', 'weather', ['event_weather_001']), 'event_weather_002');
  assert.equal(S.generateEventId('持续高温', 'weather', ['event_weather_001', 'event_weather_002']), 'event_weather_003');
  assert.equal(S.generateEventId('2026 促销', 'festival', []), 'event_festival_001');
  assert.equal(S.generateEventId('!!!', 'npc', []), 'event_npc_001');
  for (const c of S.EVENT_CATEGORY_IDS) {
    const id = S.generateEventId('测试', c, []);
    assert.match(id, S.EVENT_ID_RE);
    assert.ok(id.startsWith('event_' + c + '_'));
  }
  const longName = 'A very very very very very very very very very very very very very long event name';
  const longId = S.generateEventId(longName, 'town', []);
  assert.match(longId, S.EVENT_ID_RE);
  assert.ok(longId.length <= 64);
  // 已存在同一长 base 时继续唯一
  const second = S.generateEventId(longName, 'town', [longId]);
  assert.notEqual(second, longId);
  assert.match(second, S.EVENT_ID_RE);
  // 数字开头不会产生非法 id
  assert.match(S.generateEventId('123 abc', 'town', []), S.EVENT_ID_RE);
});

test('nextCopyId / makeCopyName：_copy、_copy2、长度上限与名称 40 字上限', () => {
  assert.equal(S.nextCopyId('event_summer_heat_001', []), 'event_summer_heat_001_copy');
  assert.equal(S.nextCopyId('event_summer_heat_001', ['event_summer_heat_001_copy']), 'event_summer_heat_001_copy2');
  const base = 'a' + 'x'.repeat(63); // 64 chars
  const copy = S.nextCopyId(base, [base]);
  assert.match(copy, S.EVENT_ID_RE);
  assert.ok(copy.length <= 64);
  assert.ok(copy.endsWith('_copy'));

  assert.equal(S.makeCopyName('持续高温'), '持续高温（副本）');
  const longName = '字'.repeat(40);
  const n = S.makeCopyName(longName);
  assert.equal([...n].length, 40);
  assert.ok(n.endsWith('（副本）'));
  assert.equal(S.makeCopyName('a'), 'a（副本）');
});

test('packVersion 校验 / 递增 / 导出文件名', () => {
  assert.equal(S.isValidPackVersion('1.0.0'), true);
  assert.equal(S.isValidPackVersion('01.10.999'), true);
  assert.equal(S.isValidPackVersion('1.0'), false);
  assert.equal(S.isValidPackVersion('v1.0.0'), false);
  assert.equal(S.bumpPatch('1.0.0'), '1.0.1');
  assert.equal(S.bumpPatch('2.9.99'), '2.9.100');
  assert.equal(S.bumpPatch('01.02.03'), '01.02.4');
  assert.equal(S.bumpPatch('bad'), null);
  const date = new Date(2026, 11, 23, 12, 0, 0);
  assert.equal(S.buildExportFileName('pack', null, date), 'town-shop-events-ping-20261223.json');
  assert.equal(S.buildExportFileName('event', 'event_summer_heat_001', date), 'town-shop-event-event_summer_heat_001-20261223.json');
});

/* ================================================================== *
 * 7. 时间、条件、聚合
 * ================================================================== */

test('时钟：四季 × 28 日 / 年份回绕 / 分钟换算', () => {
  assert.equal(S.absMinuteFromClock('spring', 1, 0), 0);
  assert.equal(S.absMinuteFromClock('summer', 1, 480), 28 * 1440 + 480);
  assert.equal(S.absMinuteFromClock('winter', 28, 1439), 161279);
  const c = S.clockFromAbsMinute(161279);
  assert.equal(c.year, 1); assert.equal(c.season, 'winter'); assert.equal(c.day, 28); assert.equal(c.timeLabel, '23:59');
  const nxt = S.clockFromAbsMinute(161280);
  assert.equal(nxt.year, 2); assert.equal(nxt.season, 'spring'); assert.equal(nxt.day, 1);
  assert.match(nxt.label, /第2年 · 春季 第1日 00:00/);
  assert.equal(S.clockFromAbsMinute(0).label, '春季 第1日 00:00');
  assert.equal(S.minuteToTime(480), '08:00');
  assert.equal(S.minuteToTime(0), '00:00');
  assert.equal(S.minuteToTime(1439), '23:59');
  assert.equal(S.minuteToTime(1440), '');
  assert.equal(S.timeToMinute('08:00'), 480);
  assert.equal(S.timeToMinute('8:05'), 485);
  assert.equal(S.timeToMinute('08:00:00'), 480);
  assert.equal(S.timeToMinute('24:00'), null);
  assert.equal(S.timeToMinute('08:60'), null);
  assert.equal(S.timeToMinute(''), null);
});

test('duration 人性化：分钟/小时/天', () => {
  assert.equal(S.formatDurationBreakdown(4320), '4320 分钟 = 72 小时 = 3 天');
  assert.equal(S.formatDurationBreakdown(720), '720 分钟 = 12 小时 ≈ 0.5 天');
  assert.equal(S.formatDurationBreakdown(90), '90 分钟 ≈ 1.5 小时 ≈ 0.0625 天');
  assert.equal(S.formatDurationBreakdown(1), '1 分钟 ≈ 0.0167 小时 ≈ 0.0007 天');
  assert.equal(S.formatDurationShort(4320), '3 天');
  assert.equal(S.formatDurationShort(2880), '2 天');
  assert.equal(S.formatDurationShort(720), '12 小时');
  assert.equal(S.formatDurationShort(90), '1 小时 30 分钟');
  assert.equal(S.formatDurationShort(45), '45 分钟');
  assert.equal(S.formatDurationShort(1440), '1 天');
  assert.equal(S.formatDurationShort(1500), '1 天 1 小时');
  assert.equal(S.formatDurationBreakdown(0), '');
});

test('getScheduledWindow：示例窗口与跨年', () => {
  const h = S.getScheduledWindow(heat());
  assert.equal(h.startClock.label, '夏季 第1日 08:00');
  assert.equal(h.endClock.label, '夏季 第4日 08:00');
  assert.equal(h.latestStartClock.label, '夏季 第3日 08:00');
  assert.equal(h.endAbs - h.startAbs, 4320);
  const r = S.getScheduledWindow(rain());
  assert.equal(r.startClock.label, '春季 第8日 08:00');
  assert.equal(r.endClock.label, '春季 第10日 08:00');
  assert.equal(r.latestStartClock.label, '春季 第10日 08:00');
  const s = S.getScheduledWindow(sports());
  assert.equal(s.startClock.label, '春季 第5日 08:00');
  assert.equal(s.endClock.label, '春季 第5日 20:00');
  assert.equal(s.latestStartClock.label, '春季 第5日 08:00');
  // 跨年
  const e = heat();
  e.trigger.season = 'winter'; e.trigger.dayRange = [28, 28]; e.trigger.startMinuteOfDay = 1200; e.durationMinutes = 720;
  const w = S.getScheduledWindow(e);
  assert.match(w.endClock.label, /第2年 · 春季 第1日 08:00/);
  assert.equal(S.getScheduledWindow(makeRandom()), null);
});

test('conditions 描述、判定与 suggestContext', () => {
  assert.equal(S.describeCondition({ type: 'min_completed_orders', value: 20 }), '累计完成订单数 ≥ 20 单');
  assert.equal(S.describeCondition({ type: 'min_shop_level', value: 3 }), '小店等级 ≥ 3 级');
  assert.equal(S.describeCondition({ type: 'min_wallet_cents', value: 2000 }), '钱包余额 ≥ 2000 分（¥20.00）');
  assert.equal(S.describeCondition({ type: 'max_wallet_cents', value: 0 }), '钱包余额 ≤ 0 分（¥0.00）');

  const all = [
    { type: 'min_completed_orders', value: 10 },
    { type: 'min_shop_level', value: 2 },
    { type: 'min_wallet_cents', value: 500 },
    { type: 'max_wallet_cents', value: 5000 }
  ];
  assert.equal(S.evaluateConditions(all, { completedOrders: 10, shopLevel: 2, walletCents: 500 }).ok, true);
  assert.equal(S.evaluateConditions([], { completedOrders: 0, shopLevel: 1, walletCents: 0 }).ok, true);
  let res = S.evaluateConditions(all, { completedOrders: 0, shopLevel: 1, walletCents: 0 });
  assert.equal(res.ok, false);
  assert.equal(res.failures.length, 3);
  assert.match(res.failures[0].message, /累计完成订单数需 ≥ 10/);
  res = S.evaluateConditions([{ type: 'max_wallet_cents', value: 100 }], { completedOrders: 0, shopLevel: 1, walletCents: 101 });
  assert.equal(res.ok, false);
  assert.match(res.failures[0].message, /≤ 100 分/);

  const sug = S.suggestContext(all);
  assert.equal(sug.ok, true);
  assert.deepEqual(sug.context, { completedOrders: 10, shopLevel: 2, walletCents: 500 });
  assert.equal(S.evaluateConditions(all, sug.context).ok, true);
  const conflict = S.suggestContext([{ type: 'min_wallet_cents', value: 500 }, { type: 'max_wallet_cents', value: 100 }]);
  assert.equal(conflict.ok, false);
  assert.match(conflict.reason, /冲突/);
});

test('aggregateEffects：基线、同 target 相乘、供货任一 0 停供、原型 vs 整体', () => {
  const base = S.aggregateEffects([]);
  assert.equal(base.categoryDemandBps.category_drinks, 10000);
  assert.equal(base.categoryDemandBps.category_food_and_drinks, 10000);
  assert.equal(base.itemDemandBps.item_boxed_milk, 10000);
  assert.equal(base.priceAcceptanceBps.category_snacks, 10000);
  assert.equal(base.spawnProbabilityMultiplier, 1);
  assert.equal(base.spawnArchetypeWeights.customer_student, 1);
  assert.equal(base.footfallMultiplier, 1);
  assert.equal(base.supplierAvailability.supplier_market, 1);

  const a = {
    effects: [
      { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.3 },
      { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.25 },
      { type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.5, archetypeId: 'customer_student' },
      { type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.2 },
      { type: 'supplier_availability', targetId: 'supplier_market', value: 0 }
    ]
  };
  const b = {
    effects: [
      { type: 'supplier_availability', targetId: 'supplier_market', value: 1 },
      { type: 'shop_footfall_multiplier', targetId: 'shop_main', value: 0.65 },
      { type: 'shop_footfall_multiplier', targetId: 'shop_main', value: 0.5 },
      { type: 'category_price_acceptance_multiplier', targetId: 'category_drinks', value: 1.1 },
      { type: 'item_demand_multiplier', targetId: 'item_bottled_water', value: 1.4 }
    ]
  };
  const state = S.aggregateEffects([a, b]);
  assert.equal(state.categoryDemandBps.category_drinks, 16250);
  assert.equal(state.categoryDemandBps.category_snacks, 10000, '未命中分类保持基线');
  assert.equal(state.spawnArchetypeWeights.customer_student, 1.5);
  assert.equal(state.spawnProbabilityMultiplier, 1.2, '无 archetype 才作用于整体');
  assert.equal(state.supplierAvailability.supplier_market, 0, '任一 0 即停供，后续 1 不能恢复');
  assert.equal(state.footfallMultiplier, 0.325);
  assert.equal(state.priceAcceptanceBps.category_drinks, 11000);
  assert.equal(state.itemDemandBps.item_bottled_water, 14000);
  assert.equal(state.categoryDemandBps.category_drinks, 16250, 'item 倍率不混入 category');

  const onlyOne = S.aggregateEffects([{ effects: [{ type: 'supplier_availability', targetId: 'supplier_market', value: 1 }] }]);
  assert.equal(onlyOne.supplierAvailability.supplier_market, 1);

  const changes = S.diffEffective(base, state);
  const drink = changes.find((c) => c.key === 'categoryDemandBps.category_drinks');
  assert.equal(drink.value, 16250);
  assert.equal(drink.unit, 'bps');
  assert.equal(S.changeShortText(drink), '饮料需求 ×1.625');
  assert.equal(S.changeValueText(drink), '16250 bps');
  assert.equal(S.changeBaselineText(drink), '10000 bps');
  const student = changes.find((c) => c.key === 'spawnArchetypeWeights.customer_student');
  assert.equal(S.changeShortText(student), '学生生成权重 ×1.50');
  const supply = changes.find((c) => c.key === 'supplierAvailability.supplier_market');
  assert.equal(S.changeShortText(supply), '农贸市场批发商供货 停供');
  assert.equal(S.changeValueText(supply), '停供');
  assert.equal(S.changeBaselineText(supply), '正常供货');
  assert.equal(S.diffEffective(base, base).length, 0);
});

test('describeEffect：6 种类型都有人性化文案', () => {
  const cases = [
    [{ type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.3 }, /饮料分类需求/, '×1.30'],
    [{ type: 'item_demand_multiplier', targetId: 'item_bottled_water', value: 1.2 }, /瓶装矿泉水单品需求/, '×1.20'],
    [{ type: 'category_price_acceptance_multiplier', targetId: 'category_snacks', value: 1.1 }, /零食价格接受度/, '×1.10'],
    [{ type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.5 }, /整体顾客生成概率/, '×1.50'],
    [{ type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.5, archetypeId: 'customer_student' }, /学生顾客生成权重/, '×1.50'],
    [{ type: 'shop_footfall_multiplier', targetId: 'shop_main', value: 0.65 }, /小店客流/, '×0.65'],
    [{ type: 'supplier_availability', targetId: 'supplier_market', value: 0 }, /农贸市场批发商供货/, '停供'],
    [{ type: 'supplier_availability', targetId: 'supplier_market', value: 1 }, /农贸市场批发商供货/, '正常供货']
  ];
  for (const [eff, titleRe, valueText] of cases) {
    const d = S.describeEffect(eff);
    assert.match(d.title, titleRe);
    assert.equal(d.valueText, valueText);
    assert.ok(d.detail.includes(eff.type));
  }
  assert.equal(S.describeEffect({ type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.3 }).short, '饮料需求');
});

/* ================================================================== *
 * 8. 叠加 / 冲突预览
 * ================================================================== */

test('computeStackPreview：三个示例互不重叠；随机事件只给规则提示', () => {
  const samples = S.getSamples();
  for (const e of samples) {
    const res = S.computeStackPreview(e, samples);
    assert.equal(res.mode, 'scheduled');
    assert.equal(res.hasOverlap, false);
    assert.equal(res.overlapping.length, 0);
    assert.equal(res.supplierStopped, false);
    assert.ok(res.changes.length >= 1);
    assert.equal(res.referenceAbs, S.getScheduledWindow(e).startAbs);
    assert.equal(res.changes.every((c) => c.alone === c.value), true, '无叠加时 combined == alone');
  }
  const rnd = S.validateEvent(makeRandom()).event;
  const res = S.computeStackPreview(rnd, samples.concat([rnd]));
  assert.equal(res.mode, 'random');
  assert.equal(res.ruleOnly, true);
  assert.equal(res.hasOverlap, false);
  assert.equal(res.aloneSupplierStopped, false);
});

test('computeStackPreview：定时重叠 → 倍率相乘 + 供货任一 0 停供', () => {
  const samples = S.getSamples();
  const heatEv = samples[0];
  const other = heat();
  other.eventId = 'event_summer_supply_cut_001';
  other.name = '批发市场歇业';
  other.trigger.dayRange = [2, 4];
  other.durationMinutes = 2880; // 第2日 08:00 → 第4日 08:00，与高温 [第1日 08:00, 第4日 08:00) 重叠
  other.effects = [
    { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.2 },
    { type: 'supplier_availability', targetId: 'supplier_market', value: 0 }
  ];
  const all = samples.concat([other]);
  const res = S.computeStackPreview(heatEv, all);
  assert.equal(res.mode, 'scheduled');
  assert.equal(res.hasOverlap, true);
  assert.deepEqual(res.overlapping.map((o) => o.eventId), ['event_summer_supply_cut_001']);
  assert.equal(res.referenceAbs, S.absMinuteFromClock('summer', 2, 480));
  assert.match(res.referenceClock.label, /夏季 第2日 08:00/);
  assert.equal(res.supplierStopped, true);
  assert.equal(res.aloneSupplierStopped, false);
  const drink = res.changes.find((c) => c.key === 'categoryDemandBps.category_drinks');
  assert.equal(drink.baseline, 10000);
  assert.equal(drink.alone, 13000);
  assert.equal(drink.value, 15600);
  assert.equal(drink.factor, 1.56);
  const supply = res.changes.find((c) => c.key === 'supplierAvailability.supplier_market');
  assert.equal(supply.baseline, 1);
  assert.equal(supply.alone, 1);
  assert.equal(supply.value, 0);

  // 从其它事件视角看结果一致
  const res2 = S.computeStackPreview(other, all);
  assert.equal(res2.hasOverlap, true);
  assert.equal(res2.overlapping[0].eventId, heatEv.eventId);
  assert.equal(res2.supplierStopped, true);
  assert.equal(res2.changes.find((c) => c.key === 'categoryDemandBps.category_drinks').alone, 12000);
  assert.equal(res2.changes.find((c) => c.key === 'categoryDemandBps.category_drinks').value, 15600);

  // 同一事件内的重复 target 也相乘
  const doubled = heat();
  doubled.effects = [
    { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.3 },
    { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.25 }
  ];
  const alone = S.computeStackPreview(doubled, [doubled]);
  assert.equal(alone.changes[0].value, 16250);
  assert.equal(alone.changes[0].alone, 16250);
});

test('computeStackPreview：完全不相交/仅边缘相接不算重叠；跨季也按绝对分钟计算', () => {
  const a = heat(); // 夏季 1–4 日
  const b = heat();
  b.eventId = 'event_summer_tail_001'; b.name = '高温尾声';
  b.trigger.dayRange = [4, 4]; b.durationMinutes = 60; // 第4日 08:00 开始：与高温的 end 相接不相交
  const samples = [a, b];
  let res = S.computeStackPreview(a, samples);
  assert.equal(res.hasOverlap, false);
  res = S.computeStackPreview(b, samples);
  assert.equal(res.hasOverlap, false);
  // 与春季运动会同时段的另一个春季事件应重叠
  const sportsEv = sports();
  const c = sports();
  c.eventId = 'event_school_books_001'; c.name = '开学书市';
  c.trigger.dayRange = [5, 5]; c.trigger.startMinuteOfDay = 600; c.durationMinutes = 60;
  c.effects = [{ type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.2, archetypeId: 'customer_student' }];
  const all = S.getSamples().concat([c]);
  res = S.computeStackPreview(sportsEv, all);
  assert.equal(res.hasOverlap, true);
  assert.equal(res.referenceClock.label, '春季 第5日 10:00');
  const stu = res.changes.find((x) => x.key === 'spawnArchetypeWeights.customer_student');
  assert.equal(stu.alone, 1.5);
  assert.equal(stu.value, 1.8);
  assert.equal(stu.factor, 1.8);
});

test('computeStackPreview：随机事件自身可停供 → aloneSupplierStopped', () => {
  const rnd = makeRandom();
  rnd.effects = [{ type: 'supplier_availability', targetId: 'supplier_market', value: 0 }];
  const r = S.validateEvent(rnd).event;
  const res = S.computeStackPreview(r, [r]);
  assert.equal(res.mode, 'random');
  assert.equal(res.aloneSupplierStopped, true);
  assert.equal(res.supplierStopped, true);
});

/* ================================================================== *
 * 9. 隔离模拟：三个示例
 * ================================================================== */

test('隔离模拟 · 持续高温：夏季第1日 08:00 触发，饮料需求 ×1.30（13000 bps），三天后（第4日 08:00）恢复', () => {
  const ev = heat();
  const sim = S.simulateEvent(ev, {});
  assert.equal(sim.ok, true, JSON.stringify(sim.errors));
  const r = sim.result;
  assert.equal(r.params.simStartClock.label, '夏季 第1日 08:00');
  assert.equal(r.params.minuteOfDay, 480);
  assert.equal(r.stepMinutes, 60);
  assert.equal(r.points.length, 97, '0..duration+24h 按 60 分钟 = 97 个采样点');
  assert.equal(r.points[0].active, true);
  assert.equal(r.points[0].absMinute, S.absMinuteFromClock('summer', 1, 480));
  assert.match(r.points[0].logs.join('|'), /触发/);
  assert.equal(r.points[r.points.length - 1].active, false);
  assert.equal(r.points[r.points.length - 1].absMinute, S.absMinuteFromClock('summer', 5, 480));

  const endRow = r.points.find((p) => p.absMinute === S.absMinuteFromClock('summer', 4, 480));
  assert.equal(endRow.active, false);
  assert.match(endRow.logs.join('|'), /结束/);
  assert.match(endRow.logs.join('|'), /恢复基线/);
  const beforeEnd = r.points.find((p) => p.absMinute === S.absMinuteFromClock('summer', 4, 420));
  assert.equal(beforeEnd.active, true);
  assert.equal(r.points.filter((p) => p.active).length, 72, '72 个整点采样点在生效期内');
  assert.equal(r.summary.activePoints, 72);

  assert.equal(r.changes.length, 1);
  const c = r.changes[0];
  assert.equal(c.key, 'categoryDemandBps.category_drinks');
  assert.equal(c.baseline, 10000);
  assert.equal(c.value, 13000);
  assert.equal(c.factor, 1.3);
  assert.equal(r.activeState.categoryDemandBps.category_drinks, 13000);
  assert.equal(r.activeState.footfallMultiplier, 1);
  assert.equal(r.baseline.categoryDemandBps.category_drinks, 10000);
  const last = r.points[r.points.length - 1];
  assert.deepEqual(last.changes, []);
  assert.equal(r.windows.length, 1);
  assert.equal(r.windows[0].startClock.label, '夏季 第1日 08:00');
  assert.equal(r.windows[0].endClock.label, '夏季 第4日 08:00');
  assert.equal(r.windows[0].source, 'scheduled');
  assert.equal(r.logs.length, 2);
  assert.equal(r.logs[0].kind, 'trigger');
  assert.equal(r.logs[1].kind, 'end');
  assert.match(r.headline.join(''), /饮料需求 ×1\.30/);
  assert.match(r.headline.join(''), /夏季 第4日 08:00 结束 → 恢复基线/);
  assert.equal(r.summary.outcome, 'triggered');
  assert.equal(r.summary.triggerCount, 1);
  assert.equal(r.checks.summary.rolled, 0, '定时事件不掷骰');
  assert.equal(r.params.seed, S.DEFAULT_SEED);
});

test('隔离模拟 · 连续阴雨：春季第8日 08:00 → 第10日 08:00，客流 ×0.65 后恢复', () => {
  const r = S.simulateEvent(rain(), {}).result;
  assert.equal(r.params.simStartClock.label, '春季 第8日 08:00');
  assert.equal(r.points.length, 73);
  assert.equal(r.points[0].active, true);
  assert.equal(r.points[r.points.length - 1].absMinute, S.absMinuteFromClock('spring', 11, 480));
  assert.equal(r.points[r.points.length - 1].active, false);
  const endRow = r.points.find((p) => p.absMinute === S.absMinuteFromClock('spring', 10, 480));
  assert.equal(endRow.active, false);
  assert.match(endRow.logs.join('|'), /结束/);
  assert.equal(r.changes.length, 1);
  const c = r.changes[0];
  assert.equal(c.key, 'footfallMultiplier');
  assert.equal(c.baseline, 1);
  assert.equal(c.value, 0.65);
  assert.equal(c.unit, 'multiplier');
  assert.equal(r.activeState.shopFootfallMultiplier, undefined);
  assert.equal(r.activeState.footfallMultiplier, 0.65);
  assert.equal(r.activeState.categoryDemandBps.category_drinks, 10000);
  assert.equal(r.points.filter((p) => p.active).length, 48);
  assert.match(r.headline.join(''), /春季 第8日 08:00 触发 → 小店客流 ×0\.65；春季 第10日 08:00 结束 → 恢复基线/);
  assert.equal(r.summary.outcome, 'triggered');
});

test('隔离模拟 · 学校运动会：学生生成权重 ×1.50、饮料 ×1.25、零食 ×1.15；12 小时后恢复', () => {
  const r = S.simulateEvent(sports(), {}).result;
  assert.equal(r.params.simStartClock.label, '春季 第5日 08:00');
  assert.equal(r.points.length, 37);
  assert.equal(r.points[0].active, true);
  assert.equal(r.points[r.points.length - 1].absMinute, S.absMinuteFromClock('spring', 6, 1200));
  assert.equal(r.points[r.points.length - 1].active, false);
  const endRow = r.points.find((p) => p.absMinute === S.absMinuteFromClock('spring', 5, 1200));
  assert.equal(endRow.active, false);
  assert.match(endRow.logs.join('|'), /结束/);
  assert.equal(r.changes.length, 3);
  const byKey = Object.fromEntries(r.changes.map((c) => [c.key, c]));
  assert.equal(byKey['spawnArchetypeWeights.customer_student'].baseline, 1);
  assert.equal(byKey['spawnArchetypeWeights.customer_student'].value, 1.5);
  assert.equal(byKey['spawnArchetypeWeights.customer_student'].unit, 'multiplier');
  assert.equal(byKey['categoryDemandBps.category_drinks'].value, 12500);
  assert.equal(byKey['categoryDemandBps.category_snacks'].value, 11500);
  assert.equal(r.activeState.spawnProbabilityMultiplier, 1, '指定原型时不改整体生成概率');
  assert.equal(r.activeState.spawnArchetypeWeights.customer_student, 1.5);
  assert.equal(r.activeState.categoryDemandBps.category_drinks, 12500);
  assert.equal(r.activeState.categoryDemandBps.category_snacks, 11500);
  assert.equal(r.activeState.footfallMultiplier, 1);
  assert.equal(r.activeState.supplierAvailability.supplier_market, 1);
  assert.equal(r.points.filter((p) => p.active).length, 12);
  const text = r.headline.join('');
  assert.match(text, /学生生成权重 ×1\.50/);
  assert.match(text, /饮料需求 ×1\.25/);
  assert.match(text, /零食需求 ×1\.15/);
  assert.match(text, /春季 第5日 20:00 结束 → 恢复基线/);
});

test('隔离模拟：三个示例互不触发对方（起始日互不落入他人窗口）', () => {
  const samples = S.getSamples();
  const heatW = S.getScheduledWindow(samples[0]);
  const rainW = S.getScheduledWindow(samples[1]);
  const sportsW = S.getScheduledWindow(samples[2]);
  // 春季第 1–2 日没有任何内置事件生效
  for (const t of [S.absMinuteFromClock('spring', 1, 0), S.absMinuteFromClock('spring', 2, 1439)]) {
    for (const w of [heatW, rainW, sportsW]) {
      assert.equal(t >= w.startAbs && t < w.endAbs, false, '春季第 1–2 日应保持基线');
    }
  }
  assert.ok(rainW.startAbs > S.absMinuteFromClock('spring', 2, 0));
  assert.ok(sportsW.startAbs > S.absMinuteFromClock('spring', 2, 0));
});

/* ================================================================== *
 * 10. 隔离模拟：起始点、条件、随机、冷却、长区间
 * ================================================================== */

test('隔离模拟：自定义起点（生效中/已结束）与恢复', () => {
  const mid = S.absMinuteFromClock('summer', 2, 480);
  let r = S.simulateEvent(heat(), { season: 'summer', day: 2, minuteOfDay: 480 }).result;
  assert.equal(r.points[0].active, true);
  assert.equal(r.points[0].absMinute, mid);
  assert.match(r.points[0].logs.join('|'), /模拟开始时事件已生效/);
  assert.equal(r.points[r.points.length - 1].active, false);
  const endRow = r.points.find((p) => p.absMinute === S.absMinuteFromClock('summer', 4, 480));
  assert.equal(endRow.active, false);
  assert.match(endRow.logs.join('|'), /结束/);
  assert.equal(r.changes[0].value, 13000);
  assert.match(r.headline.join(''), /模拟开始前已触发/);
  assert.equal(r.points.length, 73, '模拟到事件结束（第4日 08:00）+ 24h');
  assert.equal(r.horizonAbs, S.absMinuteFromClock('summer', 5, 480));
  assert.equal(r.params.simStartClock.label, '夏季 第2日 08:00');

  // 起点在事件结束之后 → 区间内未生效
  r = S.simulateEvent(heat(), { season: 'summer', day: 6, minuteOfDay: 480 }).result;
  assert.equal(r.summary.outcome, 'outside-window');
  assert.equal(r.points.some((p) => p.active), false);
  assert.equal(r.changes.length, 0);
  assert.match(r.headline.join(''), /未生效/);
  assert.match(r.headline.join(''), /夏季 第1日 08:00/);
});

test('隔离模拟：scheduled 条件不满足 → 不触发；提供上下文后触发', () => {
  const ev = heat();
  ev.trigger.conditions = [
    { type: 'min_completed_orders', value: 10 },
    { type: 'min_shop_level', value: 2 }
  ];
  let r = S.simulateEvent(ev, {}).result;
  assert.equal(r.summary.outcome, 'condition-failed');
  assert.equal(r.windows.length, 0);
  assert.equal(r.points.some((p) => p.active), false);
  assert.equal(r.changes.length, 0);
  assert.equal(r.logs[0].kind, 'condition-fail');
  assert.match(r.logs[0].text, /累计完成订单数需 ≥ 10/);
  assert.match(r.headline.join(''), /条件未满足/);

  r = S.simulateEvent(ev, { context: { completedOrders: 10, shopLevel: 2, walletCents: 0 } }).result;
  assert.equal(r.summary.outcome, 'triggered');
  assert.equal(r.windows.length, 1);
  assert.equal(r.changes[0].value, 13000);

  // 只有等级不满足
  r = S.simulateEvent(ev, { context: { completedOrders: 10, shopLevel: 1, walletCents: 0 } }).result;
  assert.equal(r.summary.outcome, 'condition-failed');
  assert.match(r.logs[0].text, /小店等级需 ≥ 2/);
});

test('隔离模拟：随机事件固定种子可复现；高概率触发后到期恢复', () => {
  const ev = makeRandom();
  ev.durationMinutes = 180;
  ev.cooldownDays = 10;
  ev.effects = [{ type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.5, archetypeId: 'customer_student' }];
  const opts = { seed: 'studio-seed-42', season: 'spring', day: 3, minuteOfDay: 480 };
  const a = S.simulateEvent(ev, opts);
  assert.equal(a.ok, true, JSON.stringify(a.errors));
  const r = a.result;
  assert.equal(r.triggerType, 'random');
  assert.equal(r.params.simStartClock.label, '春季 第3日 08:00');
  assert.equal(r.summary.outcome, 'triggered');
  assert.equal(r.windows.length, 1);
  assert.equal(r.windows[0].source, 'random');
  const hitAbs = r.windows[0].startAbs;
  assert.ok(hitAbs >= r.params.simStartAbs, '命中发生在检查点上');
  assert.equal((hitAbs - r.params.simStartAbs) % 60, 0);
  const hitEntry = r.checks.entries.find((e) => e.outcome === 'hit');
  assert.ok(hitEntry, '检查记录中应出现 hit');
  assert.equal(hitEntry.absMinute, hitAbs);
  assert.ok(hitEntry.roll * 10000 < 1500);
  const hitPoint = r.points.find((p) => p.absMinute === hitAbs);
  assert.equal(hitPoint.active, true);
  assert.match(hitPoint.logs.join('|'), /随机检查命中/);
  assert.equal(r.points[0].active, hitAbs === r.params.simStartAbs);
  // 首触发后 horizon = 触发 + duration + 24h
  assert.equal(r.horizonAbs, hitAbs + 180 + 1440);
  assert.equal(r.points[r.points.length - 1].active, false);
  const endRow = r.points.find((p) => p.absMinute === hitAbs + 180);
  assert.equal(endRow.active, false);
  assert.match(endRow.logs.join('|'), /结束/);
  assert.equal(r.changes.length, 1);
  assert.equal(r.changes[0].value, 1.5);
  assert.equal(r.logs[0].kind, 'trigger');
  assert.match(r.logs[0].text, /随机检查命中/);
  assert.ok(r.checks.summary.scheduled >= 1);
  assert.equal(r.checks.intervalMinutes, 60);
  assert.equal(r.checks.chanceBps, 1500);
  assert.equal(r.checks.summary.hits, 1);
  // 相同种子 → 完全一致
  const b = S.simulateEvent(ev, opts).result;
  assert.deepEqual(b.points, r.points);
  assert.deepEqual(b.checks.entries, r.checks.entries);
  assert.deepEqual(b.windows, r.windows);
  // 不同种子 → 首次 roll 不同（概率极高，此处用已知不同种子）
  const other = S.simulateEvent(ev, Object.assign({}, opts, { seed: 'studio-seed-43' })).result;
  assert.notEqual(other.checks.entries[0].roll, r.checks.entries[0].roll);
});

test('隔离模拟：随机种子搜索与未命中提示', () => {
  const ev = makeRandom();
  ev.trigger.chanceBps = 500; // 5%
  ev.trigger.checkIntervalMinutes = 60;
  ev.durationMinutes = 60;
  ev.cooldownDays = 30;
  let hitSeed = null;
  let missSeed = null;
  for (let i = 1; i <= 60; i++) {
    const r = S.simulateEvent(ev, { seed: 'seed-' + i }).result;
    if (r.summary.outcome === 'triggered' && hitSeed === null) hitSeed = 'seed-' + i;
    if (r.summary.outcome === 'not-triggered' && missSeed === null) missSeed = 'seed-' + i;
  }
  assert.ok(hitSeed, '应能找到触发种子');
  assert.ok(missSeed, '应能找到未触发种子');
  const hit = S.simulateEvent(ev, { seed: hitSeed }).result;
  assert.equal(hit.summary.outcome, 'triggered');
  assert.ok(hit.checks.entries.some((e) => e.outcome === 'hit'));
  assert.ok(hit.logs.some((l) => l.kind === 'trigger' && /随机检查命中/.test(l.text)));
  assert.equal(hit.checks.summary.hits, 1);
  const miss = S.simulateEvent(ev, { seed: missSeed }).result;
  assert.equal(miss.points.some((p) => p.active), false);
  assert.equal(miss.changes.length, 0);
  assert.match(miss.headline.join(''), /未触发/);
  assert.match(miss.headline.join(''), /均未命中/);
  assert.match(miss.headline.join(''), new RegExp(missSeed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(miss.checks.summary.rolled, miss.checks.summary.scheduled);
  assert.equal(miss.checks.summary.hits, 0);
});

test('隔离模拟：随机条件不满足时完全不掷骰；满足后按概率掷骰', () => {
  const ev = makeRandom();
  ev.trigger.chanceBps = 10000;
  ev.trigger.checkIntervalMinutes = 60;
  ev.trigger.conditions = [{ type: 'min_wallet_cents', value: 2000 }];
  ev.durationMinutes = 60;
  ev.cooldownDays = 10;
  let r = S.simulateEvent(ev, {}).result;
  assert.equal(r.summary.outcome, 'condition-failed');
  assert.equal(r.checks.summary.rolled, 0);
  assert.equal(r.checks.summary.scheduled, 0);
  assert.equal(r.points.some((p) => p.active), false);
  assert.match(r.headline.join(''), /钱包余额需 ≥ 2000 分/);
  r = S.simulateEvent(ev, { context: { completedOrders: 0, shopLevel: 1, walletCents: 2000 } }).result;
  assert.equal(r.summary.outcome, 'triggered');
  assert.equal(r.checks.summary.rolled >= 1, true);
});

test('隔离模拟：冷却期内不会重复触发', () => {
  const ev = makeRandom();
  ev.trigger.chanceBps = 10000;
  ev.trigger.checkIntervalMinutes = 60;
  ev.durationMinutes = 60;
  ev.cooldownDays = 2;
  const r = S.simulateEvent(ev, { seed: 'cooldown-test' }).result;
  assert.equal(r.points[0].active, true);
  assert.equal(r.checks.summary.hits, 1);
  assert.ok(r.checks.summary.skippedCooldown > 0, '应有冷却跳过');
  assert.ok(r.checks.entries.some((e) => e.outcome === 'cooldown'));
  assert.equal(r.windows.length, 1);
  assert.equal(r.logs[0].kind, 'trigger');
  assert.match(r.logs[0].text, /随机检查命中/);
});

test('隔离模拟：长区间自动放大步长（60 的倍数）且包含触发/结束关键节点', () => {
  const ev = heat();
  ev.durationMinutes = 200000; // 约 139 天
  ev.cooldownDays = 365;
  const r = S.simulateEvent(ev, {}).result;
  assert.equal(r.adaptiveStep, true);
  assert.equal(r.stepMinutes % 60, 0);
  assert.ok(r.stepMinutes > 60);
  assert.ok(r.points.length <= S.MAX_SIM_POINTS + 16, '采样点应受上限约束：' + r.points.length);
  assert.ok(r.points.some((p) => p.absMinute === r.params.simStartAbs && p.active));
  assert.ok(r.points.some((p) => p.absMinute === S.absMinuteFromClock('summer', 1, 480) + 200000));
  const last = r.points[r.points.length - 1];
  assert.equal(last.absMinute, r.horizonAbs);
  assert.equal(last.active, false);
});

test('隔离模拟：跨年事件（冬季第28日触发）标注第2年并正确恢复', () => {
  const ev = heat();
  ev.eventId = 'event_winter_warm_001';
  ev.name = '冬夜暖饮';
  ev.trigger.season = 'winter';
  ev.trigger.dayRange = [28, 28];
  ev.trigger.startMinuteOfDay = 1200;
  ev.durationMinutes = 720;
  ev.cooldownDays = 0;
  const r = S.simulateEvent(ev, {}).result;
  assert.equal(r.params.simStartClock.label, '冬季 第28日 20:00');
  assert.equal(r.points[0].active, true);
  assert.match(r.windows[0].endClock.label, /第2年 · 春季 第1日 08:00/);
  assert.equal(r.summary.outcome, 'triggered');
  assert.equal(r.changes[0].value, 13000);
  assert.equal(r.points[r.points.length - 1].active, false);
});

test('隔离模拟：输入校验与确定性（不修改传入事件、不读真实时间）', () => {
  const ev = heat();
  const snapshot = JSON.stringify(ev);
  const r1 = S.simulateEvent(ev, {});
  const r2 = S.simulateEvent(ev, {});
  assert.deepEqual(r1.result.points, r2.result.points);
  assert.equal(JSON.stringify(ev), snapshot, 'simulateEvent 不得改动传入对象');

  const invalid = S.simulateEvent(heat(), { season: 'monsoon', day: 0, minuteOfDay: 9999, context: { completedOrders: -1, shopLevel: 0, walletCents: 1.5 } });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.length >= 5);
  assert.ok(invalid.errors.some((e) => e.path === 'options.season'));
  assert.ok(invalid.errors.some((e) => e.path === 'options.context.walletCents'));
  assert.equal(S.simulateEvent({ nope: true }, {}).ok, false);
});

test('隔离模拟：随机事件默认起点（春季第1日 08:00）与 60 分钟步进', () => {
  const ev = makeRandom();
  ev.trigger.chanceBps = 10000;
  ev.trigger.checkIntervalMinutes = 60;
  ev.durationMinutes = 120;
  ev.cooldownDays = 5;
  const r = S.simulateEvent(ev, {}).result;
  assert.equal(r.params.simStartClock.label, '春季 第1日 08:00');
  assert.equal(r.stepMinutes, 60);
  assert.equal(r.horizonAbs, r.params.simStartAbs + 120 + 1440);
  assert.equal(r.points.length, 27, '0..duration+24h = 26h → 27 点');
  assert.equal(r.checks.summary.hits, 1);
  assert.equal(r.points[0].active, true);
  assert.equal(r.points[2].absMinute, r.params.simStartAbs + 120);
  assert.equal(r.points[2].active, false, '结束时刻已不生效');
  assert.match(r.points[2].logs.join('|'), /结束/);
});

/*
 * 小城有间店 · 事件生成器 Event Studio —— 契约校验、草稿转换与隔离模拟核心
 *
 * 纯 JavaScript，无 DOM / Node / 网络依赖：
 *   - 浏览器：<script src="schema.js"> 后挂在 window.EventStudioSchema
 *   - Node：require('./schema.js')
 *
 * 这里只做三件事：
 *   1. 严格校验单事件 / 事件数组 / 内容包（拒绝未知字段，错误带字段路径与中文原因）
 *   2. 草稿（表单原始字符串）与契约对象之间互相转换
 *   3. 计算生效窗口、条件、倍率叠加与「隔离测试」时间线
 *
 * 不执行任意脚本：所有效果/条件只按白名单枚举解释。
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.EventStudioSchema = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 0. 常量：与游戏配置（assets/resources/configs）中的真实 ID 对齐
   * ------------------------------------------------------------------ */

  var SCHEMA_VERSION = 1;
  var EVENT_ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
  var VISUAL_ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
  var PACK_VERSION_RE = /^\d+\.\d+\.\d+$/;
  var TAG_RE = /^[a-z0-9_]{1,24}$/;

  var LIMITS = {
    nameMax: 40,
    descriptionMax: 500,
    priorityMin: 0,
    priorityMax: 1000,
    durationMin: 1,
    durationMax: 525600,
    cooldownMin: 0,
    cooldownMax: 365,
    tagsMax: 10,
    tagLengthMax: 24,
    effectsMin: 1,
    effectsMax: 8,
    chanceBpsMin: 1,
    chanceBpsMax: 10000,
    intervalMin: 5,
    intervalMax: 1440,
    minuteOfDayMin: 0,
    minuteOfDayMax: 1439,
    dayMin: 1,
    dayMax: 28
  };

  var EVENT_CATEGORIES = [
    { id: 'market', name: '市场事件', short: '市场' },
    { id: 'festival', name: '节日事件', short: '节日' },
    { id: 'weather', name: '天气事件', short: '天气' },
    { id: 'town', name: '小镇事件', short: '小镇' },
    { id: 'npc', name: '人物事件', short: '人物' },
    { id: 'shop', name: '商店事件', short: '商店' },
    { id: 'random', name: '随机事件', short: '随机' }
  ];
  var EVENT_CATEGORY_IDS = EVENT_CATEGORIES.map(function (c) { return c.id; });

  var SEASONS = [
    { id: 'spring', name: '春季', short: '春' },
    { id: 'summer', name: '夏季', short: '夏' },
    { id: 'autumn', name: '秋季', short: '秋' },
    { id: 'winter', name: '冬季', short: '冬' }
  ];
  var SEASON_IDS = SEASONS.map(function (s) { return s.id; });

  var DAYS_PER_SEASON = 28;
  var MINUTES_PER_DAY = 1440;
  var MINUTES_PER_SEASON = DAYS_PER_SEASON * MINUTES_PER_DAY;
  var MINUTES_PER_YEAR = MINUTES_PER_SEASON * 4;

  /* targetId 候选：中文名取自真实配置，括号内为配置里的原名。 */
  var CATEGORY_TARGETS = [
    { id: 'category_drinks', name: '饮料' },
    { id: 'category_snacks', name: '零食' },
    { id: 'category_food', name: '食品' },
    { id: 'category_stationery', name: '文具' },
    { id: 'category_food_and_drinks', name: '食品饮料' },
    { id: 'category_education_and_office', name: '文教办公' }
  ];

  var ITEM_TARGETS = [
    { id: 'item_bottled_water', name: '瓶装矿泉水' },
    { id: 'item_spicy_snack', name: '辣条' },
    { id: 'item_instant_noodle', name: '袋装方便面' },
    { id: 'item_potato_chips', name: '薯片' },
    { id: 'item_biscuit', name: '饼干' },
    { id: 'item_gel_pen', name: '中性笔' },
    { id: 'item_exercise_book', name: '作业本' },
    { id: 'item_boxed_milk', name: '盒装常温奶' },
    { id: 'item_eraser', name: '橡皮' },
    { id: 'item_chewing_gum', name: '口香糖' }
  ];

  var SHOP_TARGETS = [{ id: 'shop_main', name: '小城杂货店' }];
  var SUPPLIER_TARGETS = [{ id: 'supplier_market', name: '农贸市场批发商' }];

  var ARCHETYPES = [
    { id: 'customer_student', name: '学生' },
    { id: 'customer_resident', name: '普通居民' },
    { id: 'customer_office_worker', name: '上班族' },
    { id: 'customer_frugal_resident', name: '节俭型居民' }
  ];
  var ARCHETYPE_IDS = ARCHETYPES.map(function (a) { return a.id; });

  var CONDITIONS = [
    { id: 'min_completed_orders', name: '累计完成订单数下限', short: '完成订单数', min: 0, unit: '单' },
    { id: 'min_shop_level', name: '小店等级下限', short: '小店等级', min: 1, unit: '级' },
    { id: 'min_wallet_cents', name: '钱包余额下限', short: '钱包余额下限', min: 0, unit: '分' },
    { id: 'max_wallet_cents', name: '钱包余额上限', short: '钱包余额上限', min: 0, unit: '分' }
  ];
  var CONDITION_IDS = CONDITIONS.map(function (c) { return c.id; });

  var EFFECT_TYPES = [
    {
      id: 'category_demand_multiplier',
      name: '分类需求倍率',
      targetKind: 'category',
      valueKind: 'multiplier',
      description: '作用于指定分类的需求量。1.30 = 分类需求变为 130%。'
    },
    {
      id: 'item_demand_multiplier',
      name: '单品需求倍率',
      targetKind: 'item',
      valueKind: 'multiplier',
      description: '只作用于单个商品的需求倍率；不自动等同于所属分类。'
    },
    {
      id: 'category_price_acceptance_multiplier',
      name: '分类价格接受度倍率',
      targetKind: 'category',
      valueKind: 'multiplier',
      description: '顾客对指定分类价格的接受程度；越高越能接受较高定价。'
    },
    {
      id: 'customer_spawn_multiplier',
      name: '顾客生成倍率',
      targetKind: 'shop',
      valueKind: 'multiplier',
      hasArchetype: true,
      description: '不选原型时作用于整体顾客生成概率；选择原型时只作用于该原型的生成权重。'
    },
    {
      id: 'shop_footfall_multiplier',
      name: '小店客流倍率',
      targetKind: 'shop',
      valueKind: 'multiplier',
      description: '作用于小店整体客流。0.65 = 客流变为 65%。'
    },
    {
      id: 'supplier_availability',
      name: '供应商供货状态',
      targetKind: 'supplier',
      valueKind: 'availability',
      description: '供货开关：1 = 正常供货，0 = 停供。同时生效的事件中任一为 0 即停供。'
    }
  ];
  var EFFECT_TYPE_IDS = EFFECT_TYPES.map(function (e) { return e.id; });

  var TARGETS_BY_KIND = {
    category: CATEGORY_TARGETS,
    item: ITEM_TARGETS,
    shop: SHOP_TARGETS,
    supplier: SUPPLIER_TARGETS
  };

  var TARGET_KIND_LABEL = {
    category: '分类',
    item: '商品',
    shop: '小店',
    supplier: '供应商'
  };

  var TARGET_MSG = {
    category: '需为分类 ID（' + CATEGORY_TARGETS.map(function (t) { return t.id; }).join(' / ') + '）',
    item: '需为商品 ID（' + ITEM_TARGETS.map(function (t) { return t.id; }).join(' / ') + '）',
    shop: '需为 shop_main（小城杂货店）',
    supplier: '需为 supplier_market（农贸市场批发商）'
  };

  var EVENT_FIELDS = [
    'schemaVersion', 'eventId', 'name', 'category', 'description', 'priority',
    'durationMinutes', 'trigger', 'effects', 'tags', 'cooldownDays', 'visuals'
  ];
  var SCHEDULED_FIELDS = ['type', 'season', 'dayRange', 'startMinuteOfDay', 'conditions'];
  var RANDOM_FIELDS = ['type', 'chanceBps', 'checkIntervalMinutes', 'conditions'];
  var EFFECT_FIELDS = ['type', 'targetId', 'value', 'archetypeId'];
  var CONDITION_FIELDS = ['type', 'value'];
  var VISUAL_FIELDS = ['icon', 'background'];

  var PACK_FIELDS = ['schemaVersion', 'packVersion', 'events'];

  var SAMPLE_PACK_VERSION = '1.0.0';
  var DEFAULT_SEED = '20261223';
  var SIM_STEP_MINUTES = 60;
  var MAX_SIM_POINTS = 400;

  var DRAFT_STRING_FIELDS = [
    'eventId', 'name', 'category', 'description', 'priority', 'durationMinutes',
    'cooldownDays', 'tagsText', 'icon', 'background', 'triggerType', 'season',
    'dayStart', 'dayEnd', 'startTime', 'chanceBps', 'checkIntervalMinutes'
  ];
  var DRAFT_DEFAULTS = {
    priority: '50',
    durationMinutes: '1440',
    cooldownDays: '0',
    triggerType: 'scheduled',
    season: 'spring',
    dayStart: '1',
    dayEnd: '2',
    startTime: '08:00',
    chanceBps: '1500',
    checkIntervalMinutes: '60'
  };

  /* 预置示例：真实配置 ID；触发日期与主游戏 V0.2 基线对齐（避开春季第 1–2 日）。 */
  var SAMPLE_EVENTS = [
    {
      schemaVersion: 1,
      eventId: 'event_summer_heat_001',
      name: '持续高温',
      category: 'weather',
      description: '连续多日高温，街坊们总想顺手带瓶冰饮。饮料类需求提升 30%，热浪在三天后随晚风退去。',
      priority: 60,
      durationMinutes: 4320,
      trigger: {
        type: 'scheduled',
        season: 'summer',
        dayRange: [1, 3],
        startMinuteOfDay: 480,
        conditions: []
      },
      effects: [
        { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.3 }
      ],
      tags: ['summer', 'weather', 'market'],
      cooldownDays: 7,
      visuals: { icon: 'icon_event_heat', background: 'event_summer_heat' }
    },
    {
      schemaVersion: 1,
      eventId: 'event_spring_rain_001',
      name: '连续阴雨',
      category: 'weather',
      description: '春雨连绵，街上行人撑伞匆匆。小店客流降到平时的 65%，待雨停后恢复。',
      priority: 40,
      durationMinutes: 2880,
      trigger: {
        type: 'scheduled',
        season: 'spring',
        dayRange: [8, 10],
        startMinuteOfDay: 480,
        conditions: []
      },
      effects: [
        { type: 'shop_footfall_multiplier', targetId: 'shop_main', value: 0.65 }
      ],
      tags: ['spring', 'rain', 'footfall'],
      cooldownDays: 3,
      visuals: { icon: 'icon_event_rain' }
    },
    {
      schemaVersion: 1,
      eventId: 'event_school_sports_001',
      name: '学校运动会',
      category: 'town',
      description: '县中学春季运动会开幕，学生们结伴来店里买水和小零食。学生顾客生成权重 ×1.5，饮料与零食需求同步上升。',
      priority: 55,
      durationMinutes: 720,
      trigger: {
        type: 'scheduled',
        season: 'spring',
        dayRange: [5, 5],
        startMinuteOfDay: 480,
        conditions: []
      },
      effects: [
        { type: 'customer_spawn_multiplier', targetId: 'shop_main', value: 1.5, archetypeId: 'customer_student' },
        { type: 'category_demand_multiplier', targetId: 'category_drinks', value: 1.25 },
        { type: 'category_demand_multiplier', targetId: 'category_snacks', value: 1.15 }
      ],
      tags: ['spring', 'school', 'sports'],
      cooldownDays: 5,
      visuals: { icon: 'icon_event_sports' }
    }
  ];

  /* ------------------------------------------------------------------ *
   * 1. 小工具
   * ------------------------------------------------------------------ */

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function charLength(text) {
    return Array.from(text).length;
  }

  function clipText(text, max) {
    var s = String(text);
    return s.length > max ? s.slice(0, max) + '…' : s;
  }

  function round6(n) {
    return Math.round(n * 1000000) / 1000000;
  }

  function findById(list, id) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function getEventCategory(id) { return findById(EVENT_CATEGORIES, id); }
  function getSeason(id) { return findById(SEASONS, id); }
  function getConditionDef(id) { return findById(CONDITIONS, id); }
  function getEffectTypeDef(id) { return findById(EFFECT_TYPES, id); }
  function getArchetype(id) { return findById(ARCHETYPES, id); }

  function allowedTargetsFor(effectTypeId) {
    var def = getEffectTypeDef(effectTypeId);
    return def ? TARGETS_BY_KIND[def.targetKind] : [];
  }

  function getSamples() {
    return clone(SAMPLE_EVENTS);
  }

  /* ------------------------------------------------------------------ *
   * 2. 严格校验（面向 JSON 契约对象）
   *    errors: [{ path: string, message: string }]
   * ------------------------------------------------------------------ */

  function checkUnknownKeys(obj, allowed, prefix, errors) {
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (allowed.indexOf(key) === -1) {
        errors.push({
          path: prefix ? prefix + '.' + key : key,
          message: '未知字段 "' + key + '"，契约不允许该字段'
        });
      }
    }
  }

  function validateConditions(input, path, errors) {
    if (!Array.isArray(input)) {
      errors.push({ path: path, message: '必须为数组（没有条件时写 []）' });
      return [];
    }
    var out = [];
    var allowedTypes = CONDITION_IDS.join(' / ');
    input.forEach(function (item, i) {
      var p = path + '[' + i + ']';
      if (!isPlainObject(item)) {
        errors.push({ path: p, message: '条件必须为对象 { type, value }' });
        return;
      }
      checkUnknownKeys(item, CONDITION_FIELDS, p, errors);
      var def = null;
      if (!hasOwn(item, 'type')) {
        errors.push({ path: p + '.type', message: '缺少必填字段' });
      } else if (typeof item.type !== 'string' || !(def = getConditionDef(item.type))) {
        errors.push({ path: p + '.type', message: '需为允许的条件类型（' + allowedTypes + '）' });
      }
      var normalizedValue;
      if (!hasOwn(item, 'value')) {
        errors.push({ path: p + '.value', message: '缺少必填字段' });
      } else if (typeof item.value !== 'number' || !Number.isFinite(item.value) || !Number.isSafeInteger(item.value)) {
        errors.push({ path: p + '.value', message: def ? '需为 ≥ ' + def.min + ' 的整数' : '需为整数' });
      } else {
        var min = def ? def.min : 0;
        if (item.value < min) {
          errors.push({ path: p + '.value', message: '需为 ≥ ' + min + ' 的整数（当前 ' + item.value + '）' });
        } else {
          normalizedValue = item.value;
        }
      }
      if (def && normalizedValue !== undefined) {
        out.push({ type: def.id, value: normalizedValue });
      }
    });
    return out;
  }

  function validateTrigger(input, errors) {
    var p = 'trigger';
    if (!isPlainObject(input)) {
      errors.push({ path: p, message: '必须为对象' });
      return null;
    }
    var type = input.type;
    if (type !== 'scheduled' && type !== 'random') {
      if (!hasOwn(input, 'type')) {
        errors.push({ path: p + '.type', message: '缺少必填字段' });
      } else {
        errors.push({ path: p + '.type', message: '需为 scheduled 或 random' });
      }
      checkUnknownKeys(input, ['type'].concat(SCHEDULED_FIELDS, RANDOM_FIELDS), p, errors);
      return null;
    }
    var allowed = type === 'scheduled' ? SCHEDULED_FIELDS : RANDOM_FIELDS;
    checkUnknownKeys(input, allowed, p, errors);
    var conditions = [];
    if (!hasOwn(input, 'conditions')) {
      errors.push({ path: p + '.conditions', message: '缺少必填字段（没有条件时写 []）' });
    } else {
      conditions = validateConditions(input.conditions, p + '.conditions', errors);
    }
    if (type === 'scheduled') {
      var season = null;
      if (!hasOwn(input, 'season')) {
        errors.push({ path: p + '.season', message: '缺少必填字段' });
      } else if (typeof input.season !== 'string' || !getSeason(input.season)) {
        errors.push({ path: p + '.season', message: '需为 spring / summer / autumn / winter 之一' });
      } else {
        season = input.season;
      }
      var dayRange = null;
      if (!hasOwn(input, 'dayRange')) {
        errors.push({ path: p + '.dayRange', message: '缺少必填字段' });
      } else if (!Array.isArray(input.dayRange) || input.dayRange.length !== 2 ||
                 !Number.isSafeInteger(input.dayRange[0]) || !Number.isSafeInteger(input.dayRange[1]) ||
                 input.dayRange[0] < 1 || input.dayRange[1] > 28 || input.dayRange[0] > input.dayRange[1]) {
        errors.push({ path: p + '.dayRange', message: '需为 [起始日, 结束日] 两个整数，且 1 ≤ 起始日 ≤ 结束日 ≤ 28' });
      } else {
        dayRange = [input.dayRange[0], input.dayRange[1]];
      }
      var startMinute = null;
      if (!hasOwn(input, 'startMinuteOfDay')) {
        errors.push({ path: p + '.startMinuteOfDay', message: '缺少必填字段' });
      } else if (!Number.isSafeInteger(input.startMinuteOfDay) ||
                 input.startMinuteOfDay < 0 || input.startMinuteOfDay > 1439) {
        errors.push({ path: p + '.startMinuteOfDay', message: '需为 0–1439 的整数（从 00:00 起的分钟数）' });
      } else {
        startMinute = input.startMinuteOfDay;
      }
      if (season === null || dayRange === null || startMinute === null) return null;
      return {
        type: 'scheduled',
        season: season,
        dayRange: dayRange,
        startMinuteOfDay: startMinute,
        conditions: conditions
      };
    }
    var chance = null;
    if (!hasOwn(input, 'chanceBps')) {
      errors.push({ path: p + '.chanceBps', message: '缺少必填字段' });
    } else if (!Number.isSafeInteger(input.chanceBps) ||
               input.chanceBps < LIMITS.chanceBpsMin || input.chanceBps > LIMITS.chanceBpsMax) {
      errors.push({ path: p + '.chanceBps', message: '需为 1–10000 的整数（概率基点，10000 = 100%）' });
    } else {
      chance = input.chanceBps;
    }
    var interval = null;
    if (!hasOwn(input, 'checkIntervalMinutes')) {
      errors.push({ path: p + '.checkIntervalMinutes', message: '缺少必填字段' });
    } else if (!Number.isSafeInteger(input.checkIntervalMinutes) ||
               input.checkIntervalMinutes < LIMITS.intervalMin || input.checkIntervalMinutes > LIMITS.intervalMax) {
      errors.push({ path: p + '.checkIntervalMinutes', message: '需为 5–1440 的整数（分钟）' });
    } else {
      interval = input.checkIntervalMinutes;
    }
    if (chance === null || interval === null) return null;
    return {
      type: 'random',
      chanceBps: chance,
      checkIntervalMinutes: interval,
      conditions: conditions
    };
  }

  function validateEffects(input, errors) {
    if (!Array.isArray(input)) {
      errors.push({ path: 'effects', message: '必须为数组' });
      return [];
    }
    if (input.length < LIMITS.effectsMin) {
      errors.push({ path: 'effects', message: '至少需要 1 条效果（当前 ' + input.length + ' 条）' });
    }
    if (input.length > LIMITS.effectsMax) {
      errors.push({ path: 'effects', message: '最多 8 条效果（当前 ' + input.length + ' 条）' });
    }
    var out = [];
    input.forEach(function (item, i) {
      var p = 'effects[' + i + ']';
      if (!isPlainObject(item)) {
        errors.push({ path: p, message: '效果必须为对象 { type, targetId, value }' });
        return;
      }
      checkUnknownKeys(item, EFFECT_FIELDS, p, errors);
      var def = null;
      if (!hasOwn(item, 'type')) {
        errors.push({ path: p + '.type', message: '缺少必填字段' });
      } else if (typeof item.type !== 'string' || !(def = getEffectTypeDef(item.type))) {
        errors.push({ path: p + '.type', message: '需为允许的效果类型（' + EFFECT_TYPE_IDS.join(' / ') + '）' });
      }
      var targetId = null;
      if (!hasOwn(item, 'targetId')) {
        errors.push({ path: p + '.targetId', message: '缺少必填字段' });
      } else if (typeof item.targetId !== 'string') {
        errors.push({ path: p + '.targetId', message: '必须为字符串 ID' });
      } else if (def) {
        var allowedTargets = TARGETS_BY_KIND[def.targetKind];
        var okTarget = allowedTargets.some(function (t) { return t.id === item.targetId; });
        if (!okTarget) {
          errors.push({ path: p + '.targetId', message: TARGET_MSG[def.targetKind] });
        } else {
          targetId = item.targetId;
        }
      }
      var value = null;
      if (!hasOwn(item, 'value')) {
        errors.push({ path: p + '.value', message: '缺少必填字段' });
      } else if (typeof item.value !== 'number' || !Number.isFinite(item.value)) {
        errors.push({ path: p + '.value', message: '必须为数字' });
      } else if (def && def.valueKind === 'availability') {
        if (item.value !== 0 && item.value !== 1) {
          errors.push({ path: p + '.value', message: '只能为 0（停供）或 1（正常供货）' });
        } else {
          value = item.value;
        }
      } else if (def) {
        if (item.value < 0.01 || item.value > 5) {
          errors.push({ path: p + '.value', message: '需在 0.01–5 之间（当前 ' + item.value + '）' });
        } else {
          value = item.value;
        }
      }
      var archetypeId = null;
      if (hasOwn(item, 'archetypeId')) {
        if (!def || !def.hasArchetype) {
          errors.push({ path: p + '.archetypeId', message: '仅 customer_spawn_multiplier 允许 archetypeId 字段' });
        } else if (typeof item.archetypeId !== 'string') {
          errors.push({ path: p + '.archetypeId', message: '必须为字符串原型 ID（不指定原型时请省略该字段）' });
        } else if (ARCHETYPE_IDS.indexOf(item.archetypeId) === -1) {
          errors.push({
            path: p + '.archetypeId',
            message: '需为 ' + ARCHETYPE_IDS.join(' / ') + ' 之一；整体顾客生成概率请省略 archetypeId'
          });
        } else {
          archetypeId = item.archetypeId;
        }
      }
      if (def && targetId !== null && value !== null) {
        var effect = { type: def.id, targetId: targetId, value: value };
        if (archetypeId !== null) effect.archetypeId = archetypeId;
        out.push(effect);
      }
    });
    return out;
  }

  function validateVisuals(input, errors) {
    var p = 'visuals';
    if (!isPlainObject(input)) {
      errors.push({ path: p, message: '必须为对象，仅允许 icon 与 background' });
      return null;
    }
    checkUnknownKeys(input, VISUAL_FIELDS, p, errors);
    if (Object.keys(input).length === 0) {
      errors.push({ path: p, message: '至少需要 icon 或 background 之一；都不需要时请省略 visuals' });
      return null;
    }
    var out = null;
    ['icon', 'background'].forEach(function (key) {
      if (!hasOwn(input, key)) return;
      var val = input[key];
      if (typeof val !== 'string' || !VISUAL_ID_RE.test(val)) {
        errors.push({
          path: p + '.' + key,
          message: '需匹配 ^[a-z][a-z0-9_]{2,63}$（3–64 位小写字母、数字或下划线，且以字母开头）'
        });
      } else {
        if (!out) out = {};
        out[key] = val;
      }
    });
    return out;
  }

  /**
   * 严格校验一个单事件对象。
   * @returns {{ok:boolean, errors:Array<{path:string,message:string}>, event:object|null}}
   */
  function validateEvent(input) {
    var errors = [];
    if (!isPlainObject(input)) {
      return { ok: false, errors: [{ path: '$', message: '事件必须是一个 JSON 对象' }], event: null };
    }
    checkUnknownKeys(input, EVENT_FIELDS, '', errors);

    if (!hasOwn(input, 'schemaVersion')) {
      errors.push({ path: 'schemaVersion', message: '缺少必填字段（固定为 1）' });
    } else if (input.schemaVersion !== SCHEMA_VERSION) {
      errors.push({ path: 'schemaVersion', message: '必须为 1（当前 ' + JSON.stringify(input.schemaVersion) + '）' });
    }

    var eventId = null;
    if (!hasOwn(input, 'eventId')) {
      errors.push({ path: 'eventId', message: '缺少必填字段' });
    } else if (typeof input.eventId !== 'string' || !EVENT_ID_RE.test(input.eventId)) {
      errors.push({ path: 'eventId', message: '需匹配 ^[a-z][a-z0-9_]{2,63}$（小写字母开头，3–64 位小写字母、数字或下划线）' });
    } else {
      eventId = input.eventId;
    }

    var name = null;
    if (!hasOwn(input, 'name')) {
      errors.push({ path: 'name', message: '缺少必填字段' });
    } else if (typeof input.name !== 'string') {
      errors.push({ path: 'name', message: '必须为字符串' });
    } else if (input.name.trim() === '') {
      errors.push({ path: 'name', message: '不能仅包含空白字符' });
    } else {
      var nLen = charLength(input.name);
      if (nLen < 1 || nLen > LIMITS.nameMax) {
        errors.push({ path: 'name', message: '长度需为 1–40 个字（当前 ' + nLen + ' 个字）' });
      } else {
        name = input.name;
      }
    }

    var category = null;
    if (!hasOwn(input, 'category')) {
      errors.push({ path: 'category', message: '缺少必填字段' });
    } else if (typeof input.category !== 'string' || EVENT_CATEGORY_IDS.indexOf(input.category) === -1) {
      errors.push({ path: 'category', message: '需为 market / festival / weather / town / npc / shop / random 之一' });
    } else {
      category = input.category;
    }

    var description = null;
    if (!hasOwn(input, 'description')) {
      errors.push({ path: 'description', message: '缺少必填字段（可以为空字符串）' });
    } else if (typeof input.description !== 'string') {
      errors.push({ path: 'description', message: '必须为字符串' });
    } else {
      var dLen = charLength(input.description);
      if (dLen > LIMITS.descriptionMax) {
        errors.push({ path: 'description', message: '不能超过 500 个字（当前 ' + dLen + ' 个字）' });
      } else {
        description = input.description;
      }
    }

    var priority = null;
    if (!hasOwn(input, 'priority')) {
      errors.push({ path: 'priority', message: '缺少必填字段' });
    } else if (!Number.isSafeInteger(input.priority) || input.priority < 0 || input.priority > 1000) {
      errors.push({ path: 'priority', message: '需为 0–1000 的整数' });
    } else {
      priority = input.priority;
    }

    var durationMinutes = null;
    if (!hasOwn(input, 'durationMinutes')) {
      errors.push({ path: 'durationMinutes', message: '缺少必填字段' });
    } else if (!Number.isSafeInteger(input.durationMinutes) ||
               input.durationMinutes < LIMITS.durationMin || input.durationMinutes > LIMITS.durationMax) {
      errors.push({ path: 'durationMinutes', message: '需为 1–525600 的整数（最多 365 天）' });
    } else {
      durationMinutes = input.durationMinutes;
    }

    var cooldownDays = null;
    if (!hasOwn(input, 'cooldownDays')) {
      errors.push({ path: 'cooldownDays', message: '缺少必填字段' });
    } else if (!Number.isSafeInteger(input.cooldownDays) || input.cooldownDays < 0 || input.cooldownDays > 365) {
      errors.push({ path: 'cooldownDays', message: '需为 0–365 的整数' });
    } else {
      cooldownDays = input.cooldownDays;
    }

    var tags = null;
    if (!hasOwn(input, 'tags')) {
      errors.push({ path: 'tags', message: '缺少必填字段（没有标签时写 []）' });
    } else if (!Array.isArray(input.tags)) {
      errors.push({ path: 'tags', message: '必须为字符串数组' });
    } else {
      var seenTags = Object.create(null);
      var tagsOk = true;
      if (input.tags.length > LIMITS.tagsMax) {
        errors.push({ path: 'tags', message: '最多 10 个标签（当前 ' + input.tags.length + ' 个）' });
        tagsOk = false;
      }
      input.tags.forEach(function (tag, i) {
        if (typeof tag !== 'string') {
          errors.push({ path: 'tags[' + i + ']', message: '必须为字符串' });
          tagsOk = false;
        } else if (!TAG_RE.test(tag)) {
          errors.push({ path: 'tags[' + i + ']', message: '需匹配 ^[a-z0-9_]{1,24}$（1–24 位小写字母、数字或下划线）' });
          tagsOk = false;
        } else if (seenTags[tag]) {
          errors.push({ path: 'tags[' + i + ']', message: '标签 "' + tag + '" 重复，tags 内不允许重复' });
          tagsOk = false;
        } else {
          seenTags[tag] = true;
        }
      });
      if (tagsOk) tags = input.tags.slice();
    }

    var trigger = null;
    if (!hasOwn(input, 'trigger')) {
      errors.push({ path: 'trigger', message: '缺少必填字段' });
    } else {
      trigger = validateTrigger(input.trigger, errors);
    }

    var effects = null;
    if (!hasOwn(input, 'effects')) {
      errors.push({ path: 'effects', message: '缺少必填字段（至少 1 条）' });
    } else {
      effects = validateEffects(input.effects, errors);
    }

    var visuals;
    var visualsProvided = hasOwn(input, 'visuals');
    if (visualsProvided) {
      visuals = validateVisuals(input.visuals, errors);
    }

    if (errors.length > 0) {
      return { ok: false, errors: errors, event: null };
    }

    var event = {
      schemaVersion: SCHEMA_VERSION,
      eventId: eventId,
      name: name,
      category: category,
      description: description,
      priority: priority,
      durationMinutes: durationMinutes,
      trigger: trigger,
      effects: effects,
      tags: tags,
      cooldownDays: cooldownDays
    };
    if (visuals && Object.keys(visuals).length > 0) event.visuals = visuals;
    return { ok: true, errors: [], event: event };
  }

  function validateEventsItems(rawEvents, prefixFn, errors, uniquenessText) {
    var results = [];
    var seen = Object.create(null);
    rawEvents.forEach(function (raw, i) {
      var prefix = prefixFn(i);
      var res = validateEvent(raw);
      res.errors.forEach(function (e) {
        errors.push({ path: e.path ? prefix + '.' + e.path : prefix, message: e.message });
      });
      if (isPlainObject(raw) && typeof raw.eventId === 'string' && EVENT_ID_RE.test(raw.eventId)) {
        if (seen[raw.eventId] !== undefined) {
          errors.push({
            path: prefix + '.eventId',
            message: 'eventId "' + raw.eventId + '" 与 ' + prefixFn(seen[raw.eventId]) + ' 重复；' + uniquenessText
          });
        } else {
          seen[raw.eventId] = i;
        }
      }
      results.push(res);
    });
    return results;
  }

  /** 校验内容包 { schemaVersion:1, packVersion:"x.y.z", events:[...] } */
  function validatePack(input) {
    var errors = [];
    if (!isPlainObject(input)) {
      return { ok: false, errors: [{ path: '$', message: '内容包必须是一个 JSON 对象' }], pack: null };
    }
    checkUnknownKeys(input, PACK_FIELDS, '', errors);
    if (!hasOwn(input, 'schemaVersion')) {
      errors.push({ path: 'schemaVersion', message: '缺少必填字段（固定为 1）' });
    } else if (input.schemaVersion !== SCHEMA_VERSION) {
      errors.push({ path: 'schemaVersion', message: '必须为 1（当前 ' + JSON.stringify(input.schemaVersion) + '）' });
    }
    if (!hasOwn(input, 'packVersion')) {
      errors.push({ path: 'packVersion', message: '缺少必填字段' });
    } else if (typeof input.packVersion !== 'string' || !PACK_VERSION_RE.test(input.packVersion)) {
      errors.push({ path: 'packVersion', message: '需匹配 ^\\d+\\.\\d+\\.\\d+$（如 1.0.0）' });
    }
    var normalizedEvents = [];
    if (!hasOwn(input, 'events')) {
      errors.push({ path: 'events', message: '缺少必填字段' });
    } else if (!Array.isArray(input.events)) {
      errors.push({ path: 'events', message: '必须为事件数组' });
    } else {
      var results = validateEventsItems(input.events, function (i) { return 'events[' + i + ']'; }, errors, '包内 eventId 必须唯一');
      normalizedEvents = results.map(function (r) { return r.event; });
    }
    var ok = errors.length === 0;
    return {
      ok: ok,
      errors: errors,
      pack: ok ? { schemaVersion: SCHEMA_VERSION, packVersion: input.packVersion, events: normalizedEvents } : null
    };
  }

  function validateEventsArray(input) {
    var errors = [];
    var results = validateEventsItems(input, function (i) { return '[' + i + ']'; }, errors, '事件数组内 eventId 必须唯一');
    if (input.length === 0) {
      errors.push({ path: '$', message: '事件数组为空，没有可导入的事件' });
    }
    var ok = errors.length === 0;
    return {
      ok: ok,
      errors: errors,
      events: ok ? results.map(function (r) { return r.event; }) : []
    };
  }

  /**
   * 识别并校验三种导入形态：单事件对象 / 事件数组 / 内容包。
   */
  function validateImportPayload(parsed) {
    if (Array.isArray(parsed)) {
      var arr = validateEventsArray(parsed);
      return { ok: arr.ok, errors: arr.errors, kind: 'events', events: arr.events, packVersion: undefined };
    }
    if (isPlainObject(parsed)) {
      var looksPack = hasOwn(parsed, 'events') || hasOwn(parsed, 'packVersion');
      if (looksPack) {
        var pk = validatePack(parsed);
        var errors = pk.errors.slice();
        if (pk.ok && pk.pack.events.length === 0) {
          errors.push({ path: 'events', message: '内容包中没有任何事件，无可导入内容' });
        }
        var ok = errors.length === 0;
        return {
          ok: ok,
          errors: errors,
          kind: 'pack',
          events: ok ? pk.pack.events : [],
          packVersion: ok ? pk.pack.packVersion : (typeof parsed.packVersion === 'string' ? parsed.packVersion : undefined)
        };
      }
      var looksEvent = ['eventId', 'schemaVersion', 'name', 'trigger', 'effects'].some(function (k) { return hasOwn(parsed, k); });
      if (looksEvent) {
        var one = validateEvent(parsed);
        return {
          ok: one.ok,
          errors: one.errors,
          kind: 'event',
          events: one.ok ? [one.event] : [],
          packVersion: undefined
        };
      }
      return {
        ok: false,
        errors: [{ path: '$', message: '无法识别导入格式：请提供单事件对象、事件数组，或含 events 的内容包' }],
        kind: null,
        events: [],
        packVersion: undefined
      };
    }
    return {
      ok: false,
      errors: [{ path: '$', message: 'JSON 顶层必须为对象或数组（单事件 / 事件数组 / 内容包）' }],
      kind: null,
      events: [],
      packVersion: undefined
    };
  }

  function jsonSyntaxMessage(error, text) {
    var raw = error && error.message ? String(error.message) : '无法解析';
    var line = null;
    var column = null;
    var lm = raw.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    if (lm) {
      line = Number(lm[1]);
      column = Number(lm[2]);
    } else {
      var pm = raw.match(/position\s+(\d+)/i);
      if (pm && typeof text === 'string') {
        var pos = Math.min(Number(pm[1]), text.length);
        var before = text.slice(0, pos);
        line = before.split('\n').length;
        column = pos - before.lastIndexOf('\n');
      }
    }
    var where = line !== null ? '（第 ' + line + ' 行第 ' + column + ' 列）' : '';
    var reason;
    if (/Unexpected end of JSON input|end of data|Unterminated/i.test(raw)) {
      reason = 'JSON 意外结束（可能缺少右括号、引号或值）';
    } else if (/Expected property name|double-quoted property name/i.test(raw)) {
      reason = '对象的属性名必须使用双引号';
    } else if (/Expected .* after property value|Expected ',' or '}'/i.test(raw)) {
      reason = '属性值之后缺少逗号或右括号';
    } else if (/Unexpected token|Unexpected character|Unexpected non-whitespace/i.test(raw)) {
      reason = '出现无法解析的字符（请检查引号、逗号或括号）';
    } else {
      reason = '无法解析为 JSON（' + raw + '）';
    }
    return 'JSON 语法错误' + where + '：' + reason;
  }

  /**
   * 解析并严格校验粘贴的 JSON 文本。
   * @returns {{ok:boolean, errors:Array, kind:'event'|'events'|'pack'|null, events:Array, packVersion?:string}}
   */
  function parseImportText(text) {
    if (typeof text !== 'string' || text.trim() === '') {
      return { ok: false, errors: [{ path: '$', message: '请输入要导入的 JSON 文本' }], kind: null, events: [] };
    }
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      return { ok: false, errors: [{ path: '$', message: jsonSyntaxMessage(error, text) }], kind: null, events: [] };
    }
    return validateImportPayload(parsed);
  }

  /* ------------------------------------------------------------------ *
   * 3. 草稿（表单原始字符串）<-> 契约对象
   * ------------------------------------------------------------------ */

  function pushPathError(errors, path, message) {
    for (var i = 0; i < errors.length; i++) {
      if (errors[i].path === path) return;
    }
    errors.push({ path: path, message: message });
  }

  function draftInt(raw, path, errors, fallback) {
    if (raw === '' || raw === null || raw === undefined) {
      pushPathError(errors, path, '必填，请输入整数');
      return fallback;
    }
    var s = String(raw).trim();
    var n = Number(s);
    if (s === '' || !Number.isFinite(n) || !Number.isInteger(n) || !Number.isSafeInteger(n)) {
      pushPathError(errors, path, '需为整数（当前输入：' + clipText(s, 24) + '）');
      return fallback;
    }
    return n;
  }

  function draftNumber(raw, path, errors, fallback) {
    if (raw === '' || raw === null || raw === undefined) {
      pushPathError(errors, path, '必填，请输入数字');
      return fallback;
    }
    var s = String(raw).trim();
    var n = Number(s);
    if (s === '' || !Number.isFinite(n)) {
      pushPathError(errors, path, '需为数字（当前输入：' + clipText(s, 24) + '）');
      return fallback;
    }
    return n;
  }

  /**
   * 把表单草稿转成严格契约对象；错误路径相对事件根。
   * @returns {{ok:boolean, errors:Array, event:object|null}}
   */
  function draftToEvent(draft) {
    var errors = [];
    if (!isPlainObject(draft)) {
      return { ok: false, errors: [{ path: '$', message: '草稿必须为对象' }], event: null };
    }
    var d = draft;

    var eventId = String(d.eventId === undefined || d.eventId === null ? '' : d.eventId).trim();
    var name = String(d.name === undefined || d.name === null ? '' : d.name).trim();
    var description = d.description === undefined || d.description === null ? '' : String(d.description);
    var category = d.category === undefined || d.category === null ? '' : d.category;
    var tagsText = d.tagsText === undefined || d.tagsText === null ? '' : String(d.tagsText);
    var tags = tagsText.split(/[,，]/).map(function (s) { return s.trim(); }).filter(function (s) { return s !== ''; });
    var icon = String(d.icon === undefined || d.icon === null ? '' : d.icon).trim();
    var background = String(d.background === undefined || d.background === null ? '' : d.background).trim();
    var visuals;
    if (icon !== '' || background !== '') {
      visuals = {};
      if (icon !== '') visuals.icon = icon;
      if (background !== '') visuals.background = background;
    }

    var priority = draftInt(d.priority, 'priority', errors, 0);
    var durationMinutes = draftInt(d.durationMinutes, 'durationMinutes', errors, 1);
    var cooldownDays = draftInt(d.cooldownDays, 'cooldownDays', errors, 0);

    var triggerType = d.triggerType;
    if (triggerType !== 'scheduled' && triggerType !== 'random') {
      pushPathError(errors, 'trigger.type', '需为 scheduled 或 random');
      triggerType = 'scheduled';
    }

    var rawConditions = Array.isArray(d.conditions) ? d.conditions : [];
    var conditions = rawConditions.map(function (c, i) {
      var row = isPlainObject(c) ? c : {};
      var fallback = row.type === 'min_shop_level' ? 1 : 0;
      var value = draftInt(row.value, 'trigger.conditions[' + i + '].value', errors, fallback);
      return { type: row.type, value: value };
    });

    var rawEffects = Array.isArray(d.effects) ? d.effects : [];
    var effects = rawEffects.map(function (e, i) {
      var row = isPlainObject(e) ? e : {};
      var def = getEffectTypeDef(row.type);
      var value = draftNumber(row.value, 'effects[' + i + '].value', errors, 1);
      var out = {
        type: row.type,
        targetId: row.targetId === undefined || row.targetId === null ? '' : String(row.targetId),
        value: value
      };
      if (def && def.hasArchetype && row.archetypeId) out.archetypeId = String(row.archetypeId);
      return out;
    });

    var trigger;
    if (triggerType === 'random') {
      var chanceBps = draftInt(d.chanceBps, 'trigger.chanceBps', errors, 1);
      var interval = draftInt(d.checkIntervalMinutes, 'trigger.checkIntervalMinutes', errors, 60);
      trigger = { type: 'random', chanceBps: chanceBps, checkIntervalMinutes: interval, conditions: conditions };
    } else {
      var season = d.season === undefined || d.season === null ? '' : d.season;
      var dayStart = draftInt(d.dayStart, 'trigger.dayRange', errors, 1);
      var dayEnd = draftInt(d.dayEnd, 'trigger.dayRange', errors, 1);
      var timeMin = timeToMinute(d.startTime);
      if (timeMin === null) {
        pushPathError(errors, 'trigger.startMinuteOfDay', '需填写有效时刻（HH:MM，00:00–23:59）');
        timeMin = 480;
      }
      trigger = {
        type: 'scheduled',
        season: season,
        dayRange: [dayStart, dayEnd],
        startMinuteOfDay: timeMin,
        conditions: conditions
      };
    }

    var candidate = {
      schemaVersion: SCHEMA_VERSION,
      eventId: eventId,
      name: name,
      category: category,
      description: description,
      priority: priority,
      durationMinutes: durationMinutes,
      trigger: trigger,
      effects: effects,
      tags: tags,
      cooldownDays: cooldownDays
    };
    if (visuals) candidate.visuals = visuals;

    var checked = validateEvent(candidate);
    var merged = errors.slice();
    checked.errors.forEach(function (e) {
      if (!merged.some(function (m) { return m.path === e.path; })) merged.push(e);
    });
    if (merged.length === 0 && checked.ok) {
      return { ok: true, errors: [], event: checked.event };
    }
    return { ok: false, errors: merged, event: null };
  }

  /** 契约事件（或已校验事件）-> 表单草稿；保留未启用触发分支的默认值。 */
  function eventToDraft(event) {
    var t = event && event.trigger ? event.trigger : {};
    var isRandom = t.type === 'random';
    var visuals = event && event.visuals ? event.visuals : {};
    return {
      eventId: event && event.eventId !== undefined ? String(event.eventId) : '',
      name: event && event.name !== undefined ? String(event.name) : '',
      category: event && event.category !== undefined ? String(event.category) : 'market',
      description: event && event.description !== undefined ? String(event.description) : '',
      priority: String(event && event.priority !== undefined ? event.priority : DRAFT_DEFAULTS.priority),
      durationMinutes: String(event && event.durationMinutes !== undefined ? event.durationMinutes : DRAFT_DEFAULTS.durationMinutes),
      cooldownDays: String(event && event.cooldownDays !== undefined ? event.cooldownDays : DRAFT_DEFAULTS.cooldownDays),
      tagsText: Array.isArray(event && event.tags) ? event.tags.join(', ') : '',
      icon: visuals.icon ? String(visuals.icon) : '',
      background: visuals.background ? String(visuals.background) : '',
      triggerType: isRandom ? 'random' : 'scheduled',
      season: !isRandom && t.season ? String(t.season) : DRAFT_DEFAULTS.season,
      dayStart: String(!isRandom && Array.isArray(t.dayRange) ? t.dayRange[0] : DRAFT_DEFAULTS.dayStart),
      dayEnd: String(!isRandom && Array.isArray(t.dayRange) ? t.dayRange[1] : DRAFT_DEFAULTS.dayEnd),
      startTime: !isRandom ? (minuteToTime(t.startMinuteOfDay) || DRAFT_DEFAULTS.startTime) : DRAFT_DEFAULTS.startTime,
      chanceBps: String(isRandom ? t.chanceBps : DRAFT_DEFAULTS.chanceBps),
      checkIntervalMinutes: String(isRandom ? t.checkIntervalMinutes : DRAFT_DEFAULTS.checkIntervalMinutes),
      conditions: Array.isArray(t.conditions) ? t.conditions.map(function (c) {
        return { type: c.type, value: String(c.value) };
      }) : [],
      effects: Array.isArray(event && event.effects) ? event.effects.map(function (e) {
        return { type: e.type, targetId: e.targetId, value: String(e.value), archetypeId: e.archetypeId || '' };
      }) : []
    };
  }

  function createEmptyDraft(options) {
    options = options || {};
    var category = EVENT_CATEGORY_IDS.indexOf(options.category) !== -1 ? options.category : 'market';
    return {
      eventId: options.eventId || '',
      name: options.name || '新事件',
      category: category,
      description: '',
      priority: DRAFT_DEFAULTS.priority,
      durationMinutes: DRAFT_DEFAULTS.durationMinutes,
      cooldownDays: DRAFT_DEFAULTS.cooldownDays,
      tagsText: '',
      icon: '',
      background: '',
      triggerType: DRAFT_DEFAULTS.triggerType,
      season: DRAFT_DEFAULTS.season,
      dayStart: DRAFT_DEFAULTS.dayStart,
      dayEnd: DRAFT_DEFAULTS.dayEnd,
      startTime: DRAFT_DEFAULTS.startTime,
      chanceBps: DRAFT_DEFAULTS.chanceBps,
      checkIntervalMinutes: DRAFT_DEFAULTS.checkIntervalMinutes,
      conditions: [],
      effects: [
        { type: 'category_demand_multiplier', targetId: 'category_drinks', value: '1.20', archetypeId: '' }
      ]
    };
  }

  function isDraftShape(draft) {
    if (!isPlainObject(draft)) return false;
    for (var i = 0; i < DRAFT_STRING_FIELDS.length; i++) {
      if (typeof draft[DRAFT_STRING_FIELDS[i]] !== 'string') return false;
    }
    if (!Array.isArray(draft.conditions) || !draft.conditions.every(function (c) {
      return isPlainObject(c) && typeof c.type === 'string' && typeof c.value === 'string';
    })) return false;
    if (!Array.isArray(draft.effects) || !draft.effects.every(function (e) {
      return isPlainObject(e) && typeof e.type === 'string' && typeof e.targetId === 'string' &&
        typeof e.value === 'string' && typeof e.archetypeId === 'string';
    })) return false;
    return true;
  }

  /* ------------------------------------------------------------------ *
   * 4. ID 生成、复制、版本号与文件名
   * ------------------------------------------------------------------ */

  function existingIdSet(existingIds) {
    var set = Object.create(null);
    (existingIds || []).forEach(function (id) { set[id] = true; });
    return set;
  }

  function slugFromName(name) {
    var s = String(name || '').normalize('NFKD').toLowerCase()
      .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!s) return '';
    var letters = s.match(/[a-z]/g);
    if (!letters || letters.length < 2) return '';
    s = 'event_' + s;
    if (s.length > 60) s = s.slice(0, 60).replace(/_+$/g, '');
    return s;
  }

  function uniqueIdFromBase(base, existingSet) {
    var b = base.slice(0, 60).replace(/_+$/g, '');
    if (!EVENT_ID_RE.test(b)) b = 'event_item';
    if (!existingSet[b]) return b;
    for (var n = 2; n < 100000; n++) {
      var suffix = '_' + n;
      var cand = b.slice(0, 64 - suffix.length).replace(/_+$/g, '') + suffix;
      if (EVENT_ID_RE.test(cand) && !existingSet[cand]) return cand;
    }
    return 'event_fallback';
  }

  /**
   * 从名称生成事件 ID：ASCII 名称 -> event_<slug>；中文/不可用名称 -> event_<category>_001。
   * 自动避开已有 ID。
   */
  function generateEventId(name, category, existingIds) {
    var set = existingIdSet(existingIds);
    var slug = slugFromName(name);
    if (slug) return uniqueIdFromBase(slug, set);
    var cat = EVENT_CATEGORY_IDS.indexOf(category) !== -1 ? category : 'market';
    for (var n = 1; n < 100000; n++) {
      var seq = n < 1000 ? String(n).padStart(3, '0') : String(n);
      var cand = 'event_' + cat + '_' + seq;
      if (!set[cand]) return cand;
    }
    return 'event_' + cat + '_99999';
  }

  /** 为复制/冲突自动生成新 ID：_copy、_copy2、_copy3…，不超 64 字符。 */
  function nextCopyId(eventId, existingIds) {
    var set = existingIdSet(existingIds);
    var base = String(eventId || '').replace(/_+$/g, '');
    if (!base) base = 'event_copy';
    var first = base.slice(0, 64 - 5).replace(/_+$/g, '') + '_copy';
    if (EVENT_ID_RE.test(first) && !set[first]) return first;
    for (var n = 2; n < 100000; n++) {
      var suffix = '_copy' + n;
      var cand = base.slice(0, 64 - suffix.length).replace(/_+$/g, '') + suffix;
      if (EVENT_ID_RE.test(cand) && !set[cand]) return cand;
    }
    return 'event_copy';
  }

  /** 复制事件时给名称追加「（副本）」，不超 40 字。 */
  function makeCopyName(name) {
    var suffix = '（副本）';
    var chars = Array.from(String(name || ''));
    if (chars.length + suffix.length <= LIMITS.nameMax) return chars.join('') + suffix;
    return chars.slice(0, LIMITS.nameMax - suffix.length).join('') + suffix;
  }

  function isValidPackVersion(value) {
    return typeof value === 'string' && PACK_VERSION_RE.test(value);
  }

  function bumpPatch(packVersion) {
    var m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(packVersion || ''));
    if (!m) return null;
    return m[1] + '.' + m[2] + '.' + (Number(m[3]) + 1);
  }

  function formatDateStamp(date) {
    var d = date instanceof Date ? date : new Date();
    var y = String(d.getFullYear());
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + m + day;
  }

  function buildExportFileName(kind, eventId, date) {
    var stamp = formatDateStamp(date);
    if (kind === 'pack') return 'town-shop-events-ping-' + stamp + '.json';
    return 'town-shop-event-' + eventId + '-' + stamp + '.json';
  }

  /* ------------------------------------------------------------------ *
   * 5. 展示格式化 & 描述
   * ------------------------------------------------------------------ */

  function trimNum(n, digits) {
    var d = digits === undefined ? 2 : digits;
    var fixed = Number(n).toFixed(d);
    return String(Number(fixed));
  }

  function formatMultiplier(n) {
    if (!Number.isFinite(n)) return String(n);
    var s = Number(n).toFixed(3);
    if (s.endsWith('0')) s = Number(n).toFixed(2);
    return s;
  }

  function formatChanceBps(bps) {
    return (Number(bps) / 100).toFixed(2) + '%';
  }

  function minuteToTime(minute) {
    if (!Number.isInteger(minute) || minute < 0 || minute > 1439) return '';
    return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
  }

  function timeToMinute(value) {
    if (typeof value !== 'string') return null;
    var m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
    if (!m) return null;
    var h = Number(m[1]);
    var min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }

  /** 「4320 分钟 = 72 小时 = 3 天」；不能整除时用 ≈。 */
  function formatDurationBreakdown(minutes) {
    var n = Number(minutes);
    if (!Number.isFinite(n) || n <= 0) return '';
    var parts = [n + ' 分钟'];
    var h = n / 60;
    var d = n / 1440;
    parts.push((Number.isInteger(h) ? '= ' : '≈ ') + trimNum(h, 4) + ' 小时');
    parts.push((Number.isInteger(d) ? '= ' : '≈ ') + trimNum(d, 4) + ' 天');
    return parts.join(' ');
  }

  /** 「3 天」「12 小时」「1 小时 30 分钟」「45 分钟」 */
  function formatDurationShort(minutes) {
    var n = Number(minutes);
    if (!Number.isFinite(n) || n <= 0) return '0 分钟';
    if (n % 1440 === 0) return (n / 1440) + ' 天';
    if (n >= 1440) {
      var days = Math.floor(n / 1440);
      var remH = Math.floor((n % 1440) / 60);
      var remM = n % 60;
      var out = days + ' 天';
      if (remH > 0) out += ' ' + remH + ' 小时';
      if (remM > 0) out += ' ' + remM + ' 分钟';
      return out;
    }
    if (n % 60 === 0) return (n / 60) + ' 小时';
    if (n > 60) return Math.floor(n / 60) + ' 小时 ' + (n % 60) + ' 分钟';
    return n + ' 分钟';
  }

  function formatYuan(cents) {
    return '¥' + (Number(cents) / 100).toFixed(2);
  }

  /* ------------------------------------------------------------------ *
   * 6. 仿真历法：四季 × 28 日（每年 112 日，从第 1 年春季第 1 日 00:00 起）
   * ------------------------------------------------------------------ */

  function seasonIndex(season) {
    return SEASON_IDS.indexOf(season);
  }

  function absMinuteFromClock(season, day, minuteOfDay) {
    var si = seasonIndex(season);
    if (si === -1 || !Number.isInteger(day) || day < 1 || day > 28 ||
        !Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay > 1439) {
      throw new Error('Invalid clock: ' + season + ' day ' + day + ' minute ' + minuteOfDay);
    }
    return si * MINUTES_PER_SEASON + (day - 1) * MINUTES_PER_DAY + minuteOfDay;
  }

  function clockFromAbsMinute(absMinute) {
    var a = Math.floor(absMinute);
    if (!Number.isFinite(a) || a < 0) throw new Error('Invalid absolute minute: ' + absMinute);
    var year = Math.floor(a / MINUTES_PER_YEAR) + 1;
    var rem = a % MINUTES_PER_YEAR;
    var si = Math.floor(rem / MINUTES_PER_SEASON);
    var remS = rem % MINUTES_PER_SEASON;
    var day = Math.floor(remS / MINUTES_PER_DAY) + 1;
    var minuteOfDay = remS % MINUTES_PER_DAY;
    var hour = Math.floor(minuteOfDay / 60);
    var minute = minuteOfDay % 60;
    var season = SEASONS[si];
    var prefix = year > 1 ? '第' + year + '年 · ' : '';
    return {
      absMinute: a,
      year: year,
      season: season.id,
      seasonName: season.name,
      seasonShort: season.short,
      day: day,
      minuteOfDay: minuteOfDay,
      hour: hour,
      minute: minute,
      timeLabel: String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0'),
      dayLabel: season.name + ' 第' + day + '日',
      label: prefix + season.name + ' 第' + day + '日 ' + String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0')
    };
  }

  function getScheduledWindow(event) {
    if (!event || !event.trigger || event.trigger.type !== 'scheduled') return null;
    var t = event.trigger;
    var startAbs = absMinuteFromClock(t.season, t.dayRange[0], t.startMinuteOfDay);
    var endAbs = startAbs + event.durationMinutes;
    var latestStartAbs = absMinuteFromClock(t.season, t.dayRange[1], t.startMinuteOfDay);
    return {
      startAbs: startAbs,
      endAbs: endAbs,
      latestStartAbs: latestStartAbs,
      startClock: clockFromAbsMinute(startAbs),
      endClock: clockFromAbsMinute(endAbs),
      latestStartClock: clockFromAbsMinute(latestStartAbs)
    };
  }

  /* ------------------------------------------------------------------ *
   * 7. 条件文本与判定
   * ------------------------------------------------------------------ */

  function describeCondition(condition) {
    if (!condition) return '';
    var v = condition.value;
    switch (condition.type) {
      case 'min_completed_orders': return '累计完成订单数 ≥ ' + v + ' 单';
      case 'min_shop_level': return '小店等级 ≥ ' + v + ' 级';
      case 'min_wallet_cents': return '钱包余额 ≥ ' + v + ' 分（' + formatYuan(v) + '）';
      case 'max_wallet_cents': return '钱包余额 ≤ ' + v + ' 分（' + formatYuan(v) + '）';
      default: return String(condition.type) + ' = ' + v;
    }
  }

  function conditionShort(condition) {
    if (!condition) return '';
    switch (condition.type) {
      case 'min_completed_orders': return '完成订单 ≥ ' + condition.value;
      case 'min_shop_level': return '小店等级 ≥ ' + condition.value;
      case 'min_wallet_cents': return '钱包 ≥ ' + formatYuan(condition.value) + '（' + condition.value + ' 分）';
      case 'max_wallet_cents': return '钱包 ≤ ' + formatYuan(condition.value) + '（' + condition.value + ' 分）';
      default: return String(condition.type) + ' = ' + condition.value;
    }
  }

  function conditionActual(context, type) {
    var ctx = context || {};
    switch (type) {
      case 'min_completed_orders': return ctx.completedOrders;
      case 'min_shop_level': return ctx.shopLevel;
      case 'min_wallet_cents':
      case 'max_wallet_cents': return ctx.walletCents;
      default: return undefined;
    }
  }

  function describeConditionFailure(condition, actual) {
    var v = condition.value;
    switch (condition.type) {
      case 'min_completed_orders':
        return '累计完成订单数需 ≥ ' + v + ' 单（当前 ' + actual + ' 单）';
      case 'min_shop_level':
        return '小店等级需 ≥ ' + v + ' 级（当前 ' + actual + ' 级）';
      case 'min_wallet_cents':
        return '钱包余额需 ≥ ' + v + ' 分（' + formatYuan(v) + '，当前 ' + actual + ' 分）';
      case 'max_wallet_cents':
        return '钱包余额需 ≤ ' + v + ' 分（' + formatYuan(v) + '，当前 ' + actual + ' 分）';
      default:
        return condition.type + ' 未满足（当前 ' + actual + '）';
    }
  }

  /**
   * 评估 conditions（全部满足才通过）。context: {completedOrders, shopLevel, walletCents}
   */
  function evaluateConditions(conditions, context) {
    var ctx = context || {};
    var failures = [];
    (conditions || []).forEach(function (c) {
      var actual = conditionActual(ctx, c.type);
      var ok = true;
      if (c.type === 'min_completed_orders' || c.type === 'min_shop_level' || c.type === 'min_wallet_cents') {
        ok = typeof actual === 'number' && actual >= c.value;
      } else if (c.type === 'max_wallet_cents') {
        ok = typeof actual === 'number' && actual <= c.value;
      }
      if (!ok) {
        failures.push({
          type: c.type,
          value: c.value,
          actual: actual,
          message: describeConditionFailure(c, actual)
        });
      }
    });
    return { ok: failures.length === 0, failures: failures };
  }

  /** 给测试面板一个能满足全部条件的最小上下文；互相冲突时返回 ok:false。 */
  function suggestContext(conditions) {
    var orders = 0;
    var level = 1;
    var minWallet = null;
    var maxWallet = null;
    (conditions || []).forEach(function (c) {
      if (c.type === 'min_completed_orders') orders = Math.max(orders, c.value);
      else if (c.type === 'min_shop_level') level = Math.max(level, c.value);
      else if (c.type === 'min_wallet_cents') minWallet = minWallet === null ? c.value : Math.max(minWallet, c.value);
      else if (c.type === 'max_wallet_cents') maxWallet = maxWallet === null ? c.value : Math.min(maxWallet, c.value);
    });
    var wallet = minWallet !== null ? minWallet : 0;
    if (maxWallet !== null && wallet > maxWallet) {
      return {
        ok: false,
        reason: '钱包条件互相冲突：下限 ' + minWallet + ' 分大于上限 ' + maxWallet + ' 分，无法同时满足',
        context: { completedOrders: orders, shopLevel: level, walletCents: wallet }
      };
    }
    return { ok: true, reason: '', context: { completedOrders: orders, shopLevel: level, walletCents: wallet } };
  }

  /* ------------------------------------------------------------------ *
   * 8. 效果聚合（同类型 + 同 targetId 相乘；supplier_availability 任一 0 停供）
   * ------------------------------------------------------------------ */

  function buildFactors() {
    var categoryDemandBps = {};
    var itemDemandBps = {};
    var priceAcceptanceBps = {};
    var spawnArchetypeWeights = {};
    CATEGORY_TARGETS.forEach(function (t) { categoryDemandBps[t.id] = 1; priceAcceptanceBps[t.id] = 1; });
    ITEM_TARGETS.forEach(function (t) { itemDemandBps[t.id] = 1; });
    ARCHETYPES.forEach(function (a) { spawnArchetypeWeights[a.id] = 1; });
    return {
      categoryDemandBps: categoryDemandBps,
      itemDemandBps: itemDemandBps,
      priceAcceptanceBps: priceAcceptanceBps,
      spawnProbabilityMultiplier: 1,
      spawnArchetypeWeights: spawnArchetypeWeights,
      footfallMultiplier: 1,
      supplierStopped: {}
    };
  }

  /**
   * 聚合一组「同时生效」的事件。倍率全为相乘；供应商任一 0 即 0。
   * 基线：categoryDemandBps / itemDemandBps / priceAcceptanceBps 均为 10000（=1.0），
   *      spawnProbabilityMultiplier / spawnArchetypeWeights / footfallMultiplier 均为 1，
   *      supplierAvailability 均为 1。
   */
  function aggregateEffects(events) {
    var f = buildFactors();
    var list = Array.isArray(events) ? events : [];
    list.forEach(function (event) {
      if (!event || !Array.isArray(event.effects)) return;
      event.effects.forEach(function (eff) {
        if (!eff) return;
        switch (eff.type) {
          case 'category_demand_multiplier':
            if (hasOwn(f.categoryDemandBps, eff.targetId)) f.categoryDemandBps[eff.targetId] *= eff.value;
            break;
          case 'item_demand_multiplier':
            if (hasOwn(f.itemDemandBps, eff.targetId)) f.itemDemandBps[eff.targetId] *= eff.value;
            break;
          case 'category_price_acceptance_multiplier':
            if (hasOwn(f.priceAcceptanceBps, eff.targetId)) f.priceAcceptanceBps[eff.targetId] *= eff.value;
            break;
          case 'customer_spawn_multiplier':
            if (eff.archetypeId) {
              if (hasOwn(f.spawnArchetypeWeights, eff.archetypeId)) {
                f.spawnArchetypeWeights[eff.archetypeId] *= eff.value;
              }
            } else {
              f.spawnProbabilityMultiplier *= eff.value;
            }
            break;
          case 'shop_footfall_multiplier':
            f.footfallMultiplier *= eff.value;
            break;
          case 'supplier_availability':
            if (eff.value === 0) f.supplierStopped[eff.targetId] = true;
            break;
          default:
            break;
        }
      });
    });

    var state = {
      categoryDemandBps: {},
      itemDemandBps: {},
      priceAcceptanceBps: {},
      spawnProbabilityMultiplier: round6(f.spawnProbabilityMultiplier),
      spawnArchetypeWeights: {},
      footfallMultiplier: round6(f.footfallMultiplier),
      supplierAvailability: {}
    };
    CATEGORY_TARGETS.forEach(function (t) {
      state.categoryDemandBps[t.id] = Math.round(10000 * f.categoryDemandBps[t.id] + 1e-9);
      state.priceAcceptanceBps[t.id] = Math.round(10000 * f.priceAcceptanceBps[t.id] + 1e-9);
    });
    ITEM_TARGETS.forEach(function (t) {
      state.itemDemandBps[t.id] = Math.round(10000 * f.itemDemandBps[t.id] + 1e-9);
    });
    ARCHETYPES.forEach(function (a) {
      state.spawnArchetypeWeights[a.id] = round6(f.spawnArchetypeWeights[a.id]);
    });
    SUPPLIER_TARGETS.forEach(function (s) {
      state.supplierAvailability[s.id] = f.supplierStopped[s.id] ? 0 : 1;
    });
    return state;
  }

  function createBaselineState() {
    return aggregateEffects([]);
  }

  function metricValue(state, change) {
    switch (change.group) {
      case 'spawnProbabilityMultiplier': return state.spawnProbabilityMultiplier;
      case 'footfallMultiplier': return state.footfallMultiplier;
      default: return state[change.group][change.id];
    }
  }

  /**
   * 对比基线与状态，返回发生变化的指标。unit: bps | multiplier | availability。
   * group 同时对应聚合器里的字段名，便于运行时对齐。
   */
  function diffEffective(baseline, state) {
    var changes = [];
    CATEGORY_TARGETS.forEach(function (t) {
      if (state.categoryDemandBps[t.id] !== baseline.categoryDemandBps[t.id]) {
        changes.push({
          group: 'categoryDemandBps', id: t.id, key: 'categoryDemandBps.' + t.id,
          label: t.name + '分类需求', short: t.name + '需求',
          baseline: baseline.categoryDemandBps[t.id], value: state.categoryDemandBps[t.id],
          unit: 'bps', factor: state.categoryDemandBps[t.id] / 10000
        });
      }
    });
    ITEM_TARGETS.forEach(function (t) {
      if (state.itemDemandBps[t.id] !== baseline.itemDemandBps[t.id]) {
        changes.push({
          group: 'itemDemandBps', id: t.id, key: 'itemDemandBps.' + t.id,
          label: t.name + '单品需求', short: t.name + '需求',
          baseline: baseline.itemDemandBps[t.id], value: state.itemDemandBps[t.id],
          unit: 'bps', factor: state.itemDemandBps[t.id] / 10000
        });
      }
    });
    CATEGORY_TARGETS.forEach(function (t) {
      if (state.priceAcceptanceBps[t.id] !== baseline.priceAcceptanceBps[t.id]) {
        changes.push({
          group: 'priceAcceptanceBps', id: t.id, key: 'priceAcceptanceBps.' + t.id,
          label: t.name + '价格接受度', short: t.name + '价格接受度',
          baseline: baseline.priceAcceptanceBps[t.id], value: state.priceAcceptanceBps[t.id],
          unit: 'bps', factor: state.priceAcceptanceBps[t.id] / 10000
        });
      }
    });
    if (state.spawnProbabilityMultiplier !== baseline.spawnProbabilityMultiplier) {
      changes.push({
        group: 'spawnProbabilityMultiplier', id: '', key: 'spawnProbabilityMultiplier',
        label: '整体顾客生成概率', short: '整体生成概率',
        baseline: baseline.spawnProbabilityMultiplier, value: state.spawnProbabilityMultiplier,
        unit: 'multiplier', factor: state.spawnProbabilityMultiplier
      });
    }
    ARCHETYPES.forEach(function (a) {
      if (state.spawnArchetypeWeights[a.id] !== baseline.spawnArchetypeWeights[a.id]) {
        changes.push({
          group: 'spawnArchetypeWeights', id: a.id, key: 'spawnArchetypeWeights.' + a.id,
          label: a.name + '顾客生成权重', short: a.name + '生成权重',
          baseline: baseline.spawnArchetypeWeights[a.id], value: state.spawnArchetypeWeights[a.id],
          unit: 'multiplier', factor: state.spawnArchetypeWeights[a.id]
        });
      }
    });
    if (state.footfallMultiplier !== baseline.footfallMultiplier) {
      changes.push({
        group: 'footfallMultiplier', id: '', key: 'footfallMultiplier',
        label: '小店客流', short: '小店客流',
        baseline: baseline.footfallMultiplier, value: state.footfallMultiplier,
        unit: 'multiplier', factor: state.footfallMultiplier
      });
    }
    SUPPLIER_TARGETS.forEach(function (s) {
      if (state.supplierAvailability[s.id] !== baseline.supplierAvailability[s.id]) {
        changes.push({
          group: 'supplierAvailability', id: s.id, key: 'supplierAvailability.' + s.id,
          label: s.name + '供货', short: s.name + '供货',
          baseline: baseline.supplierAvailability[s.id], value: state.supplierAvailability[s.id],
          unit: 'availability', factor: state.supplierAvailability[s.id]
        });
      }
    });
    return changes;
  }

  /** 时间线 chip / 标题用短文本：如「饮料需求 ×1.30」「小店客流 ×0.65」「…停供」。 */
  function changeShortText(change) {
    if (change.unit === 'bps') return change.short + ' ×' + formatMultiplier(change.value / 10000);
    if (change.unit === 'multiplier') return change.short + ' ×' + formatMultiplier(change.value);
    return change.short + ' ' + (change.value === 0 ? '停供' : '正常');
  }

  /** 数值文本：bps 如「13000 bps」；倍率如「×1.30」；供货如「停供」。 */
  function changeValueText(change, value) {
    var v = value === undefined ? change.value : value;
    if (change.unit === 'bps') return v + ' bps';
    if (change.unit === 'multiplier') return '×' + formatMultiplier(v);
    return v === 0 ? '停供' : '正常供货';
  }

  function changeBaselineText(change) {
    if (change.unit === 'bps') return change.baseline + ' bps';
    if (change.unit === 'multiplier') return '×' + formatMultiplier(change.baseline);
    return change.baseline === 0 ? '停供' : '正常供货';
  }

  /* ------------------------------------------------------------------ *
   * 9. 效果文案（预览 / 测试 / 提示共用）
   * ------------------------------------------------------------------ */

  function describeEffect(effect) {
    var def = getEffectTypeDef(effect.type);
    var target = null;
    if (def) target = findById(TARGETS_BY_KIND[def.targetKind], effect.targetId);
    var targetName = target ? target.name : String(effect.targetId);
    var arch = effect.archetypeId ? getArchetype(effect.archetypeId) : null;
    var title = '';
    var short = '';
    var tone = 'neutral';
    switch (effect.type) {
      case 'category_demand_multiplier':
        title = targetName + '分类需求'; short = targetName + '需求'; tone = 'demand'; break;
      case 'item_demand_multiplier':
        title = targetName + '单品需求'; short = targetName + '需求'; tone = 'item'; break;
      case 'category_price_acceptance_multiplier':
        title = targetName + '价格接受度'; short = targetName + '价格接受度'; tone = 'price'; break;
      case 'customer_spawn_multiplier':
        if (arch) { title = arch.name + '顾客生成权重'; short = arch.name + '生成权重'; }
        else { title = '整体顾客生成概率'; short = '整体生成概率'; }
        tone = 'spawn'; break;
      case 'shop_footfall_multiplier':
        title = '小店客流'; short = '小店客流'; tone = 'footfall'; break;
      case 'supplier_availability':
        title = targetName + '供货'; short = targetName + '供货'; tone = 'supply'; break;
      default:
        title = String(effect.type); short = title; tone = 'neutral';
    }
    var valueText;
    if (effect.type === 'supplier_availability') valueText = effect.value === 0 ? '停供' : '正常供货';
    else valueText = '×' + formatMultiplier(effect.value);
    var detailBits = [String(effect.type), String(effect.targetId)];
    if (effect.archetypeId) detailBits.push(String(effect.archetypeId));
    return {
      typeLabel: def ? def.name : String(effect.type),
      description: def ? def.description : '',
      targetName: targetName,
      targetId: effect.targetId,
      archetypeId: effect.archetypeId || null,
      archetypeName: arch ? arch.name : null,
      title: title,
      short: short,
      tone: tone,
      valueText: valueText,
      detail: detailBits.join(' · ')
    };
  }

  /* ------------------------------------------------------------------ *
   * 10. 叠加 / 冲突预览
   * ------------------------------------------------------------------ */

  /**
   * computeStackPreview(currentEvent, allEvents)
   * - 定时事件：按最早触发窗口 [start, end) 与其他定时事件求交；取最早出现重叠的时刻作为 referenceAbs，
   *   聚合该时刻同时生效的全部定时事件（假设条件均满足）。
   * - 随机事件：无固定窗口，只给规则提示；计算单独生效时是否会导致停供。
   */
  function computeStackPreview(currentEvent, allEvents) {
    var all = Array.isArray(allEvents) ? allEvents : [];
    var aloneState = aggregateEffects([currentEvent]);
    var aloneSupplierStopped = aloneState.supplierAvailability.supplier_market === 0;
    if (!currentEvent || !currentEvent.trigger) {
      return { mode: 'random', ruleOnly: true, hasOverlap: false, referenceAbs: null, referenceClock: null, overlapping: [], activeEventIds: [], changes: [], aloneSupplierStopped: aloneSupplierStopped, supplierStopped: aloneSupplierStopped, othersScheduled: 0, othersRandom: 0, currentWindow: null };
    }
    if (currentEvent.trigger.type !== 'scheduled') {
      var othersRandom = 0;
      var othersScheduled = 0;
      all.forEach(function (e) {
        if (!e || !e.trigger || e.eventId === currentEvent.eventId) return;
        if (e.trigger.type === 'random') othersRandom++;
        else if (e.trigger.type === 'scheduled') othersScheduled++;
      });
      return {
        mode: 'random', ruleOnly: true, hasOverlap: false, referenceAbs: null, referenceClock: null,
        overlapping: [], activeEventIds: [currentEvent.eventId], changes: [],
        aloneSupplierStopped: aloneSupplierStopped, supplierStopped: aloneSupplierStopped,
        othersScheduled: othersScheduled, othersRandom: othersRandom, currentWindow: null
      };
    }

    var cw = getScheduledWindow(currentEvent);
    var others = [];
    all.forEach(function (e) {
      if (!e || e === currentEvent || e.eventId === currentEvent.eventId) return;
      if (e.trigger && e.trigger.type === 'scheduled') others.push(e);
    });
    others.sort(function (a, b) { return getScheduledWindow(a).startAbs - getScheduledWindow(b).startAbs; });

    var candidates = [cw.startAbs];
    others.forEach(function (e) {
      var w = getScheduledWindow(e);
      if (w.startAbs >= cw.startAbs && w.startAbs < cw.endAbs) candidates.push(w.startAbs);
    });
    candidates.sort(function (a, b) { return a - b; });

    var referenceAbs = cw.startAbs;
    var activeEvents = null;
    for (var ci = 0; ci < candidates.length; ci++) {
      var t = candidates[ci];
      if (t < cw.startAbs || t >= cw.endAbs) continue;
      var act = [currentEvent];
      others.forEach(function (e) {
        var w = getScheduledWindow(e);
        if (t >= w.startAbs && t < w.endAbs) act.push(e);
      });
      if (act.length > 1) {
        referenceAbs = t;
        activeEvents = act;
        break;
      }
    }
    if (!activeEvents) {
      referenceAbs = cw.startAbs;
      activeEvents = [currentEvent];
      others.forEach(function (e) {
        var w = getScheduledWindow(e);
        if (referenceAbs >= w.startAbs && referenceAbs < w.endAbs) activeEvents.push(e);
      });
    }

    var combinedState = aggregateEffects(activeEvents);
    var rawChanges = diffEffective(createBaselineState(), combinedState);
    var changes = rawChanges.map(function (c) {
      var copy = {};
      Object.keys(c).forEach(function (k) { copy[k] = c[k]; });
      copy.alone = metricValue(aloneState, c);
      return copy;
    });
    var overlapping = activeEvents.slice(1).map(function (e) {
      var w = getScheduledWindow(e);
      return {
        eventId: e.eventId,
        name: e.name,
        startAbs: w.startAbs,
        endAbs: w.endAbs,
        startClock: w.startClock,
        endClock: w.endClock
      };
    });
    return {
      mode: 'scheduled',
      ruleOnly: false,
      hasOverlap: overlapping.length > 0,
      referenceAbs: referenceAbs,
      referenceClock: clockFromAbsMinute(referenceAbs),
      overlapping: overlapping,
      activeEventIds: activeEvents.map(function (e) { return e.eventId; }),
      activeEventNames: activeEvents.map(function (e) { return e.name; }),
      changes: changes,
      baseline: createBaselineState(),
      combinedState: combinedState,
      aloneState: aloneState,
      supplierStopped: combinedState.supplierAvailability.supplier_market === 0,
      aloneSupplierStopped: aloneSupplierStopped,
      othersScheduled: others.length,
      othersRandom: all.filter(function (e) { return e && e.trigger && e.trigger.type === 'random' && e.eventId !== currentEvent.eventId; }).length,
      currentWindow: cw
    };
  }

  /* ------------------------------------------------------------------ *
   * 11. 隔离模拟（固定种子；不读真实时间、不碰存档）
   * ------------------------------------------------------------------ */

  function hashSeed(seed) {
    var s = String(seed);
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function simContextFromOptions(options) {
    var src = options && options.context ? options.context : {};
    return {
      completedOrders: src.completedOrders === undefined ? 0 : src.completedOrders,
      shopLevel: src.shopLevel === undefined ? 1 : src.shopLevel,
      walletCents: src.walletCents === undefined ? 0 : src.walletCents
    };
  }

  /**
   * 隔离模拟单个事件。
   * options: { season?, day?, minuteOfDay?, seed?, context?: {completedOrders, shopLevel, walletCents} }
   * - 定时事件：默认从「最早触发日 startMinuteOfDay」开始；在最早触发时刻触发一次（条件在触发时刻评估），持续 durationMinutes。
   * - 随机事件：默认从春季第 1 日 08:00 开始，按 checkIntervalMinutes 排定检查点，固定种子逐次掷骰；
   *   首次触发后把模拟区间延长到「触发 + 持续时间 + 24h」，以便看到恢复。
   * - 采样：0 → 持续时长 + 24h，60 分钟步进；区间过长时自动加大步长（仍为 60 的倍数，最多约 400 点），并强制包含触发/结束等关键节点。
   * @returns {{ok:boolean, errors?:Array, result?:object}}
   */
  function simulateEvent(event, options) {
    options = options || {};
    var checked = validateEvent(event);
    if (!checked.ok) return { ok: false, errors: checked.errors, result: null };
    var ev = checked.event;
    var errors = [];
    var trig = ev.trigger;

    var season = options.season !== undefined ? options.season : (trig.type === 'scheduled' ? trig.season : 'spring');
    var day = options.day !== undefined ? options.day : (trig.type === 'scheduled' ? trig.dayRange[0] : 1);
    var minuteOfDay = options.minuteOfDay !== undefined ? options.minuteOfDay : (trig.type === 'scheduled' ? trig.startMinuteOfDay : 480);
    if (SEASON_IDS.indexOf(season) === -1) errors.push({ path: 'options.season', message: '需为 spring / summer / autumn / winter 之一' });
    if (!Number.isSafeInteger(day) || day < 1 || day > 28) errors.push({ path: 'options.day', message: '需为 1–28 的整数' });
    if (!Number.isSafeInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay > 1439) errors.push({ path: 'options.minuteOfDay', message: '需为 0–1439 的整数' });
    var ctx = simContextFromOptions(options);
    if (!Number.isSafeInteger(ctx.completedOrders) || ctx.completedOrders < 0) errors.push({ path: 'options.context.completedOrders', message: '需为 ≥ 0 的整数' });
    if (!Number.isSafeInteger(ctx.shopLevel) || ctx.shopLevel < 1) errors.push({ path: 'options.context.shopLevel', message: '需为 ≥ 1 的整数' });
    if (!Number.isSafeInteger(ctx.walletCents) || ctx.walletCents < 0) errors.push({ path: 'options.context.walletCents', message: '需为 ≥ 0 的整数（分）' });
    if (errors.length > 0) return { ok: false, errors: errors, result: null };

    var seed = options.seed === undefined || options.seed === null || String(options.seed) === '' ? DEFAULT_SEED : String(options.seed);
    var simStartAbs = absMinuteFromClock(season, day, minuteOfDay);
    var duration = ev.durationMinutes;
    var cooldownMinutes = ev.cooldownDays * MINUTES_PER_DAY;
    var conditionResult = evaluateConditions(trig.conditions, ctx);

    var windows = [];
    var logs = [];
    var horizonAbs;
    var firstTriggerExtension = false;
    var checkSummary = { scheduled: 0, skippedActive: 0, skippedCooldown: 0, rolled: 0, hits: 0 };
    var firstChecks = [];
    var hitChecks = [];
    var recentChecks = [];
    var checkSeq = 0;
    var MAX_RECORDED_FIRST = 24;
    var MAX_RECORDED_RECENT = 8;

    function recordCheck(entry) {
      checkSeq++;
      var e = { seq: checkSeq, absMinute: entry.absMinute, roll: entry.roll === undefined ? null : entry.roll, outcome: entry.outcome };
      if (firstChecks.length < MAX_RECORDED_FIRST) firstChecks.push(e);
      if (e.outcome === 'hit' && hitChecks.length < 400) hitChecks.push(e);
      recentChecks.push(e);
      if (recentChecks.length > MAX_RECORDED_RECENT) recentChecks.shift();
    }

    if (trig.type === 'scheduled') {
      var sw = getScheduledWindow(ev);
      // 定时事件：推到「事件窗口结束（或晚于窗口的模拟起点）后再观察 24h」
      horizonAbs = Math.max(simStartAbs, sw.startAbs + duration) + 24 * 60;
      if (conditionResult.ok) {
        windows.push({ startAbs: sw.startAbs, endAbs: sw.startAbs + duration, source: 'scheduled' });
        logs.push({ absMinute: sw.startAbs, kind: 'trigger', text: '触发：' + ev.name + ' 生效' });
        logs.push({ absMinute: sw.startAbs + duration, kind: 'end', text: '结束：持续 ' + formatDurationShort(duration) + '，恢复基线' });
      } else {
        logs.push({
          absMinute: sw.startAbs,
          kind: 'condition-fail',
          text: '触发时刻条件未满足：' + conditionResult.failures.map(function (f) { return f.message; }).join('；')
        });
      }
    } else {
      horizonAbs = simStartAbs + duration + 24 * 60;
      if (conditionResult.ok) {
        var interval = trig.checkIntervalMinutes;
        var chance = trig.chanceBps;
        var rng = mulberry32(hashSeed(seed));
        var nextEligibleAbs = -Infinity;
        for (var t = simStartAbs; t <= horizonAbs; t += interval) {
          checkSummary.scheduled++;
          var isActive = false;
          for (var wi = 0; wi < windows.length; wi++) {
            if (t >= windows[wi].startAbs && t < windows[wi].endAbs) { isActive = true; break; }
          }
          if (isActive) {
            checkSummary.skippedActive++;
            continue;
          }
          if (t < nextEligibleAbs) {
            checkSummary.skippedCooldown++;
            recordCheck({ absMinute: t, roll: null, outcome: 'cooldown' });
            continue;
          }
          var roll = rng();
          checkSummary.rolled++;
          var hit = roll * 10000 < chance;
          if (hit) {
            checkSummary.hits++;
            var wStart = t;
            var wEnd = t + duration;
            windows.push({ startAbs: wStart, endAbs: wEnd, source: 'random' });
            nextEligibleAbs = wEnd + cooldownMinutes;
            if (!firstTriggerExtension) {
              firstTriggerExtension = true;
              var extended = wStart + duration + 24 * 60;
              if (extended > horizonAbs) horizonAbs = extended;
            }
            recordCheck({ absMinute: t, roll: roll, outcome: 'hit' });
            logs.push({
              absMinute: wStart,
              kind: 'trigger',
              text: '随机检查命中：roll ' + roll.toFixed(4) + ' < ' + (chance / 10000).toFixed(4) + '，触发 ' + ev.name
            });
            logs.push({
              absMinute: wEnd,
              kind: 'end',
              text: '结束：持续 ' + formatDurationShort(duration) + '，恢复基线'
            });
          } else {
            recordCheck({ absMinute: t, roll: roll, outcome: 'miss' });
          }
        }
      }
    }

    logs.sort(function (a, b) { return a.absMinute - b.absMinute; });

    /* ---- 采样时刻：60 分钟步进；长区间自适应放大，但强制包含窗口/日志边界 ---- */
    var totalSpan = horizonAbs - simStartAbs;
    var step = SIM_STEP_MINUTES;
    var adaptive = false;
    if (totalSpan / step + 1 > MAX_SIM_POINTS) {
      step = Math.ceil((totalSpan / (MAX_SIM_POINTS - 1)) / 60) * 60;
      if (step < 60) step = 60;
      adaptive = true;
    }
    var timeSet = Object.create(null);
    function addTime(t) {
      if (t >= simStartAbs && t <= horizonAbs) timeSet[t] = true;
    }
    for (var ts = simStartAbs; ts <= horizonAbs; ts += step) addTime(ts);
    addTime(horizonAbs);
    windows.forEach(function (w) { addTime(w.startAbs); addTime(w.endAbs); });
    logs.forEach(function (l) { addTime(l.absMinute); });
    var times = Object.keys(timeSet).map(Number).sort(function (a, b) { return a - b; });

    var activeState = aggregateEffects([ev]);
    var activeChanges = diffEffective(createBaselineState(), activeState);

    var points = [];
    var activeAny = false;
    for (var ti = 0; ti < times.length; ti++) {
      var at = times[ti];
      var activeWindow = null;
      for (var wj = 0; wj < windows.length; wj++) {
        if (at >= windows[wj].startAbs && at < windows[wj].endAbs) { activeWindow = windows[wj]; break; }
      }
      var rowLogs = [];
      for (var li = 0; li < logs.length; li++) {
        if (logs[li].absMinute === at) rowLogs.push(logs[li].text);
      }
      if (activeWindow) {
        activeAny = true;
        if (at === simStartAbs && activeWindow.startAbs < simStartAbs) {
          rowLogs.unshift('模拟开始时事件已生效（触发于 ' + clockFromAbsMinute(activeWindow.startAbs).label + '）');
        }
        if (at === horizonAbs) rowLogs.push('模拟结束时事件仍在生效');
      }
      points.push({
        absMinute: at,
        clock: clockFromAbsMinute(at),
        active: !!activeWindow,
        changes: activeWindow ? activeChanges : [],
        logs: rowLogs
      });
    }

    var effectiveChanges = activeAny ? activeChanges : [];
    var clockAt = function (abs) { return clockFromAbsMinute(abs); };
    var windowViews = windows.map(function (w) {
      return {
        startAbs: w.startAbs, endAbs: w.endAbs, source: w.source,
        startClock: clockAt(w.startAbs), endClock: clockAt(w.endAbs)
      };
    });
    var logViews = logs.map(function (l) {
      return { absMinute: l.absMinute, kind: l.kind, text: l.text, clock: clockAt(l.absMinute) };
    });

    /* ---- 关键结论（headline） ---- */
    var headline = [];
    var inRangeWindows = windows.filter(function (w) { return w.endAbs > simStartAbs && w.startAbs <= horizonAbs; });
    if (inRangeWindows.length > 0) {
      var shortDeltas = activeChanges.map(changeShortText).join('、') || '无倍率变化（效果值均为 1）';
      inRangeWindows.slice(0, 4).forEach(function (w) {
        var sLabel = clockAt(w.startAbs).label;
        var eLabel = clockAt(w.endAbs).label;
        var startedBefore = w.startAbs < simStartAbs;
        var prefix = startedBefore ? '模拟开始前已触发（' + sLabel + '）' : sLabel + ' 触发';
        if (w.endAbs <= horizonAbs) {
          headline.push(prefix + ' → ' + shortDeltas + '；' + eLabel + ' 结束 → 恢复基线');
        } else {
          headline.push(prefix + ' → ' + shortDeltas + '；' + eLabel + ' 结束（超出本次模拟区间，最后采样点仍在生效）');
        }
      });
      if (inRangeWindows.length > 4) headline.push('……共触发 ' + inRangeWindows.length + ' 次，仅列出前 4 次。');
    } else if (trig.type === 'scheduled') {
      if (!conditionResult.ok) {
        headline.push('本次模拟未触发：条件未满足（' + conditionResult.failures.map(function (f) { return f.message; }).join('；') + '）。可在「模拟参数 → 条件上下文」中调整后重试。');
      } else {
        var onlyWindow = getScheduledWindow(ev);
        headline.push('本次模拟区间内未生效：事件窗口为 ' + onlyWindow.startClock.label + ' → ' + onlyWindow.endClock.label + '（早于模拟起点）。将「模拟起点」对齐最早触发日后重试。');
      }
    } else if (!conditionResult.ok) {
      headline.push('本次模拟未触发：条件未满足（' + conditionResult.failures.map(function (f) { return f.message; }).join('；') + '）。可在「模拟参数 → 条件上下文」中调整后重试。');
    } else {
      headline.push('本次模拟未触发：' + checkSummary.rolled + ' 次有效检查均未命中（chanceBps ' + trig.chanceBps + '，种子 ' + seed + '）。可更换种子重试。');
    }

    var checkEntriesMap = Object.create(null);
    firstChecks.concat(hitChecks, recentChecks).forEach(function (e) { checkEntriesMap[e.seq] = e; });
    var checkEntries = Object.keys(checkEntriesMap).map(function (k) { return checkEntriesMap[k]; })
      .sort(function (a, b) { return a.seq - b.seq; });
    var checksTruncated = checkSeq > checkEntries.length;

    var outcome;
    if (inRangeWindows.length > 0) outcome = 'triggered';
    else if (!conditionResult.ok) outcome = 'condition-failed';
    else if (trig.type === 'scheduled') outcome = 'outside-window';
    else outcome = 'not-triggered';

    var summary = {
      outcome: outcome,
      simStartAbs: simStartAbs,
      simStartClock: clockAt(simStartAbs),
      horizonAbs: horizonAbs,
      horizonClock: clockAt(horizonAbs),
      stepMinutes: step,
      adaptiveStep: adaptive,
      sampleCount: points.length,
      activePoints: points.filter(function (p) { return p.active; }).length,
      triggerCount: inRangeWindows.length,
      totalWindows: windows.length,
      seed: seed,
      conditionFailures: conditionResult.failures,
      adaptiveLimit: MAX_SIM_POINTS
    };

    var result = {
      ok: true,
      eventId: ev.eventId,
      name: ev.name,
      triggerType: trig.type,
      params: {
        season: season, day: day, minuteOfDay: minuteOfDay,
        simStartAbs: simStartAbs, simStartClock: clockAt(simStartAbs),
        seed: seed, context: ctx,
        durationMinutes: duration, cooldownDays: ev.cooldownDays
      },
      horizonAbs: horizonAbs,
      horizonClock: clockAt(horizonAbs),
      stepMinutes: step,
      adaptiveStep: adaptive,
      points: points,
      windows: windowViews,
      logs: logViews,
      checks: {
        summary: checkSummary,
        entries: checkEntries,
        truncated: checksTruncated,
        intervalMinutes: trig.type === 'random' ? trig.checkIntervalMinutes : null,
        chanceBps: trig.type === 'random' ? trig.chanceBps : null
      },
      baseline: createBaselineState(),
      activeState: activeAny ? activeState : createBaselineState(),
      changes: effectiveChanges,
      headline: headline,
      summary: summary
    };
    return { ok: true, errors: [], result: result };
  }

  /* ------------------------------------------------------------------ *
   * 12. 导出辅助
   * ------------------------------------------------------------------ */

  function buildPack(packVersion, events) {
    return {
      schemaVersion: SCHEMA_VERSION,
      packVersion: packVersion,
      events: Array.isArray(events) ? events.slice() : []
    };
  }

  function safeStringify(value) {
    return JSON.stringify(value, null, 2) + '\n';
  }

  /* ------------------------------------------------------------------ *
   * 13. 导出 API
   * ------------------------------------------------------------------ */

  return {
    // constants
    SCHEMA_VERSION: SCHEMA_VERSION,
    EVENT_ID_RE: EVENT_ID_RE,
    VISUAL_ID_RE: VISUAL_ID_RE,
    PACK_VERSION_RE: PACK_VERSION_RE,
    TAG_RE: TAG_RE,
    LIMITS: LIMITS,
    EVENT_CATEGORIES: EVENT_CATEGORIES,
    EVENT_CATEGORY_IDS: EVENT_CATEGORY_IDS,
    SEASONS: SEASONS,
    SEASON_IDS: SEASON_IDS,
    DAYS_PER_SEASON: DAYS_PER_SEASON,
    MINUTES_PER_DAY: MINUTES_PER_DAY,
    MINUTES_PER_YEAR: MINUTES_PER_YEAR,
    CATEGORY_TARGETS: CATEGORY_TARGETS,
    ITEM_TARGETS: ITEM_TARGETS,
    SHOP_TARGETS: SHOP_TARGETS,
    SUPPLIER_TARGETS: SUPPLIER_TARGETS,
    ARCHETYPES: ARCHETYPES,
    ARCHETYPE_IDS: ARCHETYPE_IDS,
    CONDITIONS: CONDITIONS,
    CONDITION_IDS: CONDITION_IDS,
    EFFECT_TYPES: EFFECT_TYPES,
    EFFECT_TYPE_IDS: EFFECT_TYPE_IDS,
    TARGETS_BY_KIND: TARGETS_BY_KIND,
    TARGET_KIND_LABEL: TARGET_KIND_LABEL,
    SAMPLE_PACK_VERSION: SAMPLE_PACK_VERSION,
    DEFAULT_SEED: DEFAULT_SEED,
    SIM_STEP_MINUTES: SIM_STEP_MINUTES,
    MAX_SIM_POINTS: MAX_SIM_POINTS,
    DRAFT_DEFAULTS: DRAFT_DEFAULTS,

    // lookups
    getEventCategory: getEventCategory,
    getSeason: getSeason,
    getConditionDef: getConditionDef,
    getEffectTypeDef: getEffectTypeDef,
    getArchetype: getArchetype,
    allowedTargetsFor: allowedTargetsFor,
    getSamples: getSamples,
    getSampleEvents: getSamples,

    // validation / import
    validateEvent: validateEvent,
    validatePack: validatePack,
    validateEventsArray: validateEventsArray,
    validateImportPayload: validateImportPayload,
    parseImportText: parseImportText,

    // draft conversion / ids
    draftToEvent: draftToEvent,
    eventToDraft: eventToDraft,
    createEmptyDraft: createEmptyDraft,
    isDraftShape: isDraftShape,
    generateEventId: generateEventId,
    nextCopyId: nextCopyId,
    makeCopyName: makeCopyName,
    isValidPackVersion: isValidPackVersion,
    bumpPatch: bumpPatch,
    buildExportFileName: buildExportFileName,
    formatDateStamp: formatDateStamp,
    buildPack: buildPack,
    safeStringify: safeStringify,

    // formatting
    formatMultiplier: formatMultiplier,
    formatChanceBps: formatChanceBps,
    formatDurationBreakdown: formatDurationBreakdown,
    formatDurationShort: formatDurationShort,
    formatYuan: formatYuan,
    minuteToTime: minuteToTime,
    timeToMinute: timeToMinute,
    charLength: charLength,
    trimNum: trimNum,
    clockFromAbsMinute: clockFromAbsMinute,
    absMinuteFromClock: absMinuteFromClock,
    getScheduledWindow: getScheduledWindow,
    describeCondition: describeCondition,
    conditionShort: conditionShort,
    describeEffect: describeEffect,

    // conditions / effects / preview
    evaluateConditions: evaluateConditions,
    suggestContext: suggestContext,
    aggregateEffects: aggregateEffects,
    createBaselineState: createBaselineState,
    diffEffective: diffEffective,
    metricValue: metricValue,
    changeShortText: changeShortText,
    changeValueText: changeValueText,
    changeBaselineText: changeBaselineText,
    computeStackPreview: computeStackPreview,

    // simulation
    simulateEvent: simulateEvent,
    hashSeed: hashSeed,
    mulberry32: mulberry32
  };
});

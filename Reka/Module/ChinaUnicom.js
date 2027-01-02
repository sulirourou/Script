// Reka 适配层：拉取原脚本执行，ctx.env/ctx.http/ctx.storage/ctx.notify 映射到 reka API
const SRC = "https://raw.githubusercontent.com/moyuzaime/egern/main/ChinaUnicom/ChinaUnicom_Widget.js";
export default async function (ctx) {
  const env = {};
  for (const [k, v] of Object.entries(ctx.args || {})) env[k] = typeof v === "boolean" ? String(v) : v;
  for (const k of ["cuCapture","cuMiniCapture","cuGeneralFlow","cuDirectionalFlow","cuCaptureNotice","cuPlanNotice"]) if (!env[k]) env[k] = "true";
  if (!env.cuUiStyle || env.cuUiStyle === "classic") env.cuUiStyle = "dash"; // 统一仪表盘版（同移动/电信卡片）
  if (!env.cuDebug) env.cuDebug = "false";
  const store = {
    get: (k) => { const v = reka.store.get(k); return v == null ? null : v; },
    set: (k, v) => reka.store.set(k, v),
    delete: (k) => reka.store.set(k, null),
    getJSON: (k) => { try { const v = reka.store.get(k); return v == null ? null : (typeof v === "string" ? JSON.parse(v) : v); } catch (_) { return null; } },
    setJSON: (k, v) => reka.store.set(k, JSON.stringify(v)),
  };
  const http = {};
  for (const m of ["get", "post", "put", "delete", "patch", "head"]) {
    http[m] = async (url, opts = {}) => {
      const r = await reka.fetch(url, { method: m.toUpperCase(), headers: opts.headers || {}, body: opts.body, policy: "direct" });
      const text = await r.text();
      return { status: r.status, headers: r.headers || {}, body: text, text: async () => text, json: async () => JSON.parse(text), arrayBuffer: async () => new TextEncoder().encode(text).buffer };
    };
  }
  const ectx = {
    env, storage: store, http,
    notify: (o) => reka.notify(o.title || "", o.body || o.subtitle || ""),
    widgetFamily: "systemLarge",
    request: ctx.request ? { url: ctx.request.url, method: ctx.request.method, headers: ctx.request.headers && ctx.request.headers.toObject ? ctx.request.headers.toObject() : (ctx.request.headers || {}), body: ctx.request.body } : undefined,
    response: ctx.response ? { status: ctx.response.status, headers: ctx.response.headers && ctx.response.headers.toObject ? ctx.response.headers.toObject() : (ctx.response.headers || {}), body: ctx.response.body } : undefined,
  };
  let code = reka.store.get("cu_src_cache_v2");
  const ts = Number(reka.store.get("cu_src_cache_v2_ts") || 0);
  if (!code || Date.now() - ts > 21600000) {
    // 拉取兜底（2027-01-02 三家白屏教训）：先按规则走（GitHub 多半走代理），
    // 再直连；都失败用旧缓存，绝不因一次拉取失败白屏
    for (const opt of [{ timeout: 10 }, { policy: "direct", timeout: 10 }]) {
      try {
        const fresh = await (await reka.fetch(SRC, opt)).text();
        if (fresh && fresh.length > 1000 && fresh.includes("export default")) {
          code = fresh;
          reka.store.set("cu_src_cache_v2", code);
          reka.store.set("cu_src_cache_v2_ts", String(Date.now()));
          break;
        }
      } catch (_) {}
    }
    if (!code) code = reka.store.get("cu_src_cache"); // v1 旧缓存兜底
  }
  if (!code) throw new Error("原作者脚本拉取失败且无缓存，请稍后刷新");
  code = code.split(" ✓").join(""); // 去勾（ye 2027-01-02）
  // 截取原脚本数据 ds，适配层按移动版式重建（ye 2027-01-02：联通没抄对）
  code = code.replace("return uiStyle === 'dash' ? buildDash(family, title, ds) : buildIos(family, title, ds);",
    "globalThis.__cu_ds = ds; globalThis.__cu_title = title; return buildDash(family, title, ds);");
  const fn = new Function(code.replace(/export\s+default\s+/, "return ") )();
  const __view = await fn(ectx);
  const __mds = __feedMobileDs(globalThis.__cu_ds, ectx);
  return __withCards(__mds ? __m_buildLarge(globalThis.__cu_title || '中国联通', __mds, false, ectx) : __recolorView(__view));
}

// 桌面小组件结构化卡片：从面板视图文字中提取 标签/数值 对
function __cardsFromView(view) {
  const texts = [];
  const walk = n => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'text' && n.text) texts.push(String(n.text).trim());
    (n.children || []).forEach(walk);
  };
  walk(view);
  const cards = [], used = new Set();
  const isNum = t => /^[¥$]?-?[\d.,]+\s*(%|ms|Mbps|GB|MB|KB|元|天|分)?$/i.test(t) || /^\d+\.\d+\.\d+\.\d+$/.test(t);
  for (let i = 0; i < texts.length && cards.length < 8; i++) {
    const t = texts[i];
    if (used.has(i) || !isNum(t)) continue;
    let label = '';
    for (let j = i - 1; j >= 0 && j >= i - 2; j--) {
      if (!used.has(j) && !isNum(texts[j]) && texts[j].length <= 12 && !/更新|^\d{2}-\d{2}/.test(texts[j])) { label = texts[j]; used.add(j); break; }
    }
    if (!label) continue;
    used.add(i);
    let sub = '';
    if (i + 1 < texts.length && /^[▲▼↑↓]/.test(texts[i + 1])) { sub = texts[i + 1]; used.add(i + 1); }
    cards.push({ label, value: t, ...(sub ? { subtitle: sub } : {}) });
  }
  return cards;
}
function __withCards(view) {
  try {
    if (view && typeof view === 'object' && !view.cards) {
      const cards = __cardsFromView(view);
      if (cards.length) return __shrinkView(view);
    }
  } catch (e) {}
  return view;
}

// 配色对齐电信小组件（ye 2027-01-02）：原作者 classic 整套蓝色系，
// 正文深藏青 -> 黑字，标签灰蓝 -> 蓝色；话费橙/语音紫/流量蓝图标仪表不动
const __RECOLOR = {
  '#172b45': { light: '#000000', dark: '#FFFFFF' },
  '#586d84': { light: '#1B7FA8', dark: '#5AC8FA' },
};
function __recolorValue(v) {
  if (typeof v === 'string') return __RECOLOR[v.toLowerCase()] || v;
  if (v && typeof v === 'object' && typeof v.light === 'string') {
    return __RECOLOR[v.light.toLowerCase()] || v;
  }
  return v;
}
function __recolorView(n) {
  if (!n || typeof n !== 'object') return n;
  for (const k of ['textColor', 'color', 'backgroundColor', 'borderColor']) {
    if (k in n) n[k] = __recolorValue(n[k]);
  }
  if (Array.isArray(n.children)) n.children.forEach(__recolorView);
  return n;
}

// 桌面大组件高度有限：整体等比压缩视图，避免上下超出边界
function __shrinkView(n) {
  if (!n || typeof n !== 'object') return n;
  if (Array.isArray(n.children)) n.children = n.children.filter(c => c && c.type !== 'spacer').map(__shrinkView);
  if (n.font && n.font.size) n.font.size = Math.max(8, Math.round(n.font.size * 0.88));
  for (const k of ['gap','spacing']) if (typeof n[k] === 'number') n[k] = Math.round(n[k] * 0.75);
  if (typeof n.padding === 'number') n.padding = Math.round(n.padding * 0.7);
  if (Array.isArray(n.padding)) n.padding = n.padding.map(v => Math.round(v * 0.7));
  if (typeof n.height === 'number' && n.height > 24) n.height = Math.round(n.height * 0.82);
  return n;
}

function __fmtKB(kb) {
  const n = Number(kb);
  if (!Number.isFinite(n)) return { number: '--', unit: 'GB' };
  if (n >= 1024 * 1024) return { number: (n / (1024 * 1024)).toFixed(2), unit: 'GB' };
  if (n >= 1024) return { number: (n / 1024).toFixed(2), unit: 'MB' };
  return { number: n.toFixed(2), unit: 'KB' };
}
// ===== 中国移动 buildLarge 界面代码整段搬运（ye 2027-01-02：直接套移动/电信 UI，不手改）=====
// 仅改动：存储键 cm_->cu_、第二卡标签/值由联通数据喂入、今日流量伪 otherFlow 不计入总量、标题 meta 附凭据保持。
const __m_C_FEE = '#FF9F0A';
const __m_C_FLOW = '#0A84FF';
const __m_C_OTHER = '#64D2FF';
const __m_C_VOICE = '#30D158';
const __m_WARN = '#FF453A';
const __m_TXT = { light: '#000000', dark: '#FFFFFF' };
const __m_SUB = { light: '#3C3C4399', dark: '#EBEBF599' };
const __m_GLASS = { light: '#FFFFFFA6', dark: '#FFFFFF1A' };



function __m_bg() {
  return {
    type: 'linear',
    colors: [{ light: '#EAF3FF', dark: '#0B1A33' }, { light: '#F4F0FF', dark: '#120B24' }, { light: '#E9FBF3', dark: '#03140F' }],
    stops: [0, 0.55, 1],
    startPoint: { x: 0, y: 0 },
    endPoint: { x: 1, y: 1 },
  };
}

function __m_pad2(n) { return n < 10 ? `0${n}` : `${n}`; }

function __m_fmtTime(ts) {
  const d = new Date(ts);
  return `${__m_pad2(d.getMonth() + 1)}-${__m_pad2(d.getDate())} ${__m_pad2(d.getHours())}:${__m_pad2(d.getMinutes())}`;
}

function __m_toMB(d) {
  const n = parseFloat(d && d.number);
  if (!Number.isFinite(n)) return null;
  return d.unit === 'GB' ? n * 1024 : n;
}

function __m_fmtMB(mb) {
  if (mb == null || !Number.isFinite(mb)) return '--';
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(0)} MB`;
}

function __m_insights(ctx, ds) {
  const now = new Date();
  const dayKey = `${now.getFullYear()}-${__m_pad2(now.getMonth() + 1)}-${__m_pad2(now.getDate())}`;
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = dim - now.getDate() + 1;
  // 按 通用 + 其他流量 合计剩余统计
  const _g = __m_toMB(ds.flow), _o = ds.otherFlow && ds.otherFlow.countInTotal ? __m_toMB(ds.otherFlow) : null;
  const flowMB = ctx.env.CM_SHOW_USED_FLOW === 'true' ? null
    : (_g == null && _o == null ? null : (_g || 0) + (_o || 0));
  let todayMB = null;
  if (flowMB != null) {
    let snap = null;
    try { snap = ctx.storage.getJSON('cu_day_snap'); } catch (e) {}
    // 新的一天，或流量变多（加油包/月初重置）→ 重新记起点
    if (!snap || snap.date !== dayKey || flowMB > snap.start + 100) {
      snap = { date: dayKey, start: flowMB };
      try { ctx.storage.setJSON('cu_day_snap', snap); } catch (e) {}
    }
    todayMB = Math.max(0, snap.start - flowMB);
  }
  // 近 7 天每日用量历史（旧 → 今天）
  const hist = [];
  if (todayMB != null) {
    let h = {};
    try { h = ctx.storage.getJSON('cu_hist') || {}; } catch (e) {}
    h[dayKey] = todayMB;
    const keep = {};
    for (let i = 7; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const k = `${d.getFullYear()}-${__m_pad2(d.getMonth() + 1)}-${__m_pad2(d.getDate())}`;
      if (h[k] != null) keep[k] = h[k];
      if (i <= 6) hist.push(h[k] == null ? null : h[k]);
    }
    try { ctx.storage.setJSON('cu_hist', keep); } catch (e) {}
  }
  // 按近 6 天（不含今天）平均用量预测
  let forecast = { text: '用量统计中…', color: __m_SUB };
  if (flowMB != null) {
    const past = hist.slice(0, 6).filter(v => v != null && v > 0);
    const vals = past.length ? past : (todayMB > 0 ? [todayMB] : []);
    if (vals.length) {
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      const days = Math.floor(flowMB / avg);
      forecast = days >= daysLeft
        ? { text: days > 999 ? '按近期速度 充足' : `预计够用 ${days} 天`, color: __m_C_VOICE }
        : { text: `约 ${days} 天用完 · 早于月底`, color: __m_C_FEE };
    } else {
      // 无用量记录（WiFi 为主/今日未用）：别一直停在「用量统计中…」
      forecast = flowMB / daysLeft >= 512
        ? { text: '暂无用量 · 流量充足', color: __m_C_VOICE }
        : { text: '暂无用量记录', color: __m_SUB };
    }
  }
  return {
    hist,
    forecast,
    daysLeft,
    monthPct: (now.getDate() - 1 + now.getHours() / 24) / dim,
    todayMB,
    dailyMB: flowMB != null ? flowMB / daysLeft : null,
    lowFee: (() => { const n = parseFloat(ds.fee.number); return Number.isFinite(n) && n < 10; })(),
  };
}

function __m_sparkSvg(values, color, w, h) {
  const vals = values && values.length ? values : [null, null, null, null, null, null, null];
  const n = vals.length, gap = 3, bw = (w - gap * (n - 1)) / n;
  const max = Math.max(1, ...vals.map(v => v || 0));
  let body = '';
  vals.forEach((v, i) => {
    const bh = v ? Math.max(2, (v / max) * h) : 2;
    const op = v == null ? 0.15 : (i === n - 1 ? 1 : 0.55);
    body += `<rect x='${(i * (bw + gap)).toFixed(1)}' y='${(h - bh).toFixed(1)}' width='${bw.toFixed(1)}' height='${bh.toFixed(1)}' rx='${Math.min(2, bw / 2).toFixed(1)}' fill='${color}' fill-opacity='${op}'/>`;
  });
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'>${body}</svg>`);
}

function __m_gaugeSvg(pct, color, w) {
  const stroke = 12, r = (w - stroke) / 2, cx = w / 2, cy = w / 2, h = w / 2 + stroke / 2;
  const p = Math.max(0, Math.min(1, Number(pct) || 0));
  const pt = a => [(cx - r * Math.cos(a)).toFixed(2), (cy - r * Math.sin(a)).toFixed(2)];
  const [x0, y0] = pt(0), [x1, y1] = pt(Math.PI), [xp, yp] = pt(Math.PI * p);
  let body = `<path d='M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}' fill='none' stroke='${color}' stroke-opacity='0.22' stroke-width='${stroke}' stroke-linecap='round'/>`;
  if (p > 0.005) body += `<path d='M ${x0} ${y0} A ${r} ${r} 0 0 1 ${xp} ${yp}' fill='none' stroke='${color}' stroke-width='${stroke}' stroke-linecap='round'/>`;
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'>${body}</svg>`);
}

function __m_t(text, size, weight, color, extra) {
  return Object.assign({ type: 'text', text: String(text), font: { size, weight: weight || 'regular' }, textColor: color || __m_TXT, maxLines: 1, minScale: 0.6 }, extra || {});
}

function __m_header(title, ds, fromCache) {
  return {
    type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
    children: [
      { type: 'image', src: 'sf-symbol:antenna.radiowaves.left.and.right', width: 12, height: 12, color: __m_C_FLOW },
      __m_t(title, 'footnote', 'semibold'),
      { type: 'spacer' },
      __m_t(`${fromCache ? ((ds && ds.stale) || '缓存') + ' · ' : ''}更新 ${ds && ds.updatedAt ? __m_fmtTime(ds.updatedAt) : '--'}${ds && ds.captureDuration ? ' · 凭据保持 ' + ds.captureDuration : ''}`, 10, 'regular', __m_SUB, { minScale: 1 }),
    ],
  };
}

function __m_glass(children, extra) {
  return Object.assign({ type: 'stack', direction: 'column', alignItems: 'start', gap: 6, padding: 12, borderRadius: 22, backgroundColor: __m_GLASS, children }, extra || {});
}

function __m_feeCard(ds, ins, size, extra) {
  const low = ins.lowFee;
  return __m_glass([
    {
      type: 'stack', direction: 'row', alignItems: 'center', gap: 3,
      children: [
        { type: 'image', src: 'sf-symbol:yensign.circle.fill', width: 10, height: 10, color: low ? __m_WARN : __m_C_FEE },
        __m_t(low ? '话费不足' : '剩余话费', 9, 'medium', low ? __m_WARN : __m_SUB, { minScale: 1 }),
      ],
    },
    { type: 'spacer' },
    {
      type: 'stack', direction: 'row', alignItems: 'end', gap: 1,
      children: [__m_t('¥', 11, 'semibold', low ? __m_WARN : __m_SUB, { minScale: 1 }), __m_t(ds.fee.number, size || 22, 'bold', low ? __m_WARN : __m_TXT, { minScale: 0.6 })],
    },
    __m_t(`本月剩 ${ins.daysLeft} 天`, 9, 'medium', __m_SUB, { minScale: 1 }),
    ...(extra && extra.alignItems === 'center' ? [{ type: 'spacer' }] : []),
  ], Object.assign({ gap: 2, padding: [7, 9], borderRadius: 16 }, extra || {}));
}

function __m_gaugeCard(icon, color, d, fallbackTitle, opt) {
  const o = opt || {};
  const data = d || { title: fallbackTitle, number: '--', unit: '', percent: 0 };
  const pct = data.percent > 0 ? Math.round(data.percent * 100) : 0;
  const gw = o.gw || 46;
  return __m_glass([
    {
      type: 'stack', direction: 'row', alignItems: 'center', gap: 3,
      children: [
        { type: 'image', src: `sf-symbol:${icon}`, width: 10, height: 10, color },
        __m_t(o.title || data.title || fallbackTitle, 9, 'medium', __m_SUB, { minScale: 1 }),
      ],
    },
    {
      type: 'stack', direction: 'column', alignItems: 'center', gap: -3,
      children: [
        { type: 'image', src: __m_gaugeSvg(data.percent, color, 64), width: gw, height: Math.round(gw * 38 / 64) },
        __m_t(`${pct}%`, 9, 'bold', color, { minScale: 1 }),
      ],
    },
    {
      type: 'stack', direction: 'row', alignItems: 'end', gap: 2,
      children: [
        __m_t(data.number, o.numSize || 15, 'bold', __m_TXT, { minScale: 0.7 }),
        __m_t(data.unit || '', 9, 'semibold', __m_SUB, { minScale: 1 }),
      ],
    },
  ], { flex: 1, alignItems: 'center', gap: 2, padding: [7, 4], borderRadius: 16, ...(o.height ? { height: o.height } : {}) });
}

function __m_refresh30() { return new Date(Date.now() + 30 * 60 * 1000).toISOString(); }

function __m_buildLarge(title, ds, fromCache, ctx) {
  const ins = __m_insights(ctx, ds);
  const masked = ds.secondValue || '--';
  const labels = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(Date.now() - i * 86400000); labels.push(i === 0 ? '今' : `${d.getDate()}`); }
  return {
    type: 'widget', padding: 14, gap: 9, backgroundGradient: __m_bg(), refreshAfter: __m_refresh30(),
    children: [
      __m_header(title, ds, fromCache),
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 8,
        children: [
          __m_feeCard(ds, ins, 30, { flex: 1, height: 74, padding: [9, 12] }),
          __m_glass([
            __m_t(ds.secondLabel || '当前号码', 9, 'medium', __m_SUB, { minScale: 1 }),
            __m_t(masked, 13, 'semibold', __m_TXT, { minScale: 0.7 }),
            { type: 'spacer' },
            __m_t(ins.forecast.text, 10, 'semibold', ins.forecast.color, { minScale: 0.7 }),
          ], { flex: 1, height: 74, gap: 2, padding: [9, 12], borderRadius: 16 }),
        ],
      },
      {
        type: 'stack', direction: 'row', alignItems: 'center', gap: 8,
        children: [
          __m_gaugeCard('wifi', __m_C_FLOW, ds.flow, '剩余流量', { gw: 62, numSize: 18 }),
          __m_gaugeCard('globe.asia.australia.fill', __m_C_OTHER, ds.otherFlow, '其他流量', { gw: 62, numSize: 18 }),
          __m_gaugeCard('phone.fill', __m_C_VOICE, ds.voice, '剩余语音', { gw: 62, numSize: 18 }),
        ],
      },
      __m_glass([
        {
          type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
          children: [
            { type: 'image', src: 'sf-symbol:chart.bar.fill', width: 10, height: 10, color: __m_C_FLOW },
            __m_t('近 7 天流量', 10, 'semibold', __m_TXT, { minScale: 1 }),
            { type: 'spacer' },
            __m_t(`今日 ${__m_fmtMB(ins.todayMB)} · 日均可用 ${__m_fmtMB(ins.dailyMB)}`, 9, 'medium', __m_SUB, { minScale: 0.8 }),
          ],
        },
        { type: 'image', src: __m_sparkSvg(ins.hist, __m_C_FLOW, 290, 40), width: 290, height: 40 },
        {
          type: 'stack', direction: 'row', alignItems: 'center', gap: 0,
          children: labels.map(l => ({ type: 'stack', direction: 'row', flex: 1, children: [{ type: 'spacer' }, __m_t(l, 8, 'medium', __m_SUB, { minScale: 1 }), { type: 'spacer' }] })),
        },
      ], { gap: 5, padding: [9, 12], borderRadius: 16 }),
      { type: 'spacer' },
      ...(ds.planDebug ? [__m_t(ds.planDebug, 'caption2', 'regular', __m_SUB, { maxLines: 3 })] : []),
    ],
  };
}

// 联通数据 -> 移动 ds 结构，界面走上面整段搬运的 buildLarge
function __feedMobileDs(ds, ectx) {
  try {
    if (!ds || !ds.fee || !ds.plan) return null;
    const now = new Date();
    const remainKB = ds.plan.remain != null ? Number(ds.plan.remain) : null;
    const remain = __fmtKB(remainKB);
    const flowPct = ds.plan.percent != null ? Math.max(0, Math.min(1, 1 - Number(ds.plan.percent))) : 0;
    const hist = (ds.history || []).filter(x => Number.isFinite(Number(x.ts))).sort((a, b) => a.ts - b.ts);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const before = hist.filter(x => Number(x.ts) < startOfDay);
    const todayPts = hist.filter(x => Number(x.ts) >= startOfDay);
    let todayKB = null;
    if (todayPts.length) {
      const base = before.length ? Number(before[before.length - 1].flowKB) : Number(todayPts[0].flowKB);
      todayKB = Math.max(0, base - Number(todayPts[todayPts.length - 1].flowKB));
    }
    const daysLeft = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1);
    const dailyKB = remainKB != null ? remainKB / daysLeft : null;
    const today = todayKB != null ? __fmtKB(todayKB) : null;
    const otherFlow = ds.directional && ds.directional.remain
      ? { title: '定向流量', number: ds.directional.remain.number, unit: ds.directional.remain.unit, percent: ds.directionalPct || 0, countInTotal: false }
      : { title: '今日流量', number: today ? today.number : '--', unit: today ? today.unit : '', percent: dailyKB && todayKB ? Math.min(1, todayKB / dailyKB) : 0, countInTotal: false };
    const voicePct = ds.plan.voiceTotal
      ? Math.max(0, Math.min(1, (Number(ds.plan.voiceTotal) - Number(ds.plan.voiceUsed || 0)) / Number(ds.plan.voiceTotal)))
      : (Number(ds.voice && ds.voice.number) > 0 ? 1 : 0);
    // 用联通历史采样给移动 insights 的快照/近7天播种，今日用量才准
    const flowMB = remainKB != null ? remainKB / 1024 : null;
    if (flowMB != null && todayKB != null) {
      const dayKey = `${now.getFullYear()}-${__m_pad2(now.getMonth() + 1)}-${__m_pad2(now.getDate())}`;
      let snap = null;
      try { snap = ectx.storage.getJSON('cu_day_snap'); } catch (e) {}
      if (!snap || snap.date !== dayKey || snap.start < flowMB) {
        try { ectx.storage.setJSON('cu_day_snap', { date: dayKey, start: flowMB + todayKB / 1024 }); } catch (e) {}
      }
      const h = {};
      for (let i = 6; i >= 1; i--) {
        const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i).getTime();
        const pts = hist.filter(x => Number(x.ts) >= d0 && Number(x.ts) < d0 + 86400000);
        if (!pts.length) continue;
        const prev = hist.filter(x => Number(x.ts) < d0);
        const base = prev.length ? Number(prev[prev.length - 1].flowKB) : Number(pts[0].flowKB);
        const d = new Date(d0);
        h[`${d.getFullYear()}-${__m_pad2(d.getMonth() + 1)}-${__m_pad2(d.getDate())}`] = Math.max(0, base - Number(pts[pts.length - 1].flowKB)) / 1024;
      }
      try { ectx.storage.setJSON('cu_hist', h); } catch (e) {}
    }
    return {
      fee: ds.fee,
      flow: { title: '剩余流量', number: remain.number, unit: remain.unit, percent: flowPct },
      otherFlow,
      voice: { title: '剩余语音', number: ds.voice ? ds.voice.number : '--', unit: ds.voice ? ds.voice.unit : '', percent: voicePct },
      updatedAt: ds.updatedAt || Date.now(),
      captureDuration: ds.captureDuration,
      secondLabel: '当前套餐',
      secondValue: ds.packageName || '中国联通',
    };
  } catch (e) { return null; }
}

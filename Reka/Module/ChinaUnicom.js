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
    try { code = await (await reka.fetch(SRC, { policy: "direct" })).text(); reka.store.set("cu_src_cache_v2", code); reka.store.set("cu_src_cache_v2_ts", String(Date.now())); } catch (_) {}
  }
  code = code.split(" ✓").join(""); // 去勾（ye 2027-01-02）
  // 截取原脚本数据 ds，适配层按移动版式重建（ye 2027-01-02：联通没抄对）
  code = code.replace("return uiStyle === 'dash' ? buildDash(family, title, ds) : buildIos(family, title, ds);",
    "globalThis.__cu_ds = ds; globalThis.__cu_title = title; return buildDash(family, title, ds);");
  const fn = new Function(code.replace(/export\s+default\s+/, "return ") )();
  const __view = await fn(ectx);
  return __withCards(__rebuildMobileLayout(__view, globalThis.__cu_ds, globalThis.__cu_title) || __recolorView(__view));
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

// ===== 按中国移动 buildLarge 版式重建（尺寸/颜色照抄移动，ye 2027-01-02）=====
const __TXT = { light: '#000000', dark: '#FFFFFF' };
const __SUB = { light: '#1B7FA8', dark: '#5AC8FA' }; // 标签蓝，同移动/电信截图
const __GLASS = { light: '#FFFFFFA6', dark: '#FFFFFF1A' };
function __t(text, size, weight, color, extra) {
  return Object.assign({ type: 'text', text: String(text), font: { size, weight: weight || 'regular' }, textColor: color || __TXT, maxLines: 1, minScale: 0.6 }, extra || {});
}
function __glass(children, extra) {
  return Object.assign({ type: 'stack', direction: 'column', alignItems: 'start', gap: 6, padding: 12, borderRadius: 22, backgroundColor: __GLASS, children }, extra || {});
}
function __gaugeSvg(pct, color, w) {
  const stroke = 12, r = (w - stroke) / 2, cx = w / 2, cy = w / 2, h = w / 2 + stroke / 2;
  const p = Math.max(0, Math.min(1, Number(pct) || 0));
  const pt = a => [(cx - r * Math.cos(a)).toFixed(2), (cy - r * Math.sin(a)).toFixed(2)];
  const [x0, y0] = pt(0), [x1, y1] = pt(Math.PI), [xp, yp] = pt(Math.PI * p);
  let body = `<path d='M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}' fill='none' stroke='${color}' stroke-opacity='0.22' stroke-width='${stroke}' stroke-linecap='round'/>`;
  if (p > 0.005) body += `<path d='M ${x0} ${y0} A ${r} ${r} 0 0 1 ${xp} ${yp}' fill='none' stroke='${color}' stroke-width='${stroke}' stroke-linecap='round'/>`;
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'>${body}</svg>`);
}
function __gaugeCard(icon, color, title, number, unit, pct) {
  const gw = 62;
  return __glass([
    { type: 'stack', direction: 'row', alignItems: 'center', gap: 3, children: [
      { type: 'image', src: `sf-symbol:${icon}`, width: 10, height: 10, color },
      __t(title, 9, 'medium', __SUB, { minScale: 1 }),
    ]},
    { type: 'stack', direction: 'column', alignItems: 'center', gap: -3, children: [
      { type: 'image', src: __gaugeSvg(pct, color, 64), width: gw, height: Math.round(gw * 38 / 64) },
      __t(`${Math.round((Number(pct) || 0) * 100)}%`, 9, 'bold', color, { minScale: 1 }),
    ]},
    { type: 'stack', direction: 'row', alignItems: 'end', gap: 2, children: [
      __t(number, 18, 'bold', __TXT, { minScale: 0.7 }),
      __t(unit || '', 9, 'semibold', __SUB, { minScale: 1 }),
    ]},
  ], { flex: 1, alignItems: 'center', gap: 2, padding: [7, 4], borderRadius: 16 });
}
function __fmtKB(kb) {
  const n = Number(kb);
  if (!Number.isFinite(n)) return { number: '--', unit: 'GB' };
  if (n >= 1024 * 1024) return { number: (n / (1024 * 1024)).toFixed(2), unit: 'GB' };
  if (n >= 1024) return { number: (n / 1024).toFixed(2), unit: 'MB' };
  return { number: n.toFixed(2), unit: 'KB' };
}

function __sparkSvg(values, color, w, h) {
  const vals = values && values.length ? values : [null,null,null,null,null,null,null];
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
function __pad2(n) { return String(n).padStart(2, '0'); }
function __header(title, ds) {
  const d = ds.updatedAt ? new Date(Number(ds.updatedAt)) : new Date();
  const meta = `更新 ${__pad2(d.getMonth() + 1)}-${__pad2(d.getDate())} ${__pad2(d.getHours())}:${__pad2(d.getMinutes())}` +
    (ds.captureDuration ? ` · 凭据保持 ${ds.captureDuration}` : '');
  return { type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [
    { type: 'image', src: 'sf-symbol:antenna.radiowaves.left.and.right', width: 12, height: 12, color: '#0A84FF' },
    __t(title || '中国联通', 'footnote', 'semibold', __TXT),
    { type: 'spacer' },
    __t(meta, 10, 'regular', __SUB, { minScale: 1 }),
  ]};
}
function __rebuildMobileLayout(view, ds, title) {
  try {
    if (!view || !ds || !ds.fee || !ds.plan) return null;
    const now = new Date();
    const daysLeft = Math.max(1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1);
    const remainKB = ds.plan.remain != null ? Number(ds.plan.remain) : null;
    const remain = __fmtKB(remainKB);
    const flowPct = ds.plan.percent != null ? Math.max(0, Math.min(1, 1 - Number(ds.plan.percent))) : 0;
    // 今日用量：历史采样今日首尾差
    let todayKB = null;
    const hist = (ds.history || []).filter(x => Number.isFinite(Number(x.ts))).sort((a, b) => a.ts - b.ts);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const before = hist.filter(x => Number(x.ts) < startOfDay);
    const todayPts = hist.filter(x => Number(x.ts) >= startOfDay);
    if (todayPts.length) {
      const base = before.length ? Number(before[before.length - 1].flowKB) : Number(todayPts[0].flowKB);
      todayKB = Math.max(0, base - Number(todayPts[todayPts.length - 1].flowKB));
    }
    const today = todayKB != null ? __fmtKB(todayKB) : null;
    const dailyKB = remainKB != null ? remainKB / daysLeft : null;
    const daily = dailyKB != null ? __fmtKB(dailyKB) : null;
    // 近 7 天每日用量（同移动 sparkSvg 口径：当日首尾剩余差）
    const dayUsage = [];
    for (let i = 6; i >= 0; i--) {
      const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i).getTime();
      const d1 = d0 + 86400000;
      const pts = hist.filter(x => Number(x.ts) >= d0 && Number(x.ts) < d1);
      if (!pts.length) { dayUsage.push(i === 0 && todayKB != null ? todayKB / 1024 : null); continue; }
      const prev = hist.filter(x => Number(x.ts) < d0);
      const base = prev.length ? Number(prev[prev.length - 1].flowKB) : Number(pts[0].flowKB);
      dayUsage.push(Math.max(0, base - Number(pts[pts.length - 1].flowKB)) / 1024);
    }
    const dayLabels = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(now.getTime() - i * 86400000); dayLabels.push(i === 0 ? '今' : `${d.getDate()}`); }
    let forecast;
    if (remainKB != null && todayKB > 0) {
      const days = Math.floor(remainKB / todayKB);
      forecast = days > 999 ? '按近期速度 充足' : `预计够用 ${days} 天`;
    } else {
      forecast = dailyKB != null && dailyKB >= 512 * 1024 ? '暂无用量 · 流量充足' : '暂无用量记录';
    }
    const voicePct = ds.plan.voiceTotal
      ? Math.max(0, Math.min(1, (Number(ds.plan.voiceTotal) - Number(ds.plan.voiceUsed || 0)) / Number(ds.plan.voiceTotal)))
      : (Number(ds.voice && ds.voice.number) > 0 ? 1 : 0);
    const mid = ds.directional && ds.directional.remain
      ? __gaugeCard('globe.asia.australia.fill', '#64D2FF', '定向流量', ds.directional.remain.number, ds.directional.remain.unit, ds.directionalPct || 0)
      : __gaugeCard('chart.bar.fill', '#64D2FF', '今日流量', today ? today.number : '--', today ? today.unit : '', dailyKB && todayKB ? Math.min(1, todayKB / dailyKB) : 0);
    return {
      type: 'widget', padding: 14, gap: 9, backgroundColor: '#00000000',
      refreshAfter: view.refreshAfter,
      children: [
        __header(title, ds),
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [
          __glass([
            { type: 'stack', direction: 'row', alignItems: 'center', gap: 3, children: [
              { type: 'image', src: 'sf-symbol:yensign.circle.fill', width: 10, height: 10, color: '#FF9F0A' },
              __t('剩余话费', 9, 'medium', __SUB, { minScale: 1 }),
            ]},
            { type: 'spacer' },
            { type: 'stack', direction: 'row', alignItems: 'end', gap: 1, children: [
              __t('¥', 11, 'semibold', __SUB, { minScale: 1 }),
              __t(ds.fee.number, 30, 'bold', __TXT, { minScale: 0.6 }),
            ]},
            __t(`本月剩 ${daysLeft} 天`, 9, 'medium', __SUB, { minScale: 1 }),
          ], { flex: 1, height: 74, gap: 2, padding: [9, 12], borderRadius: 16 }),
          __glass([
            __t('当前套餐', 9, 'medium', __SUB, { minScale: 1 }),
            __t(ds.packageName || '中国联通', 13, 'semibold', __TXT, { minScale: 0.7 }),
            { type: 'spacer' },
            __t(forecast, 10, 'semibold', '#30D158', { minScale: 0.7 }),
          ], { flex: 1, height: 74, gap: 2, padding: [9, 12], borderRadius: 16 }),
        ]},
        { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [
          __gaugeCard('wifi', '#0A84FF', '剩余流量', remain.number, remain.unit, flowPct),
          mid,
          __gaugeCard('phone.fill', '#30D158', '剩余语音', ds.voice ? ds.voice.number : '--', ds.voice ? ds.voice.unit : '', voicePct),
        ]},
        __glass([
          { type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: [
            { type: 'image', src: 'sf-symbol:chart.bar.fill', width: 10, height: 10, color: '#0A84FF' },
            __t('近 7 天流量', 10, 'semibold', __TXT, { minScale: 1 }),
            { type: 'spacer' },
            __t(`今日 ${today ? today.number + ' ' + today.unit : '--'} · 日均可用 ${daily ? daily.number + ' ' + daily.unit : '--'}`, 9, 'medium', __SUB, { minScale: 0.8 }),
          ]},
          { type: 'image', src: __sparkSvg(dayUsage, '#0A84FF', 290, 40), width: 290, height: 40 },
          { type: 'stack', direction: 'row', alignItems: 'center', gap: 0,
            children: dayLabels.map(l => ({ type: 'stack', direction: 'row', flex: 1, children: [{ type: 'spacer' }, __t(l, 8, 'medium', __SUB, { minScale: 1 }), { type: 'spacer' }] })) },
        ], { gap: 5, padding: [9, 12], borderRadius: 16 }),
      ],
    };
  } catch (e) { return null; }
}

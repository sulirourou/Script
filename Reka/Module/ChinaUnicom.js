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
  let code = reka.store.get("cu_src_cache");
  const ts = Number(reka.store.get("cu_src_cache_ts") || 0);
  if (!code || Date.now() - ts > 21600000) {
    try { code = await (await reka.fetch(SRC, { policy: "direct" })).text(); reka.store.set("cu_src_cache", code); reka.store.set("cu_src_cache_ts", String(Date.now())); } catch (_) {}
  }
  code = code.split(" ✓").join(""); // 去勾（ye 2027-01-02）
  const fn = new Function(code.replace(/export\s+default\s+/, "return ") )();
  return __withCards(__recolorView(await fn(ectx)));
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

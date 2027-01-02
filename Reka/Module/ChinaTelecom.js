// Reka 适配层：拉取原作者 Egern 脚本执行，ctx 接口映射到 reka API
const SRC = "https://raw.githubusercontent.com/Aswoth/Egern--Widget/main/js/ChinaTelecom-CMGlass.js";
export default async function (ctx) {
  const a = ctx.args || {};
  const env = {
    CT_PHONE: a.ctPhone || "", CT_PASSWORD: a.ctPassword || "", CT_DEVICE_ID: a.ctDeviceId || "",
    CT_SHOW_GENERAL_FLOW: String(a.ctShowGeneralFlow !== false),
    CT_SHOW_DIRECTIONAL_FLOW: String(a.ctShowDirectionalFlow !== false),
    CT_SHOW_USED_FLOW: "false", // 统一剩余流量（同移动）
    CT_SHOW_USED_VOICE: "false", // 统一剩余语音
    CT_TITLE: a.ctTitle || "",
    CM_LAYOUT: a.ctLayout || "dash", CT_LAYOUT: a.ctLayout || "dash",
    CM_WIDGET_STYLE: a.ctWidgetStyle || "glass", CT_WIDGET_STYLE: a.ctWidgetStyle || "glass",
    CM_PHONENUMBER: a.ctPhone || "", CM_SHOW_USED_FLOW: "false",
  };
  const storage = {
    get: (k) => { const v = reka.store.get(k); return v == null ? null : v; },
    set: (k, v) => reka.store.set(k, v),
    delete: (k) => reka.store.set(k, null),
    getJSON: (k) => { try { const v = reka.store.get(k); return v == null ? null : (typeof v === "string" ? JSON.parse(v) : v); } catch (_) { return null; } },
    setJSON: (k, v) => reka.store.set(k, JSON.stringify(v)),
  };
  const http = {};
  for (const m of ["get", "post", "put", "delete", "patch", "head"]) {
    http[m] = async (url, opts = {}) => {
      // 原作者 timeout 是毫秒（15000），reka.fetch 是秒，换算后透传；没给默认 15 秒
      const t = Number(opts.timeout);
      const timeout = t > 0 ? (t > 1000 ? Math.ceil(t / 1000) : t) : 15;
      const r = await reka.fetch(url, { method: m.toUpperCase(), headers: opts.headers || {}, body: opts.body, policy: "direct", timeout });
      const text = await r.text();
      return { status: r.status, headers: r.headers || {}, body: text, text: async () => text, json: async () => JSON.parse(text), arrayBuffer: async () => new TextEncoder().encode(text).buffer };
    };
  }
  const ectx = { env, storage, http, widgetFamily: "systemLarge",
    notify: (o) => reka.notify(o.title || "", o.body || o.subtitle || "") };
  // 原作者脚本缓存 6 小时（同移动/联通适配层）：每次刷新直连 GitHub 拉脚本，
  // 一慢就把面板 30 秒超时耗光；拉取失败用旧缓存兜底
  let code = reka.store.get("ct_src_cache_v2");
  const ts = Number(reka.store.get("ct_src_cache_v2_ts") || 0);
  if (!code || Date.now() - ts > 21600000) {
    // 拉取兜底（2027-01-02 三家白屏教训）：先按规则走（GitHub 多半走代理），
    // 再直连；都失败用旧缓存，绝不因一次拉取失败白屏
    for (const opt of [{ timeout: 10 }, { policy: "direct", timeout: 10 }]) {
      try {
        const fresh = await (await reka.fetch(SRC, opt)).text();
        if (fresh && fresh.length > 1000 && fresh.includes("export default")) {
          code = fresh;
          reka.store.set("ct_src_cache_v2", code);
          reka.store.set("ct_src_cache_v2_ts", String(Date.now()));
          break;
        }
      } catch (_) {}
    }
    if (!code) code = reka.store.get("ct_src_cache"); // v1 旧缓存兜底
  }
  if (!code) throw new Error("原作者脚本拉取失败且无缓存，请稍后刷新");
  // 统一移动版文案：无用量兜底、去勾、快照阈值放宽（原作者 insights 同移动旧版）
  code = code.replace("预计够用 ${days} 天 ✓", "预计够用 ${days} 天")
    .replace("flowMB > snap.start + 1", "flowMB > snap.start + 100")
    .replace(`    if (vals.length) {`,
      `    if (!vals.length) forecast = flowMB / daysLeft >= 512 ? { text: '暂无用量 · 流量充足', color: C_VOICE } : { text: '暂无用量记录', color: SUB };
    if (vals.length) {`);
  const fn = new Function(code.replace(/export\s+default\s+/, "return "))();
  return __withCards(await fn(ectx));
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

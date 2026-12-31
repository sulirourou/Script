// Reka 适配层：拉取原脚本执行，ctx.env/ctx.http/ctx.storage/ctx.notify 映射到 reka API
const SRC = "https://raw.githubusercontent.com/moyuzaime/egern/main/ChinaUnicom/ChinaUnicom_Widget.js";
export default async function (ctx) {
  const env = {};
  for (const [k, v] of Object.entries(ctx.args || {})) env[k] = typeof v === "boolean" ? String(v) : v;
  for (const k of ["cuCapture","cuMiniCapture","cuGeneralFlow","cuDirectionalFlow","cuCaptureNotice","cuPlanNotice"]) if (!env[k]) env[k] = "true";
  if (!env.cuUiStyle) env.cuUiStyle = "classic";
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
  if (!code || Date.now() - ts > 86400000) {
    try { code = await (await reka.fetch(SRC, { policy: "direct" })).text(); reka.store.set("cu_src_cache", code); reka.store.set("cu_src_cache_ts", String(Date.now())); } catch (_) {}
  }
  const fn = new Function(code.replace(/export\s+default\s+/, "return ") )();
  return await fn(ectx);
}

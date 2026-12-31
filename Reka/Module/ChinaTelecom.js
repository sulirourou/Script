// Reka 适配层：拉取原作者 Egern 脚本执行，ctx 接口映射到 reka API
const SRC = "https://raw.githubusercontent.com/Aswoth/Egern--Widget/main/js/ChinaTelecom-CMGlass.js";
export default async function (ctx) {
  const a = ctx.args || {};
  const env = {
    CT_PHONE: a.ctPhone || "", CT_PASSWORD: a.ctPassword || "", CT_DEVICE_ID: a.ctDeviceId || "",
    CT_SHOW_GENERAL_FLOW: String(a.ctShowGeneralFlow !== false),
    CT_SHOW_DIRECTIONAL_FLOW: String(a.ctShowDirectionalFlow !== false),
    CT_SHOW_USED_FLOW: String(!!a.ctShowUsedFlow),
    CT_SHOW_USED_VOICE: String(!!a.ctShowUsedVoice),
    CT_TITLE: a.ctTitle || "",
    CM_LAYOUT: a.ctLayout || "dash", CT_LAYOUT: a.ctLayout || "dash",
    CM_WIDGET_STYLE: a.ctWidgetStyle || "glass", CT_WIDGET_STYLE: a.ctWidgetStyle || "glass",
    CM_PHONENUMBER: a.ctPhone || "", CM_SHOW_USED_FLOW: String(!!a.ctShowUsedFlow),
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
      const r = await reka.fetch(url, { method: m.toUpperCase(), headers: opts.headers || {}, body: opts.body, policy: "direct" });
      const text = await r.text();
      return { status: r.status, headers: r.headers || {}, body: text, text: async () => text, json: async () => JSON.parse(text), arrayBuffer: async () => new TextEncoder().encode(text).buffer };
    };
  }
  const ectx = { env, storage, http, widgetFamily: "systemLarge",
    notify: (o) => reka.notify(o.title || "", o.body || o.subtitle || "") };
  const code = await (await reka.fetch(SRC + "?t=" + Date.now(), { policy: "direct" })).text();
  const fn = new Function(code.replace(/export\s+default\s+/, "return "))();
  return await fn(ectx);
}

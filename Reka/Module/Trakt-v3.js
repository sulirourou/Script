// Trakt 增强 Reka 原生适配层：拉取原作者脚本执行，
// 脚本请求经 reka.fetch 指定走 final 组（legacy $httpClient 无法指定策略，境外域名直连超时）。
const AUTHOR_URL =
  "https://raw.githubusercontent.com/DemoJameson/Proxy.Modules/main/trakt_simplified_chinese/trakt_simplified_chinese.js";
const STORE_KEYS = [
  "dj_trakt_boxjs_configs",
  "dj_trakt_tamper_authorization",
  "dj_trakt_unified_cache",
  "dj_trakt_unified_cache_rev",
];
const DEFAULTS = {
  fakeVipEnabled: true,
  chineseLocale: "简体中文",
  posterImageMode: "原片语言",
  translationEngine: "谷歌翻译",
  characterTranslationEnabled: true,
  historyEpisodesMergedByShow: true,
  forwardButtonOrder: "1",
  infuseButtonOrder: "2",
  rexButtonOrder: "3",
  backendBaseUrl: "https://proxy-modules.demojameson.de5.net",
  tamperAppAuthorizationEnabled: false,
  debugMode: "关闭",
};

export default async function (ctx) {
  const args = { ...DEFAULTS };
  for (const [k, v] of Object.entries(ctx.args || {})) {
    if (v !== "" && v !== null && v !== undefined) args[k] = v;
  }
  if (ctx.response && /\/users\/settings/.test(ctx.request.url)) {
    try { reka.notify("Trakt 诊断", "args=" + JSON.stringify(ctx.args) + " bodyType=" + typeof ctx.response.body + " bodyLen=" + (ctx.response.body ? ctx.response.body.length : 0)); } catch (e) {}
  }
  // 设置接口直接改写伪装 VIP，不依赖原作者脚本在真机的判定
  if (ctx.response && args.fakeVipEnabled && /\/users\/settings/.test(ctx.request.url)) {
    try {
      const raw = typeof ctx.response.body === "string" ? ctx.response.body : new TextDecoder().decode(ctx.response.body);
      const j = JSON.parse(raw);
      if (j.user) j.user.vip = true;
      if (j.account) j.account.display_ads = false;
      const fav = ["us-forward", "us-infuse", "us-rex"];
      if (j.browsing && j.browsing.watchnow) j.browsing.watchnow.favorites = fav;
      if (j.account && j.account.watchnow) j.account.watchnow.favorites = fav;
      return { body: JSON.stringify(j) };
    } catch (e) {}
  }
  const store = {};
  for (const k of STORE_KEYS) {
    try {
      const v = await reka.store.get(k);
      if (v !== null && v !== undefined) store[k] = v;
    } catch (e) {}
  }
  const dirty = new Set();
  const headersToObj = (h) => {
    if (!h) return {};
    if (typeof h.toObject === "function") return h.toObject();
    return { ...h };
  };
  let doneResolve;
  const donePromise = new Promise((r) => (doneResolve = r));
  globalThis.$loon = {};
  globalThis.$argument = Object.entries(args)
    .map(([k, v]) => k + "=" + encodeURIComponent(v))
    .join("&");
  globalThis.$request = {
    url: ctx.request.url,
    method: ctx.request.method || "GET",
    headers: headersToObj(ctx.request.headers),
    body: ctx.request.body || "",
  };
  if (ctx.response) {
    globalThis.$response = {
      status: ctx.response.status,
      statusCode: ctx.response.status,
      headers: headersToObj(ctx.response.headers),
      body: ctx.response.body || "",
    };
  } else {
    delete globalThis.$response;
  }
  globalThis.$persistentStore = {
    read: (k) => (k in store ? store[k] : null),
    write: (v, k) => {
      store[k] = v;
      dirty.add(k);
      return true;
    },
  };
  globalThis.$notification = {
    post: (title, subtitle, body) => {
      try {
        reka.notify(title || "Trakt 增强", body || subtitle || "");
      } catch (e) {}
    },
  };
  const http = (method) => (opt, cb) => {
    const o = typeof opt === "string" ? { url: opt } : { ...opt };
    const hdrs = {};
    for (const [k, v] of Object.entries(o.headers || {})) {
      const lk = k.toLowerCase();
      if (lk === "host" || lk === "content-length" || lk === "accept-encoding" || lk === "connection") continue;
      hdrs[k] = v;
    }
    reka
      .fetch(o.url, {
        method,
        headers: hdrs,
        body: o.body,
        policy: "final",
        timeout: 8,
      })
      .then(async (resp) => {
        const text = await resp.text();
        cb(null, { status: resp.status, statusCode: resp.status, headers: resp.headers || {}, body: text }, text);
      })
      .catch((e) => cb(String(e && e.message ? e.message : e), null, null));
  };
  globalThis.$httpClient = { get: http("GET"), post: http("POST") };
  globalThis.$done = (result) => doneResolve(result || {});

  const keepAlive = setInterval(() => {}, 200);
  try {
    let code = null;
    try {
      const cached = await reka.store.getJSON("trakt_author_js", null);
      if (cached && cached.t && Date.now() - cached.t < 86400000 && cached.code) code = cached.code;
    } catch (e) {}
    if (!code) {
      const resp = await reka.fetch(AUTHOR_URL, { policy: "final", timeout: 8 });
      code = await resp.text();
      try { await reka.store.setJSON("trakt_author_js", { t: Date.now(), code }); } catch (e) {}
    }
    (function (module, exports, require) {
      eval(code);
    })(undefined, undefined, undefined);
  } catch (e) {
    console.log("[Trakt] 原作者脚本加载失败: " + (e && e.message ? e.message : e));
    clearInterval(keepAlive);
    return null;
  }
  const result = await Promise.race([
    donePromise,
    new Promise((r) => setTimeout(() => r(null), ctx.response ? 10000 : 3000)),
  ]);
  clearInterval(keepAlive);
  for (const k of dirty) {
    try {
      await reka.store.set(k, store[k]);
    } catch (e) {}
  }
  if (!result || typeof result !== "object") return null;
  const out = {};
  if (result.url) out.url = result.url;
  if (result.headers) out.headers = result.headers;
  if (result.body !== undefined) out.body = result.body;
  if (result.status) out.status = result.status;
  return Object.keys(out).length ? out : null;
}

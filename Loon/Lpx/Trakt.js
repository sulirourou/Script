// Trakt 增强加载器：每次运行拉取原作者最新脚本执行
// 修复点：Reka 兼容层传参对象与原作者脚本期望不一致，这里统一转成字符串再交给原作者
const AUTHOR_URL = "https://raw.githubusercontent.com/DemoJameson/Proxy.Modules/main/trakt_simplified_chinese/trakt_simplified_chinese.js";
const DEFAULTS = {
  fakeVipEnabled: "true",
  chineseLocale: "简体中文",
  posterImageMode: "原片语言",
  translationEngine: "谷歌翻译",
  characterTranslationEnabled: "true",
  historyEpisodesMergedByShow: "true",
  forwardButtonOrder: "1",
  infuseButtonOrder: "2",
  rexButtonOrder: "3",
  backendBaseUrl: "https://proxy-modules.demojameson.de5.net",
  tamperAppAuthorizationEnabled: "false",
  debugMode: "关闭"
};
(function () {
  try {
    const arg = typeof $argument !== "undefined" ? $argument : {};
    const merged = Object.assign({}, DEFAULTS);
    if (arg && typeof arg === "object") {
      for (const k in arg) {
        if (arg[k] !== undefined && arg[k] !== null && String(arg[k]) !== "") merged[k] = String(arg[k]);
      }
    }
    if (typeof $loon === "undefined") globalThis.$loon = {};
    globalThis.$argument = Object.keys(merged)
      .map((k) => k + "=" + encodeURIComponent(merged[k]))
      .join("&");
    const _get = $httpClient.get.bind($httpClient);
    const _post = $httpClient.post.bind($httpClient);
    const wrap = (fn, name) => (opt, cb) => {
      const url = typeof opt === "string" ? opt : (opt && opt.url) || "";
      const host = url.replace(/^https?:\/\//, "").split("/")[0];
      if (opt && typeof opt === "object") opt.timeout = 30000; opt.policy = "DIRECT";
      fn(opt, (err, resp, data) => {
        if (!url.includes("trakt_simplified_chinese.js")) {
          const msg = name + " " + host + " err=" + (err ? String(err).slice(0, 120) : "无") + " status=" + (resp && (resp.status || resp.statusCode)) + " len=" + (data ? String(data).length : 0);
          console.log("[Trakt] " + msg);
          if (typeof $notification !== "undefined") $notification.post("Trakt 诊断", "", msg);
        }
        cb(err, resp, data);
      });
    };
    $httpClient.get = wrap(_get, "GET");
    $httpClient.post = wrap(_post, "POST");
    $httpClient.get(AUTHOR_URL, function (err, resp, data) {
      if (err || !data) {
        console.log("[Trakt] 拉取原作者脚本失败: " + (err || "空响应"));
        $done({});
        return;
      }
      try {
        (function (module, exports, require) { eval(data); })(undefined, undefined, undefined);
      } catch (e) {
        console.log("[Trakt] 原作者脚本执行失败: " + (e && e.message ? e.message : String(e)));
        $done({});
      }
    });
  } catch (e) {
    console.log("[Trakt] 加载器失败: " + (e && e.message ? e.message : String(e)));
    $done({});
  }
})();

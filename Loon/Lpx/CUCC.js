// 中国联通（Loon 加载器） v1.0 (2026-12-30)
// 原作者：Tag36（Surge 版 unicom_sign.js）
// 只做一件事：把原脚本 Surge 风格的 timeout 秒换算成毫秒（Reka 按毫秒算，
// timeout:20 会变成 20 毫秒直接超时），其余原样实时拉取原作者脚本执行。
(function () {
  var SRC = "https://raw.githubusercontent.com/Tag36/Surge/refs/heads/main/unicom_sign.js";
  ["get", "post", "put", "delete", "head", "patch"].forEach(function (m) {
    var orig = $httpClient[m];
    if (!orig) return;
    $httpClient[m] = function (req, cb) {
      if (req && typeof req.timeout === "number" && req.timeout > 0 && req.timeout < 1000) {
        req = Object.assign({}, req, { timeout: req.timeout * 1000 });
      }
      return orig(req, cb);
    };
  });
  $httpClient.get({ url: SRC + "?t=" + Date.now(), timeout: 8000 }, function (error, response, data) {
    if (error || !response || response.status !== 200 || !data) {
      $notification.post("中国联通签到", "加载原作者脚本失败", String(error || ("HTTP " + (response && response.status))));
      $done(typeof $request !== "undefined" || typeof $response !== "undefined" ? {} : undefined);
      return;
    }
    try { (0, eval)(data); } catch (e) {
      console.log("中国联通签到 原作者脚本执行失败\n" + ((e && e.message) || String(e)));
      $notification.post("中国联通签到", "原作者脚本执行失败", (e && e.message) || String(e));
      $done(typeof $request !== "undefined" || typeof $response !== "undefined" ? {} : undefined);
    }
  });
})();

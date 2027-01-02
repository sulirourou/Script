// WeTalk（Loon 加载器） v1.0 (2026-12-24)
// 原作者：TG@ZenMoFiShi（Quantumult X 版）
// 本文件只做 QX->Loon API 兼容层，每次运行实时拉取原作者最新脚本执行，作者更新自动同步
// 原脚本地址：https://raw.githubusercontent.com/ZenmoFeiShi/Qx/main/wetalk.js
(function () {
  var ORIGINAL_FILE = "wetalk.js";
  var MARKER = "wetalk_qx_accounts";
  var MIRRORS = [
    "https://raw.githubusercontent.com/ZenmoFeiShi/Qx/main/",
    "https://testingcf.jsdelivr.net/gh/ZenmoFeiShi/Qx@main/",
    "https://gcore.jsdelivr.net/gh/ZenmoFeiShi/Qx@main/",
    "https://cdn.jsdelivr.net/gh/ZenmoFeiShi/Qx@main/"
  ];
  var APP_NAME = "WeTalk";
  var NOTIFY_CAPTURE = false;
  function mapKey(k) {
    return String(k).replace("wetalk_qx_accounts_v3", "wetalk_loon_accounts_v1").replace(/_qx_/g, "_loon_");
  }
  globalThis.$prefs = {
    valueForKey: function (k) { return $persistentStore.read(mapKey(k)); },
    setValueForKey: function (v, k) { return $persistentStore.write(v, mapKey(k)); },
    removeValueForKey: function (k) { return $persistentStore.write(null, mapKey(k)); }
  };
  globalThis.$notify = function (t, s, b) { console.log(t + " " + (s || "") + "\n" + (b || "")); $notification.post(t, s, b || ""); };
  globalThis.$task = {
    fetch: function (opts) {
      return new Promise(function (resolve, reject) {
        var method = String(opts.method || "GET").toLowerCase();
        var req = { url: opts.url, headers: opts.headers || {}, timeout: 15000 };
        if (opts.body !== undefined) req.body = opts.body;
        if (opts.opts && opts.opts.policy === "direct") req.node = "DIRECT";
        if (opts.opts && opts.opts.redirection === false) req["auto-redirect"] = false;
        $httpClient[method](req, function (error, response, data) {
          if (error) { reject({ error: String(error) }); return; }
          resolve({ statusCode: response && response.status, headers: (response && response.headers) || {}, body: data });
        });
      });
    }
  };
  var realDone = $done;
  var doneCalled = false;
  globalThis.$done = function (v) {
    if (doneCalled) return;
    doneCalled = true;
    if (NOTIFY_CAPTURE && typeof $request !== "undefined" && $persistentStore.read("qqmusic_loon_data")) {
      $notification.post(APP_NAME, "CK 已获取", "登录材料已保存，定时任务会自动运行");
    }
    realDone(v);
  };
  function tryLoad(i, lastError) {
    if (i >= MIRRORS.length) {
      $notification.post(APP_NAME, "加载原作者脚本失败", String(lastError || "全部镜像均失败"));
      globalThis.$done(typeof $request !== "undefined" || typeof $response !== "undefined" ? {} : undefined);
      return;
    }
    $httpClient.get({ url: MIRRORS[i] + ORIGINAL_FILE + "?t=" + Date.now(), timeout: 8000 }, function (error, response, data) {
      if (error || !response || response.status !== 200 || !data || data.indexOf(MARKER) < 0) {
        tryLoad(i + 1, error || ("HTTP " + (response && response.status)));
        return;
      }
      try { (0, eval)(data); } catch (e) {
        $notification.post(APP_NAME, "原作者脚本执行失败", (e && e.message) ? e.message : (function(){ try { return JSON.stringify(e); } catch (_) { return String(e); } })());
        globalThis.$done(typeof $request !== "undefined" || typeof $response !== "undefined" ? {} : undefined);
      }
    });
  }
  setTimeout(function () { if (!doneCalled) { console.log(APP_NAME + " 超时未结束，已强制结束"); globalThis.$done(typeof $request !== "undefined" || typeof $response !== "undefined" ? {} : undefined); } }, 90000); // watchdog
  tryLoad(0, null);
})();

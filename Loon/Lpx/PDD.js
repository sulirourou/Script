// 拼多多打卡（Loon 加载器） v1.0 (2026-12-31)
// 原脚本：ZenMoFiShi pdddk.js，Egern 适配 iBL3ND PDD_CheckIn.js
// 本文件做 Egern->Loon API 兼容层，每次运行拉取 iBL3ND 最新脚本执行
(function () {
  var SRC = "https://raw.githubusercontent.com/IBL3ND/js/refs/heads/main/PDD_CheckIn.js";
  var arg = {};
  try { arg = JSON.parse($argument || "{}"); } catch (_) {
    String($argument || "").split("&").forEach(function (kv) {
      var i = kv.indexOf("="); if (i > 0) arg[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
    });
  }
  var env = {};
  ["PDD_CAPTURE", "PDD_SIGN", "PDD_LIGHT", "PDD_KEEPALIVE"].forEach(function (k) {
    if (arg[k] !== undefined) env[k] = String(arg[k]);
  });
  var storage = {
    get: function (k) { return $persistentStore.read(k); },
    set: function (k, v) { return $persistentStore.write(v, k); },
    delete: function (k) { return $persistentStore.write(null, k); },
    getJSON: function (k) { try { var v = $persistentStore.read(k); return v ? JSON.parse(v) : null; } catch (_) { return null; } },
    setJSON: function (k, v) { return $persistentStore.write(JSON.stringify(v), k); }
  };
  var http = {};
  ["get", "post", "put", "delete", "patch", "head"].forEach(function (m) {
    http[m] = function (url, opts) {
      opts = opts || {};
      return new Promise(function (resolve, reject) {
        var req = { url: url, headers: opts.headers || {}, timeout: 30000 };
        if (opts.body !== undefined) req.body = opts.body;
        $httpClient[m](req, function (error, response, data) {
          if (error) { reject(new Error(String(error))); return; }
          resolve({
            status: response && response.status,
            headers: (response && response.headers) || {},
            body: data,
            text: function () { return Promise.resolve(data); },
            json: function () { return Promise.resolve(JSON.parse(data)); },
            arrayBuffer: function () { return Promise.resolve(new TextEncoder().encode(data || "").buffer); }
          });
        });
      });
    };
  });
  function errText(e) {
    if (e && e.message) return e.message;
    try { var j = JSON.stringify(e); if (j && j !== "{}") return j; } catch (_) {}
    return String(e) + " keys=" + (e ? Object.keys(e).join(",") : "");
  }
  function notifyError(msg) { console.log("拼多多打卡 原作者脚本执行失败\n" + msg);
    var last = Number($persistentStore.read("pdd_err_notify_ts") || 0);
    if (Date.now() - last < 3600000) return;
    $persistentStore.write(String(Date.now()), "pdd_err_notify_ts");
    $notification.post("拼多多打卡", "原作者脚本执行失败", msg);
  }
  var ctx = {
    env: env, storage: storage, http: http,
    notify: function (o) { $notification.post(o.title || "拼多多打卡", o.subtitle || "", o.body || ""); },
    request: typeof $request !== "undefined" ? { url: $request.url, method: $request.method, headers: $request.headers || {}, body: $request.body } : undefined
  };
  $httpClient.get({ url: SRC + "?t=" + Date.now(), timeout: 15000 }, function (error, response, data) {
    if (error || !response || response.status !== 200 || !data) {
      $notification.post("拼多多打卡", "加载原作者脚本失败", String(error || ("HTTP " + (response && response.status))));
      $done(typeof $request !== "undefined" ? {} : undefined);
      return;
    }
    try {
      var fn = new Function(data.replace(/export\s+default\s+/, "return "))();
      Promise.resolve(fn(ctx)).then(function () {
        $done(typeof $request !== "undefined" ? {} : undefined);
      }).catch(function (e) {
        notifyError(errText(e));
        $done(typeof $request !== "undefined" ? {} : undefined);
      });
    } catch (e) {
      notifyError(errText(e));
      $done(typeof $request !== "undefined" ? {} : undefined);
    }
  });
})();

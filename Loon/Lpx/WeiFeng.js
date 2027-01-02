// 威锋签到 v1.3 (2027-01-02)：填了账号密码且 CK 超过 36 小时先主动登录刷新，且不再提示 CK 过期；没填才提示
const KEY = "WeiFeng_CK";
function notify(t, s) { console.log("威锋签到 " + t + " " + (s || "")); $notification.post("威锋签到", t, s || ""); }

const _origNotify = notify;
notify = function(t, s) {
  const ct = Number($persistentStore.read(KEY + "_time") || 0);
  if (!globalThis.__WF_HAS_CRED && ct && Date.now() - ct > 36 * 3600 * 1000 && !/CK 已/.test(t)) s = (s ? s + "；" : "") + "CK 已超过 36 小时，若失败请打开 App 刷新";
  $persistentStore.write(JSON.stringify({ time: new Date().toISOString(), title: t, detail: s || "" }), KEY + "_result");
  _origNotify(t, s);
};

if (typeof $request !== "undefined") {
  const h = $request.headers || {};
  const get = (n) => h[n] || h[n.toLowerCase()] || h[n.toUpperCase()] || "";
  const token = get("x-access-token"); console.log("威锋抓CK触发 token长度=" + token.length + " 头=" + Object.keys(h).join(","));
  if (token) {
    const old = $persistentStore.read(KEY);
    $persistentStore.write(JSON.stringify({ token, env: get("x-running-env"), rid: get("x-request-id") }), KEY); $persistentStore.write(String(Date.now()), KEY + "_time");
    notify(old ? "CK 已刷新" : "CK 已保存", "以后每天自动签到");
  }
  $done({});
} else {
  // 参数解析兼容四种格式：对象 / JSON 字符串 / key=value&... / 逗号分隔（Reka legacy 传字符串，旧版只认对象读不到账号）
  let arg = {};
  if (typeof $argument === "object" && $argument) arg = $argument;
  else if (typeof $argument === "string" && $argument) {
    try { arg = JSON.parse($argument); } catch (_) {
      if ($argument.indexOf("=") !== -1) {
        $argument.split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) { try { arg[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); } catch (_) { arg[kv.slice(0, i)] = kv.slice(i + 1); } } });
      } else if ($argument.indexOf(",") !== -1) {
        const p = $argument.split(","); arg = { username: p[0], password: p.slice(1).join(",") };
      }
    }
  }
  if (typeof ctx !== "undefined" && ctx.env) { arg.username = arg.username || ctx.env.username || ctx.env.WF_USERNAME; arg.password = arg.password || ctx.env.password || ctx.env.WF_PASSWORD; }
  globalThis.__WF_HAS_CRED = !!(arg.username && arg.password);
  console.log("威锋账号参数 " + (globalThis.__WF_HAS_CRED ? "有" : "无"));
  let ck = null;
  try { ck = JSON.parse($persistentStore.read(KEY) || "null"); } catch (e) {}
  function headers() {
    return { "x-access-token": ck ? ck.token : "", "x-running-env": ck ? ck.env : "", "x-request-id": "UUhIl4ogsHmoE6MZNCc99B1mIRrrNqjukn0zzekcN3un0vaaH7FNHvgXi3qDMO9D" };
  }
  function sign(retried) {
    $httpClient.post({ url: "https://api.wfdata.club/v1/attendance/userSignIn", headers: headers() }, (err, resp, data) => {
      if (err) { notify("签到失败", String(err)); $done(); return; }
      console.log("威锋签到响应 " + (resp && resp.status) + " " + String(data).slice(0, 200)); let j; try { j = JSON.parse(data); } catch (e) { notify("签到失败", "响应解析失败 HTTP " + (resp && resp.status) + "：" + String(data).slice(0, 80)); $done(); return; }
      const code = j.status && j.status.code, msg = (j.status && j.status.message) || "";
      if (code === 0 || code === 1021) {
        $httpClient.get({ url: "https://api.wfdata.club/v1/user/homePageInfo", headers: headers() }, (e2, r2, d2) => {
          let extra = "";
          try { const info = JSON.parse(d2).data; extra = `连续签到 ${info.signInTotalCount} 天，威币 ${info.weTicket}`; } catch (e) {}
          notify(code === 0 ? "签到成功" : "今日已签到", extra);
          $done();
        });
      } else if (!retried && arg.username && arg.password) {
        login();
      } else { notify("签到失败", (msg || ("code " + code)) + "，请打开威锋 App 刷新 CK"); $done(); }
    });
  }
  function login(onFail) {
    const body = "account=" + encodeURIComponent(arg.username) + "&password=" + encodeURIComponent(arg.password);
    $httpClient.post({ url: "https://api.wfdata.club/v1/auth/signin", headers: Object.assign(headers(), { "Content-Type": "application/x-www-form-urlencoded" }), body }, (err, resp, data) => {
      let j; try { j = JSON.parse(data); } catch (e) { j = null; }
      if (j && j.status && j.status.code === 0 && j.data && j.data.accessToken) {
        ck = ck || {};
        ck.token = j.data.accessToken;
        $persistentStore.write(JSON.stringify(ck), KEY); $persistentStore.write(String(Date.now()), KEY + "_time");
        console.log("威锋 CK 已用账号密码刷新");
        sign(true);
      } else {
        console.log("威锋重新登录失败 status=" + (resp && resp.status) + " body=" + String(data || "").slice(0, 200));
        if (onFail) { onFail(); return; }
        notify("签到失败", "重新登录失败：" + ((j && j.status && j.status.message) || ""));
        $done();
      }
    });
  }
  const ckTime = Number($persistentStore.read(KEY + "_time") || 0);
  const ckStale = !ckTime || Date.now() - ckTime > 36 * 3600 * 1000;
  if (!ck && arg.username && arg.password) { ck = { token: "", env: "", rid: "" }; login(); }
  else if (!ck) { notify("签到失败", "未获取 CK，请打开威锋 App"); $done(); }
  else if (ckStale && arg.username && arg.password) {
    // 填了账号密码且 CK 超过 36 小时：先主动登录刷新 CK，失败回退旧 CK 签到
    console.log("威锋 CK 已超过 36 小时，用账号密码主动刷新");
    login(() => sign(true));
  }
  else { console.log("威锋 CK 长度 token=" + (ck.token||"").length + " env=" + (ck.env||"").length + " rid=" + (ck.rid||"").length); sign(false); }
}

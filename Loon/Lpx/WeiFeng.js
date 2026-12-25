const KEY = "WeiFeng_CK";
function notify(t, s) { console.log("威锋签到 " + t + " " + (s || "")); $notification.post("威锋签到", t, s || ""); }
if (typeof $request !== "undefined") {
  const h = $request.headers || {};
  const get = (n) => h[n] || h[n.toLowerCase()] || h[n.toUpperCase()] || "";
  const token = get("x-access-token");
  if (token) {
    const old = $persistentStore.read(KEY);
    $persistentStore.write(JSON.stringify({ token, env: get("x-running-env"), rid: get("x-request-id") }), KEY);
    if (!old) notify("CK 已保存", "以后每天自动签到");
  }
  $done({});
} else {
  let arg = (typeof $argument === "object" && $argument) || {}; if (typeof ctx !== "undefined" && ctx.env) { arg.username = arg.username || ctx.env.username || ctx.env.WF_USERNAME; arg.password = arg.password || ctx.env.password || ctx.env.WF_PASSWORD; } console.log("威锋账号参数 " + (arg.username ? "有" : "无")); if (typeof $argument === "string" && $argument.indexOf(",") !== -1) { const p = $argument.split(","); arg = { username: p[0], password: p.slice(1).join(",") }; }
  let ck = null;
  try { ck = JSON.parse($persistentStore.read(KEY) || "null"); } catch (e) {}
  function headers() {
    let rid = ""; for (let i = 0; i < 64; i++) rid += "0123456789abcdef"[Math.floor(Math.random() * 16)]; return { "x-access-token": ck ? ck.token : "", "x-running-env": ck ? ck.env : "", "x-request-id": rid, "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "WeiFeng/5.0 (iPhone; iOS 17.0)" };
  }
  function sign(retried) {
    $httpClient.post({ url: "https://api.wfdata.club/v1/attendance/userSignIn", headers: headers(), body: "" }, (err, resp, data) => {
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
  function login() {
    const body = "account=" + encodeURIComponent(arg.username) + "&password=" + encodeURIComponent(arg.password);
    $httpClient.post({ url: "https://api.wfdata.club/v1/auth/signin", headers: headers(), body }, (err, resp, data) => {
      let j; try { j = JSON.parse(data); } catch (e) { notify("签到失败", "重新登录失败"); $done(); return; }
      if (j.status && j.status.code === 0 && j.data && j.data.accessToken) {
        ck = ck || {};
        ck.token = j.data.accessToken;
        $persistentStore.write(JSON.stringify(ck), KEY);
        sign(true);
      } else { notify("签到失败", "重新登录失败：" + ((j.status && j.status.message) || "")); $done(); }
    });
  }
  if (!ck && arg.username && arg.password) { ck = { token: "", env: "", rid: "" }; login(); }
  else if (!ck) { notify("签到失败", "未获取 CK，请打开威锋 App"); $done(); }
  else { console.log("威锋 CK 长度 token=" + (ck.token||"").length + " env=" + (ck.env||"").length + " rid=" + (ck.rid||"").length); sign(false); }
}

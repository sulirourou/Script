const KEY = "WeiFeng_CK";
function notify(t, s) { $notification.post("威锋签到", t, s || ""); }
if (typeof $request !== "undefined") {
  const h = $request.headers || {};
  const get = (n) => h[n] || h[n.toLowerCase()] || h[n.toUpperCase()] || "";
  const token = get("x-access-token");
  if (token) {
    const old = $persistentStore.read(KEY);
    const ck = JSON.stringify({ token, env: get("x-running-env"), rid: get("x-request-id") });
    $persistentStore.write(ck, KEY);
    if (!old) notify("CK 已保存", "以后每天自动签到");
  }
  $done({});
} else {
  const raw = $persistentStore.read(KEY);
  if (!raw) { notify("签到失败", "未获取 CK，请打开威锋 App"); $done(); }
  else {
    const ck = JSON.parse(raw);
    const headers = { "x-access-token": ck.token, "x-running-env": ck.env, "x-request-id": ck.rid, "Content-Type": "application/x-www-form-urlencoded" };
    $httpClient.post({ url: "https://api.wfdata.club/v1/attendance/userSignIn", headers, body: "" }, (err, resp, data) => {
      if (err) { notify("签到失败", String(err)); $done(); return; }
      let j; try { j = JSON.parse(data); } catch (e) { notify("签到失败", "响应解析失败"); $done(); return; }
      const code = j.status && j.status.code, msg = (j.status && j.status.message) || "";
      if (code === 0 || code === 1021) {
        $httpClient.get({ url: "https://api.wfdata.club/v1/user/homePageInfo", headers }, (e2, r2, d2) => {
          let extra = "";
          try { const info = JSON.parse(d2).data; extra = `连续签到 ${info.signInTotalCount} 天，威币 ${info.weTicket}`; } catch (e) {}
          notify(code === 0 ? "签到成功" : "今日已签到", extra);
          $done();
        });
      } else { notify("签到失败", msg || ("code " + code) + "，请打开威锋 App 刷新 CK"); $done(); }
    });
  }
}

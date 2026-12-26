const KEY = "JD_CK";
function notify(t, s) { console.log("京东签到 " + t + " " + (s || "")); $notification.post("京东签到", t, s || ""); }

const _origNotify = notify;
notify = function(t, s) {
  const ct = Number($persistentStore.read(KEY + "_time") || 0);
  if (ct && Date.now() - ct > 36 * 3600 * 1000 && !/CK 已/.test(t)) s = (s ? s + "；" : "") + "CK 已超过 36 小时，若失败请打开 App 刷新";
  $persistentStore.write(JSON.stringify({ time: new Date().toISOString(), title: t, detail: s || "" }), KEY + "_result");
  _origNotify(t, s);
};

if (typeof $request !== "undefined") {
  const h = $request.headers || {};
  const cookie = h.Cookie || h.cookie || "";
  const ptKey = (cookie.match(/pt_key=([^;]+)/) || [])[1];
  const ptPin = (cookie.match(/pt_pin=([^;]+)/) || [])[1];
  console.log("京东抓CK触发 pt_key长度=" + (ptKey || "").length);
  if (ptKey && ptPin) {
    const old = $persistentStore.read(KEY);
    $persistentStore.write("pt_key=" + ptKey + ";pt_pin=" + ptPin + ";", KEY); $persistentStore.write(String(Date.now()), KEY + "_time");
    notify(old ? "CK 已刷新" : "CK 已保存", "以后每天自动签到");
  }
  $done({});
} else {
  const ck = $persistentStore.read(KEY);
  if (!ck) { notify("签到失败", "未获取 CK，请打开京东 App"); $done(); }
  else {
    const body = encodeURIComponent(JSON.stringify({ fp: "-1", shshshfp: "-1", shshshfpa: "-1", referUrl: "-1", userAgent: "-1", jda: "-1", rnVersion: "3.9" }));
    const url = "https://api.m.jd.com/client.action?functionId=signBeanAct&body=" + body + "&appid=ld&client=apple&clientVersion=13.0.0&networkType=wifi&osVersion=17.0";
    $httpClient.post({ url, headers: { Cookie: ck, "User-Agent": "JD4iPhone/167637 (iPhone; iOS 17.0; Scale/3.00)", Referer: "https://h5.m.jd.com/rn/2E9A7V9w7QqG6/index.html" } }, (err, resp, data) => {
      if (err) { notify("签到失败", String(err)); $done(); return; }
      console.log("京东签到响应 " + (resp && resp.status) + " " + String(data).slice(0, 300));
      let j; try { j = JSON.parse(data); } catch (e) { notify("签到失败", "响应解析失败 HTTP " + (resp && resp.status)); $done(); return; }
      const award = j.data && j.data.dailyAward && j.data.dailyAward.beanAward;
      let title, sub;
      if (j.code === "0" && award) { title = "签到成功"; sub = "获得京豆 " + award.beanCount; }
      else if (j.errorCode === "S109") { title = "签到繁忙"; sub = "当前签到人数较多，稍后再试"; }
      else if (j.code === "0") { title = "今日已签到"; sub = (j.data && j.data.signStatus) || ""; }
      else { title = "签到失败"; sub = j.errorMessage || j.message || ("code " + j.code); }
      $httpClient.get({ url: "https://wq.jd.com/user_new/info/GetJDUserInfoUnion?orgFlag=JD_PinGou_New&callSource=mainorder&channel=4&isHomewhite=0&sceneval=2&g_login_type=1&g_ty=ls", headers: { Cookie: ck, "User-Agent": "JD4iPhone/167637 (iPhone; iOS 17.0; Scale/3.00)" } }, (e2, r2, d2) => {
        try { const info = JSON.parse(d2); const bean = info.data && info.data.assetInfo && info.data.assetInfo.beanNum; if (bean !== undefined) sub += (sub ? "，" : "") + "京豆总计 " + bean; } catch (e) {}
        notify(title, sub);
        $done();
      });
    });
  }
}

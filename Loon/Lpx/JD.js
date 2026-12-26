const KEY = "JD_CK";
function notify(t, s) { console.log("京东签到 " + t + " " + (s || "")); $notification.post("京东签到", t, s || ""); }
if (typeof $request !== "undefined") {
  const h = $request.headers || {};
  const cookie = h.Cookie || h.cookie || "";
  const ptKey = (cookie.match(/pt_key=([^;]+)/) || [])[1];
  const ptPin = (cookie.match(/pt_pin=([^;]+)/) || [])[1];
  console.log("京东抓CK触发 pt_key长度=" + (ptKey || "").length);
  if (ptKey && ptPin) {
    const old = $persistentStore.read(KEY);
    $persistentStore.write("pt_key=" + ptKey + ";pt_pin=" + ptPin + ";", KEY);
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
      if (j.code === "0" && award) notify("签到成功", "获得京豆 " + award.beanCount);
      else if (j.errorCode === "S109") notify("签到繁忙", "当前签到人数较多，稍后再试");
      else if (j.code === "0") notify("今日已签到", (j.data && j.data.signStatus) || "");
      else notify("签到失败", j.errorMessage || j.message || ("code " + j.code) + "，请打开京东 App 刷新 CK");
      $done();
    });
  }
}

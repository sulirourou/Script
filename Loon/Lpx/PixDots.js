// 颂拼豆签到 v1.0 (2026-12-24) Muse
// 抓 CK: 打开 PixDots App 任意页面自动保存登录头; 定时: 每天自动签到
const KEY = "PixDots_CK";
function notify(t, sub, body) { console.log(t + " " + sub + "\n" + (body || "")); $notification.post(t, sub, body); }
if (typeof $request !== "undefined" && $request && $request.url) {
  const h = $request.headers || {};
  const get = (n) => h[n] || h[n.toLowerCase()] || h[n.toUpperCase()] || "";
  const auth = get("authorization");
  if (auth) {
    const ck = JSON.stringify({
      authorization: auth,
      deviceid: get("deviceid"),
      version: get("version") || "3.12.0",
    });
    if ($persistentStore.read(KEY) !== ck) {
      $persistentStore.write(ck, KEY);
      notify("颂拼豆签到", "CK 已保存", "以后每天自动签到");
    }
  }
  $done({});
} else {
  const raw = $persistentStore.read(KEY);
  if (!raw) {
    notify("颂拼豆签到", "还没有 CK", "先打开一次颂拼豆 App");
    $done();
  } else {
    const ck = JSON.parse(raw);
    $httpClient.post({
      url: "https://api.pixdots.com:1127/api/checkin/claim",
      headers: {
        "authorization": ck.authorization,
        "deviceid": ck.deviceid,
        "version": ck.version,
        "platform": "ios",
        "sourceformat": "ibds-v1",
        "x-language": "zh",
        "accept-language": "zh-CN",
        "user-agent": "Dart/3.10 (dart:io)",
      },
      body: "",
    }, (err, resp, data) => {
      if (err) {
        notify("颂拼豆签到", "请求失败", String(err));
      } else {
        try {
          const j = JSON.parse(data);
          const d = j.data || {};
          if (j.code === 200 && d.claimedToday) {
            const today = (d.days || []).find((x) => x.state === "CLAIMED" && x.date === d.today);
            const r = today && today.reward ? today.reward : {};
            const reward = r.type === "PET_FOOD" ? r.amount + "g 零食" : (r.type || "奖励");
            notify("颂拼豆签到成功", "连续 " + d.consecutiveDays + " 天", "获得 " + reward);
          } else {
            notify("颂拼豆签到", "code=" + j.code, j.message || data.slice(0, 100));
          }
        } catch (e) {
          notify("颂拼豆签到", "响应解析失败", String(data).slice(0, 100));
        }
      }
      $done();
    });
  }
}

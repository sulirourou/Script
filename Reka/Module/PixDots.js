// 颂拼豆签到 v1.0 (2026-12-24) Muse
// 抓 CK: 打开 PixDots App 任意页面自动保存登录头; 定时: 每天自动签到
const KEY = "PixDots_CK";
function notify(t, sub, body) { console.log(t + " " + sub + "\n" + (body || "")); $notification.post(t, sub, body); }

const _origNotify = notify;
notify = function(t, s) {
  const ct = Number($persistentStore.read(KEY + "_time") || 0);
  if (ct && Date.now() - ct > 36 * 3600 * 1000 && !/CK 已/.test(t)) s = (s ? s + "；" : "") + "CK 已超过 36 小时，若失败请打开 App 刷新";
  $persistentStore.write(JSON.stringify({ time: new Date().toISOString(), title: t, detail: s || "" }), KEY + "_result");
  _origNotify(t, s);
};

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
      $persistentStore.write(ck, KEY); $persistentStore.write(String(Date.now()), KEY + "_time");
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

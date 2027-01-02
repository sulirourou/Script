// Tieba v1.0 (2026-12-25)
const KEY = "Tieba_CK";
function notify(t, s) { console.log("贴吧签到 " + t + "\n" + (s || "")); $notification.post("贴吧签到", t, s || ""); }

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
  if (cookie.indexOf("BDUSS=") !== -1) {
    const old = $persistentStore.read(KEY);
    $persistentStore.write(cookie, KEY); $persistentStore.write(String(Date.now()), KEY + "_time");
    if (!old) notify("CK 已保存", "以后每天自动签到");
  }
  $done({});
} else {
  const cookie = $persistentStore.read(KEY);
  if (!cookie) { notify("签到失败", "未获取 CK，请打开贴吧 App"); $done(); }
  else {
    const headers = { Cookie: cookie, "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15", Referer: "https://tieba.baidu.com/" };
    $httpClient.get({ url: "https://tieba.baidu.com/dc/common/tbs", headers }, (err, resp, data) => {
      let tbs = "";
      try { tbs = JSON.parse(data).tbs; } catch (e) {}
      if (!tbs) { notify("签到失败", "获取 tbs 失败，CK 可能已失效，请打开贴吧 App 刷新"); $done(); return; }
      $httpClient.get({ url: "https://tieba.baidu.com/mo/q/newmoindex", headers }, (e2, r2, d2) => {
        let forums = [];
        try { forums = JSON.parse(d2).data.like_forum || []; } catch (e) {}
        if (!forums.length) { notify("签到失败", "没获取到关注的吧"); $done(); return; }
        let i = 0, ok = [], already = [], fail = [];
        (function next() {
          if (i >= forums.length) {
            notify("签到完成", `✅ 成功 ${ok.length}：${ok.join("、") || "无"}\n☑️ 已签 ${already.length}：${already.join("、") || "无"}` + (fail.length ? `\n❌ 失败 ${fail.length}：${fail.join("、")}` : ""));
            $done(); return;
          }
          const f = forums[i++];
          const body = "ie=utf-8&kw=" + encodeURIComponent(f.forum_name) + "&tbs=" + tbs;
          $httpClient.post({ url: "https://tieba.baidu.com/sign/add", headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, headers), body }, (e3, r3, d3) => {
            let j = {}; try { j = JSON.parse(d3); } catch (e) {}
            if (j.no === 0) ok.push(f.forum_name);
            else if (j.no === 1101) already.push(f.forum_name);
            else fail.push(f.forum_name);
            setTimeout(next, 800);
          });
        })();
      });
    });
  }
}

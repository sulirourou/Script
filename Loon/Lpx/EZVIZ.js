// 萤石云签到 v1.0 (2027-01-02) Muse
// 获取 CK: 打开萤石云 App 进入萤豆乐园自动保存登录头; 每个逛一逛任务手动做一次保存其 sign; 定时: 每天自动完成已捕获 sign 的逛一逛任务
const KEY = "EZVIZ_CK";
const SIGN_KEY = "EZVIZ_Signs";
const TASKS = {
  "1022": "逛一逛云存储",
  "1023": "逛一逛电话提醒",
  "1024": "逛一逛画面巡检",
  "1025": "逛一逛长辈看护",
  "1026": "逛一逛云盘",
  "1027": "备份手机相册",
  "1051": "AI学习监督",
};

function notify(t, sub, body) {
  console.log(t + " " + (sub || "") + (body ? "\n" + body : ""));
  $notification.post(t, sub || "", body || "");
}
function readJSON(k, fallback) {
  try { const v = $persistentStore.read(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}
function parseForm(s) {
  const out = {};
  String(s || "").split("&").forEach((p) => {
    const i = p.indexOf("=");
    if (i > 0) out[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1).replace(/\+/g, " "));
  });
  return out;
}

if (typeof $request !== "undefined" && $request && $request.url) {
  const h = $request.headers || {};
  const get = (n) => h[n] || h[n.toLowerCase()] || h[n.toUpperCase()] || "";
  const body = parseForm($request.body || "");
  const old = readJSON(KEY, {});
  const ck = {
    sessionid: get("sessionid") || old.sessionid || "",
    cookie: get("cookie") || get("Cookie") || old.cookie || "",
    featurecode: get("featurecode") || old.featurecode || "",
    clientversion: get("clientversion") || old.clientversion || "",
    rnmoduleversion: get("rnmoduleversion") || old.rnmoduleversion || "",
    userAgent: get("user-agent") || get("User-Agent") || old.userAgent || "",
    vipId: body.vipId || old.vipId || "",
  };
  if (ck.sessionid && JSON.stringify(ck) !== JSON.stringify(old)) {
    $persistentStore.write(JSON.stringify(ck), KEY);
    $persistentStore.write(String(Date.now()), KEY + "_time");
    if (!old.sessionid) notify("萤石云签到", "CK 已保存", "以后每天自动做逛一逛任务");
    else console.log("萤石云签到 CK 已刷新");
  }
  if (/\/v3\/integral\/task\/complete/.test($request.url) && body.eventkey && body.sign) {
    const signs = readJSON(SIGN_KEY, {});
    if (signs[body.eventkey] !== body.sign) {
      signs[body.eventkey] = body.sign;
      $persistentStore.write(JSON.stringify(signs), SIGN_KEY);
      const name = TASKS[body.eventkey] || ("任务" + body.eventkey);
      notify("萤石云签到", name + " sign 已保存", "以后每天自动完成这个任务");
    }
  }
  $done({});
} else {
  const ck = readJSON(KEY, null);
  if (!ck || !ck.sessionid) {
    notify("萤石云签到", "还没有 CK", "先打开萤石云 App 进入萤豆乐园一次");
    $done();
  } else {
    const signs = readJSON(SIGN_KEY, {});
    const headers = {
      "appid": "ys",
      "appsign": "undefined",
      "bizname": "ServiceOperationActivity",
      "bizversion": "4.5",
      "clientno": "undefined",
      "clienttype": "1",
      "clientversion": ck.clientversion || "7.9.11.3035327",
      "content-type": "application/x-www-form-urlencoded",
      "cookie": ck.cookie || "",
      "featurecode": ck.featurecode || "",
      "language": "undefined",
      "nettype": "WIFI",
      "rnmodulebiz": "ServiceOperationActivity",
      "rnmoduleversion": ck.rnmoduleversion || "",
      "sessionid": ck.sessionid,
      "user-agent": ck.userAgent || "VideoGo/3035327 CFNetwork/3896.300.71.2.4 Darwin/27.3.0",
    };
    const post = (path, body, cb) => $httpClient.post(
      { url: "https://api.ys7.com" + path, headers, body, timeout: 15000 },
      (err, resp, data) => cb(err, data)
    );
    const listBody = "pageNum=0&pageSize=20"
      + (ck.vipId ? "&vipId=" + encodeURIComponent(ck.vipId) : "")
      + "&appDevInfo=" + encodeURIComponent(JSON.stringify({ model: "iPhone", brand: "apple", packageName: "com.hikvision.videogo", platform: 1 }));
    post("/v3/integral/task/list", listBody, (err, data) => {
      if (err) { notify("萤石云签到", "任务列表请求失败", String(err)); $done(); return; }
      let list;
      try { list = JSON.parse(data); } catch (e) { notify("萤石云签到", "任务列表解析失败", String(data).slice(0, 100)); $done(); return; }
      if (!list.meta || list.meta.code !== 200) {
        notify("萤石云签到", "任务列表失败 code=" + (list.meta && list.meta.code), (list.meta && list.meta.message) || "CK 可能已过期，打开 App 刷新");
        $done(); return;
      }
      const todo = [], noSign = [], doneNames = [];
      (list.taskList || []).forEach((t) => {
        const key = String(t.taskEventKey);
        if (!TASKS[key]) return;
        if ((t.taskCompleteNum || 0) >= (t.taskNum || 1)) doneNames.push(t.taskName);
        else if (signs[key]) todo.push(t);
        else noSign.push(t.taskName);
      });
      const results = [];
      let idx = 0;
      const finish = () => {
        $httpClient.get({
          url: "https://api.ys7.com/v3/integral/yd/queryMainPageInfo?value=" + Math.random(),
          headers, timeout: 15000,
        }, (e2, resp, data2) => {
          let balance = "";
          if (!e2) {
            try {
              const j = JSON.parse(data2);
              if (j.meta && j.meta.code === 200) balance = "萤豆余额 " + j.ydRemainValue + "，今日 +" + j.ydCurrValue;
            } catch (e) {}
          }
          const lines = [];
          if (results.length) lines.push(results.join("；"));
          if (doneNames.length) lines.push("已完成：" + doneNames.join("、"));
          if (noSign.length) lines.push("待手动捕获一次：" + noSign.join("、"));
          if (balance) lines.push(balance);
          const okCount = results.filter((r) => /成功/.test(r)).length;
          notify("萤石云签到", okCount ? "完成 " + okCount + " 个任务" : (todo.length ? "任务未完成" : "没有可自动做的任务"), lines.join("\n"));
          $done();
        });
      };
      const next = () => {
        if (idx >= todo.length) { finish(); return; }
        const t = todo[idx++];
        const key = String(t.taskEventKey);
        const body = "eventkey=" + key + "&filterParam=12345&sign=" + encodeURIComponent(signs[key]);
        post("/v3/integral/task/complete", body, (e3, data3) => {
          if (e3) results.push(t.taskName + " 请求失败");
          else {
            try {
              const j = JSON.parse(data3);
              if (j.meta && j.meta.code === 200) results.push(t.taskName + " 成功 +" + (j.taskIntegral || t.taskIntegral || 15));
              else results.push(t.taskName + " 失败 code=" + (j.meta && j.meta.code) + " " + ((j.meta && j.meta.message) || ""));
            } catch (e) { results.push(t.taskName + " 响应解析失败"); }
          }
          setTimeout(next, 800);
        });
      };
      next();
    });
  }
}

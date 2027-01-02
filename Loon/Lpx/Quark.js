// 夸克网盘签到 v1.1 (2027-01-02)
// 获取CK: 打开夸克网盘 App, 从 drive-m.quark.cn 请求里保存 kps/sign/vcode
// 自动签到: 查询成长信息, 未签到则提交签到领空间
const KEY = "Quark_CK";
function notify(sub, body) { console.log("夸克网盘签到 " + sub + "\n" + (body || "")); $notification.post("夸克网盘签到", sub, body); }

const _origNotify = notify;
notify = function(t, s) {
  const ct = Number($persistentStore.read(KEY + "_time") || 0);
  if (ct && Date.now() - ct > 36 * 3600 * 1000 && !/CK 已/.test(t)) s = (s ? s + "；" : "") + "CK 已超过 36 小时，若失败请打开 App 刷新";
  $persistentStore.write(JSON.stringify({ time: new Date().toISOString(), title: t, detail: s || "" }), KEY + "_result");
  _origNotify(t, s);
};

function fmt(bytes) {
  const u = ["B","KB","MB","GB","TB"]; let i = 0, n = Number(bytes) || 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(2) + " " + u[i];
}
if (typeof $request !== "undefined") {
  const q = {};
  ($request.url.split("?")[1] || "").split("&").forEach(p => {
    const i = p.indexOf("="); if (i > 0) q[p.slice(0, i)] = p.slice(i + 1);
  });
  if (q.kps && q.sign && q.vcode) {
    const ck = JSON.stringify({ kps: q.kps, sign: q.sign, vcode: q.vcode });
    const first = !$persistentStore.read(KEY);
    $persistentStore.write(ck, KEY); $persistentStore.write(String(Date.now()), KEY + "_time");
    if (first) notify("CK 已保存", "以后每天自动签到，可关闭获取CK开关");
  }
  $done({});
} else {
  // 防重复运行：Reka 定时偶尔同分钟触发两次，5 分钟内第二次直接跳过不弹通知
  const lastRun = Number($persistentStore.read(KEY + "_last_run") || 0);
  if (lastRun && Date.now() - lastRun < 5 * 60 * 1000) {
    console.log("夸克网盘签到 5 分钟内已运行过，跳过重复触发");
    $done();
  } else {
  $persistentStore.write(String(Date.now()), KEY + "_last_run");
  const raw = $persistentStore.read(KEY);
  if (!raw) { notify("未获取CK", "请打开夸克网盘 App 进入签到页获取"); $done(); }
  else {
    const ck = JSON.parse(raw);
    const params = "pr=ucpro&fr=android&kps=" + ck.kps + "&sign=" + ck.sign + "&vcode=" + ck.vcode;
    const infoUrl = "https://drive-m.quark.cn/1/clouddrive/capacity/growth/info?" + params;
    const signUrl = "https://drive-m.quark.cn/1/clouddrive/capacity/growth/sign?" + params;
    const queryInfo = (attempt) => {
      $httpClient.get({ url: infoUrl, timeout: 15000 }, (err, resp, data) => {
        try {
          if (err) throw new Error("请求错误: " + err);
          const info = JSON.parse(data).data;
          const cap = info.cap_sign;
          const total = fmt(info.total_capacity);
          if (cap.sign_daily) {
            notify("今日已签到 +" + fmt(cap.sign_daily_reward), "总容量 " + total + "，连签 " + cap.sign_progress + "/" + cap.sign_target);
            $done();
          } else {
            $httpClient.post({ url: signUrl, timeout: 15000, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sign_cyclic: true }) }, (e2, r2, d2) => {
              try {
                if (e2) throw new Error("请求错误: " + e2);
                const reward = JSON.parse(d2).data.sign_daily_reward;
                notify("签到成功 +" + fmt(reward), "总容量 " + total + "，连签 " + (cap.sign_progress + 1) + "/" + cap.sign_target);
              } catch (ex) {
                console.log("夸克网盘签到 提交签到失败: " + ex + " status=" + (r2 && r2.status) + " body=" + String(d2 || "").slice(0, 200));
                notify("签到失败", "接口返回异常，可能 CK 已失效，请重新打开 App 获取");
              }
              $done();
            });
          }
        } catch (ex) {
          console.log("夸克网盘签到 查询成长信息第 " + attempt + " 次失败: " + ex + " status=" + (resp && resp.status) + " body=" + String(data || "").slice(0, 200));
          if (attempt < 3) {
            if (typeof setTimeout === "function") setTimeout(() => queryInfo(attempt + 1), 2000);
            else queryInfo(attempt + 1);
          } else {
            notify("签到失败", "查询成长信息失败（已重试 3 次），可能 CK 已失效，请重新打开 App 获取");
            $done();
          }
        }
      });
    };
    queryInfo(1);
  }
  }
}

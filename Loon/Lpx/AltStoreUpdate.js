// AltStore源更新 v1.0
// 手动触发 GitHub Actions 更新 AltStore 源；Token 在模块参数里填写，只存本机
const TITLE = "AltStore源更新";

function notify(subtitle, body) {
  console.log(TITLE + "：" + subtitle + (body ? " " + body : ""));
  $notification.post(TITLE, subtitle, body || "");
}

function getToken() {
  let a = typeof $argument !== "undefined" ? $argument : "";
  if (a && typeof a === "object") a = a.token || a.githubToken || "";
  return String(a || "").trim();
}

const token = getToken();
if (!token) {
  notify("未填写 Token", "请在模块参数「GitHub Token」里填入 token 后再运行");
  $done({});
} else {
  $httpClient.post(
    {
      url: "https://api.github.com/repos/sulirourou/Script/actions/workflows/altstore-source.yml/dispatches",
      headers: {
        "Authorization": "Bearer " + token,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "AltStoreUpdate-Loon"
      },
      body: JSON.stringify({ ref: "main" }),
      timeout: 20000
    },
    function (error, response, data) {
      const status = response ? response.status : 0;
      if (!error && status === 204) {
        notify("已触发更新", "GitHub Actions 正在抓取各作者最新版，约 1 分钟后刷新 SideStore 源");
      } else if (status === 401 || status === 403) {
        notify("触发失败 " + status, "Token 无效或权限不足，需 Script 仓库 Actions 读写权限");
      } else if (status === 404) {
        notify("触发失败 404", "找不到 workflow 或 Token 没选 Script 仓库");
      } else {
        notify("触发失败 " + (status || "网络错误"), String(error || data || "").slice(0, 120));
      }
      $done({});
    }
  );
}

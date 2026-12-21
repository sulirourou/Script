/*
 拼多多 CK 捕获 —— Loon 独立插件脚本
 来源逻辑：提取自 TG@ZenMoFiShi 的 pdddk.js 中 pddCaptureRequest 及其依赖函数。
 运行环境：Loon Script API（$request / $persistentStore / $notification / $done / $argument）。
 本脚本只捕获并保存登录凭证，不执行任何网络请求或打卡动作。
 存储键默认 pdd_qx_state_v1，与打卡脚本保持一致，二者可共享同一份 CK。
*/

(function () {
  "use strict";

  var DEFAULT_STATE_KEY = "pdd_qx_state_v1";
  var LOG_TAG = "[PDD-CK]";

  // ---- 参数（来自插件 [Argument]，通过 script(..., {${...}}) 传入）----
  var arg = (typeof $argument !== "undefined" && $argument && typeof $argument === "object") ? $argument : {};
  var enableCap = arg.enableCap === undefined ? true : (arg.enableCap === true || arg.enableCap === "true" || arg.enableCap === 1 || arg.enableCap === "1");
  var notifyOn = arg.notifyOn === undefined ? true : (arg.notifyOn === true || arg.notifyOn === "true" || arg.notifyOn === 1 || arg.notifyOn === "1");
  var stateKey = (typeof arg.stateKey === "string" && arg.stateKey.trim()) ? arg.stateKey.trim() : DEFAULT_STATE_KEY;

  function log(text) {
    console.log(LOG_TAG + " " + text);
  }

  function notify(title, body) {
    if (!notifyOn) return;
    try {
      $notification.post(String(title || ""), "", String(body || ""));
    } catch (e) {
      log("通知发送失败：" + String((e && e.message) || e));
    }
  }

  // ---- 存储：Loon $persistentStore 只存字符串 ----
  function loadState() {
    try {
      var raw = $persistentStore.read(stateKey);
      var obj = JSON.parse(raw || "{}");
      return (obj && typeof obj === "object" && !Array.isArray(obj)) ? obj : {};
    } catch (e) {
      return {};
    }
  }

  function saveState(state) {
    try {
      return $persistentStore.write(JSON.stringify(state), stateKey);
    } catch (e) {
      log("写入存储失败：" + String((e && e.message) || e));
      return false;
    }
  }

  // ---- 工具函数（沿用原脚本实现）----
  function headerValue(headers, name) {
    var keys = Object.keys(headers || {});
    var target = String(name).toLowerCase();
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === target) return String(headers[keys[i]] || "");
    }
    return "";
  }

  function parseCookie(str) {
    var map = {};
    String(str || "").split(";").forEach(function (part) {
      var idx = part.indexOf("=");
      if (idx <= 0) return;
      var key = part.slice(0, idx).trim();
      var val = part.slice(idx + 1).trim();
      if (key) map[key] = val;
    });
    return map;
  }

  function mergeCookies(dst, src) {
    var changed = false;
    Object.keys(src || {}).forEach(function (key) {
      var val = String(src[key] === undefined ? "" : src[key]);
      if (!val) return;
      if (String(dst[key] === undefined ? "" : dst[key]) !== val) {
        dst[key] = val;
        changed = true;
      }
    });
    return changed;
  }

  // ---- 核心：从单个请求里提取 CK ----
  function capture(req) {
    var url = String((req && req.url) || "");
    var headers = (req && req.headers) || {};
    var st = loadState();

    var isApiHost = /^https?:\/\/api\.pinduoduo\.com\//i.test(url);
    var bucketName = isApiHost ? "apiCookies" : "cookies";
    if (!st[bucketName] || typeof st[bucketName] !== "object") st[bucketName] = {};

    var dirty = false;
    var oldToken = st.token || "";

    // Cookie：命中 buckets（api 域名与 H5 域名分开保存）
    var cookieMap = parseCookie(headerValue(headers, "cookie"));
    if (Object.keys(cookieMap).length && mergeCookies(st[bucketName], cookieMap)) dirty = true;

    // AccessToken：优先取请求头 accesstoken；否则沿用已保存的 PDDAccessToken
    var hdrToken = headerValue(headers, "accesstoken").trim();
    var web = st.cookies || {};
    if (hdrToken) {
      if (hdrToken !== oldToken) {
        st.token = hdrToken;
        st.cookies = st.cookies || {};
        st.cookies.PDDAccessToken = hdrToken;
        dirty = true;
      }
    } else if (!oldToken && web.PDDAccessToken) {
      st.token = web.PDDAccessToken;
      dirty = true;
    }

    // UID：URL 参数优先，其次 Cookie 中的 pdd_user_id
    var uidMatch = url.match(/[?&]pdduid=(\d+)/);
    var uidCandidate = (uidMatch && uidMatch[1] !== "0" ? uidMatch[1] : "") || (web.pdd_user_id && web.pdd_user_id !== "0" ? web.pdd_user_id : "");
    if (uidCandidate && uidCandidate !== "0" && uidCandidate !== st.uid) {
      st.uid = uidCandidate;
      dirty = true;
    }

    // UIN
    if (web.pdd_user_uin && web.pdd_user_uin !== st.uin) {
      st.uin = web.pdd_user_uin;
      dirty = true;
    }

    // anti-token：长度阈值沿用原脚本（>=20）
    var anti = headerValue(headers, "anti-token").trim();
    if (anti && anti.length >= 20 && anti !== st.antiToken) {
      st.antiToken = anti;
      dirty = true;
    }

    // UA：仅 H5 域名、移动端 UA 才记录
    var ua = headerValue(headers, "user-agent").trim();
    if (ua && !isApiHost && /iPhone|iPad|Android/i.test(ua) && ua !== st.ua) {
      st.ua = ua;
      dirty = true;
    }

    // 打卡页 Referer：记录完整页面地址供打卡脚本使用
    var referer = headerValue(headers, "referer").trim();
    if (referer && /xbrand_points_landing|tandy_vase/i.test(referer) && referer !== st.pageUrl) {
      st.pageUrl = referer;
      dirty = true;
    }

    var tokenChanged = !!(st.token && st.token !== oldToken);
    if (dirty) {
      st.updatedAt = Date.now();
      var ok = saveState(st);
      if (!ok) log("状态写入未成功");
      if (tokenChanged) {
        var cookieCount = Object.keys(st.cookies || {}).length;
        log("CK 已" + (oldToken ? "更新" : "获取") + "，Cookie 项数=" + cookieCount + "，anti-token=" + (st.antiToken ? "有" : "无"));
        if (!oldToken) {
          notify("拼多多 CK 获取成功", "登录凭证已自动保存，可供打卡脚本使用");
        } else {
          notify("拼多多 CK 已更新", "已捕获新的登录凭证");
        }
      }
    }
  }

  // ---- 入口：仅处理 request 类型脚本 ----
  var isRequest = typeof $request !== "undefined" && $request !== null && !!$request.url;
  if (!isRequest) {
    // 非请求上下文（例如被误加到 cron）：直接结束，不产生副作用
    if (typeof $done === "function") $done({});
    return;
  }

  if (!enableCap) {
    log("捕获未启用，跳过");
    if (typeof $done === "function") $done({});
    return;
  }

  try {
    capture($request);
  } catch (e) {
    log("捕获异常：" + String((e && e.message) || e));
  }

  if (typeof $done === "function") $done({});
})();

// KeLee 资源浏览器：请求改 UA 绕 WAF，响应改 Content-Type 以文本显示 v1.0 (2026-12-31)
function setHeader(headers, name, value) {
  var lower = name.toLowerCase();
  Object.keys(headers).forEach(function (k) {
    if (k.toLowerCase() === lower) delete headers[k];
  });
  headers[name] = value;
}
if (typeof $response !== 'undefined' && $response) {
  var headers = $response.headers || {};
  setHeader(headers, 'Content-Disposition', 'inline');
  setHeader(headers, 'Content-Type', 'text/plain;charset=utf-8');
  $done({ headers: headers });
} else {
  var reqHeaders = $request.headers || {};
  setHeader(reqHeaders, 'User-Agent', 'StashCore/2.7.1 Stash/2.7.1 Clash/1.11.0');
  console.log('[KeLee] UA 已改: ' + $request.url);
  $done({ headers: reqHeaders });
}

// KeLee 资源浏览器：请求改 UA 绕 WAF，响应改 Content-Type 以文本显示
if (typeof $response !== 'undefined' && $response) {
  var headers = $response.headers || {};
  headers['Content-Disposition'] = 'inline';
  headers['Content-Type'] = 'text/plain;charset=utf-8';
  $done({ headers: headers });
} else {
  var reqHeaders = $request.headers || {};
  reqHeaders['User-Agent'] = 'StashCore/2.7.1 Stash/2.7.1 Clash/1.11.0';
  $done({ headers: reqHeaders });
}

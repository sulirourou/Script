// PluginJump v1.0.1 2027-01-02
const url = $request.url;
if (typeof $response !== "undefined" && $response) {
  let body = $response.body || "";
  const before = body;
  body = body.split("loon://import?plugin=").join("reka://install-module?url=");
  body = body.split("surge:///install-module?url=").join("reka://install-module?url=");
  body = body.split("egern:///modules/new?url=").join("reka://install-module?url=");
  if (body !== before) console.log("[PluginJump] install links rewritten to Reka: " + url);
  $done({ body });
} else {
  const headers = Object.assign({}, $request.headers);
  headers["Accept-Encoding"] = "identity";
  for (const k of Object.keys(headers)) {
    const lk = k.toLowerCase();
    if (lk === "if-none-match" || lk === "if-modified-since") delete headers[k];
  }
  $done({ headers });
}

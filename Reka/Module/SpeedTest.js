/**
 * 📌 Speedtest
 * 版本：v2.13 (2026-10-31) / 模块 v1.0.14 (2027-01-02)：右列信息不再强制 368 宽，防桌面大组件截断
 * 极简官方复刻版
 * 环境变量 (可选):
 * 名称：POLICY
 * 值：自定义策略组节点名称，例如 美国节点；不填则全部测速请求按 Egern 默认规则路由
 * 📊 全面适配: 小号 / 中号 / 大号组件 (各有独立布局) | 浅色 / 深色模式
 * 📖 ：
 * 1. 颜色修改：在下方的 CONFIG.color 中修改，支持十六进制色号（如红色的 '#FF0000'）。
 * 2. 字体大小：在下方的 CONFIG.size 中修改对应数值即可。
 * 3. 浅/深色模式：带有 Light 的是白天模式颜色，带有 Dark 的是黑夜模式颜色。
 * 4. 建议在 Egern 的脚本设置里把本脚本超时调到 30 秒 (默认 10 秒在弱网下可能被中途杀掉)。
 */

// Reka 原生 api: reka/1 适配层：ctx.args 当 env、reka.fetch 当 ctx.http、reka.store 当缓存
function __adaptReka(ctx) {
  if (typeof reka === 'undefined' || ctx.http) return;
  ctx.env = { ...(ctx.args || {}) };
  ctx.widgetFamily = ({ small: 'systemSmall', medium: 'systemMedium', large: 'systemLarge' })[String(ctx.args?.SIZE || 'large').toLowerCase()] || 'systemLarge';
  ctx.storage = reka.store;
  const adapt = async (method, url, opt = {}) => {
    const policy = opt.policy ? (String(opt.policy).toLowerCase() === 'direct' ? 'direct' : opt.policy) : undefined;
    const req = { method, headers: opt.headers, policy, timeout: opt.timeout ? opt.timeout / 1000 : 15 };
    if (typeof opt.body === 'string') req.body = opt.body;
    else if (opt.body !== undefined) req.json = opt.body;
    const r = await reka.fetch(url, req);
    return { status: r.status, headers: r.headers, text: () => r.text(), json: async () => (r.json ? r.json() : JSON.parse(await r.text())), arrayBuffer: async () => (r.arrayBuffer ? r.arrayBuffer() : new TextEncoder().encode(await r.text()).buffer) };
  };
  ctx.http = { get: (u, o) => adapt('GET', u, o), post: (u, o) => adapt('POST', u, o) };
}
// Reka 面板不解析 {light,dark} 自适应色（会取深色值画在浅底上，分割线变黑粗线），
// 返回前统一解析成浅色值
function __resolveLight(node) {
  if (Array.isArray(node)) return node.filter(n => !(n && n.type === 'stack' && !n.children && n.height <= 2)).map(__resolveLight);
  if (node && typeof node === 'object') {
    if ('light' in node && 'dark' in node && Object.keys(node).length === 2) return node.light;
    const out = {};
    for (const k of Object.keys(node)) out[k] = __resolveLight(node[k]);
    // Reka 面板比 Egern 大组件宽：曲线图固定 336 会在右边留空，拉宽到面板内宽
    if (out.type === 'stack' && out.direction === 'row' && Array.isArray(out.children) && out.children.some(c => c && c.flex)) out.width = 368;
    if (out.type === 'stack' && out.direction === 'row' && Array.isArray(out.children) && out.children.some(c => c && c.width === 148)) { out.children.forEach(c => { if (c && c.width === 148) { c.alignItems = 'end'; c.width = 132; } }); }
    return out;
  }
  return node;
}
async function __main(ctx) {
  __adaptReka(ctx);
const POLICY = ((ctx.env && ctx.env.POLICY) || "").toString().trim();
// 填了 POLICY: 全部测速请求强制走该策略组; 不填: 原样走 Egern 规则路由
const http = (() => {
  if (!POLICY) return ctx.http;
  const withPolicy = (fn) => (url, opts = {}) => fn(url, { ...opts, policy: POLICY });
  const h = { get: withPolicy(ctx.http.get.bind(ctx.http)) };
  if (typeof ctx.http.post === 'function') h.post = withPolicy(ctx.http.post.bind(ctx.http));
  return h;
})();
// ==========================================
// 🛠️ 用户配置区 (可自由修改以下参数)
// ==========================================
const CONFIG = {
// 1. 颜色配置
color: {
rabbit: '#E48525', // 🐰 兔子图标颜色 (默认专属橙色)
titleLight: '#E48525', // 📝 标题文字颜色 - 浅色模式
titleDark: '#4DA2FF', // 📝 标题文字颜色 - 深色模式

bgLight: '#FFFFFF', // 🎨 背景颜色 - 浅色模式
bgDark: '#000000', // 🎨 背景颜色 - 深色模式
textLight: '#000000', // 📊 主要数据文字 - 浅色模式
textDark: '#FFFFFF', // 📊 主要数据文字 - 深色模式

subText: '#8E8E93', // ℹ️ 灰色小图标及时间颜色
lineLight: '#000000', // ➖ 顶部粗横线颜色 - 浅色
lineDark: '#FFFFFF', // ➖ 顶部粗横线颜色 - 深色
dividerLight: '#E5E5EA', // 〰️ 中间细分割线 - 浅色
dividerDark: '#333333', // 〰️ 中间细分割线 - 深色
dlLine: '#F6821F', // 📈 下载曲线颜色 (Cloudflare 橙)
ulLine: '#A03FF0' // 📈 上传曲线颜色 (Cloudflare 紫)
},

// 2. 字体大小配置
size: {
header: 22, // 顶部 "Speed Test" 标题大小
time: 12, // ⏱️ 右上角刷新时间大小
sectionTitle: 16, // "您的网络速度" 字体大小
dlNumLarge: 48, // [大组件] 下载数字大小
ulNumLarge: 28, // [大组件] 上传数字大小
pingNumLarge: 24, // [大组件] 延迟/抖动数字大小
dlNumMedium: 36, // [中组件] 下载数字大小
ulNumMedium: 16 // [中组件] 上传/延迟数字大小
}
};
// ==========================================
// 🛑 配置区结束，非核心开发者请勿修改下方代码
// ==========================================

// 提取配置颜色
const C = {
bg: { light: CONFIG.color.bgLight, dark: CONFIG.color.bgDark},
text: { light: CONFIG.color.textLight, dark: CONFIG.color.textDark},
sub: { light: CONFIG.color.subText, dark: CONFIG.color.subText},
line: { light: CONFIG.color.lineLight, dark: CONFIG.color.lineDark},
divider: { light: CONFIG.color.dividerLight, dark: CONFIG.color.dividerDark}
};

const family = ctx.widgetFamily || 'systemMedium';
const isLarge = family === 'systemLarge' || family === 'systemExtraLarge';
const isMedium = family === 'systemMedium';
const isSmall =!isLarge &&!isMedium; // systemSmall 及锁屏尺寸都走紧凑布局
const CACHE_KEY = 'speedtest_cache_v6';

// pl: 数字 = 丢包率百分比; '-' = 一次都没测成 (无缓存且探测全失败到无法统计时仍会给 100, 见下方)
let data = { dl: 0, ul: 0, ping: 0, jitter: 0, pl: '-', ts: 0, dlS: [], ulS: [], dlPing: null, dlJitter: null, ulPing: null, ulJitter: null, ipInfo: null};

try {
const cached = ctx.storage.getJSON(CACHE_KEY);
if (cached && typeof cached.dl === 'number') data = cached;
} catch (e) {}

// ---------- 0) 本次测速线路 IP 信息: CF 官方 /meta, 与测速同一出口 ----------
// 必须带浏览器 UA, 否则该接口返回空 {} (实测)。全程兜底: 失败返回 null。
const fetchMeta = async () => {
try {
const resp = await http.get('https://speed.cloudflare.com/meta', {
timeout: 4000,
headers: {
'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
'Accept': 'application/json',
'Referer': 'https://speed.cloudflare.com/'
}
});
if (resp && resp.status && resp.status !== 200) return null;
const j = (resp && typeof resp.json === 'function') ? await resp.json() : JSON.parse(await resp.text());
if (!j || !j.clientIp) return null;
return {
ip: String(j.clientIp),
org: j.asOrganization || '',
asn: (j.asn !== undefined && j.asn !== null && j.asn !== '') ? `AS${j.asn}` : '',
server: (j.colo && j.colo.city) || '',
proto: String(j.clientIp).includes(':') ? 'IPv6' : 'IPv4'
};
} catch (e) { return null; }
};
const metaPromise = fetchMeta();

const measureStart = Date.now();
let measuredAny = false;

// 90 百分位 (最近秩法): Cloudflare 官方头条数字的口径
const p90 = (nums) => {
if (!nums || nums.length === 0) return 0;
const s = [...nums].sort((a, b) => a - b);
return s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)];
};
// 头条取值池: 优先用 >=512KB 的样本 (小样本被延迟主导, 不代表带宽), 不足 2 个才用全部
const headlinePool = (samples) => {
const big = samples.filter(s => s.bytes >= 512000).map(s => s.mbps);
return big.length >= 2 ? big : samples.map(s => s.mbps);
};

// ---------- 1) 延迟 / 抖动 / 丢包率: 8 次顺序探测 ----------
// 顺序发是为了延迟样本互不干扰; 总预算 6.5 秒, 超过就用已采到的样本收尾,
// 避免弱网下光探测就把脚本超时耗完。
try {
const PROBES = 8;
const PROBE_BUDGET_MS = 6500;
const samples = []; // 成功样本的耗时 (ms), 按探测顺序
let sent = 0;
for (let i = 0; i < PROBES; i++) {
if (i >= 3 && Date.now() - measureStart > PROBE_BUDGET_MS) break;
sent++;
const pt = Date.now();
let ok = false;
try {
const resp = await http.get('https://cp.cloudflare.com/generate_204', { timeout: 2000});
ok =!!resp && resp.status === 204;
} catch (e) { ok = false;}
if (ok) samples.push(Date.now() - pt);
}
if (sent > 0) {
const lost = sent - samples.length;
data.pl = Math.round((lost / sent) * 100);
measuredAny = true;
}
if (samples.length > 0) {
data.ping = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length);
if (samples.length > 1) {
let diffSum = 0;
for (let i = 1; i < samples.length; i++) diffSum += Math.abs(samples[i] - samples[i - 1]);
data.jitter = parseFloat((diffSum / (samples.length - 1)).toFixed(1));
} else {
data.jitter = 0;
}
}
} catch (e) {}

// ---------- 2) 下载测速: 阶梯多样本采样 (仿 Cloudflare) ----------
// 从 0.1MB 逐级加大, 每个样本都把响应体真正读完再按实际字节数算速;
// 下载阶段约 9 秒封顶, 单样本超过 3 秒说明该尺寸已够测准, 停。
const DL_PLAN = [100000, 100000, 500000, 500000, 1000000, 1000000, 3000000, 5000000, 5000000];
const dlSamples = []; // {bytes, mbps, seconds}
try {
const dlPhaseStart = Date.now();
for (const planBytes of DL_PLAN) {
if (Date.now() - measureStart > 22000) break;
let sample = null;
try {
const t0 = Date.now();
const resp = await http.get(`https://speed.cloudflare.com/__down?bytes=${planBytes}&r=${t0}`, {
headers: { 'Cache-Control': 'no-cache'},
timeout: 10000
});
if (resp && resp.status === 200) {
const buf = await resp.arrayBuffer(); // 等 body 全部下完才停表
const seconds = (Date.now() - t0) / 1000;
if (buf && buf.byteLength > 0 && seconds > 0) {
sample = { bytes: buf.byteLength, mbps: (buf.byteLength * 8) / seconds / 1e6, seconds};
dlSamples.push(sample);
}
}
} catch (e) { break; }
if (!sample) break;
if (Date.now() - dlPhaseStart > 9000) break;
if (sample.seconds > 3) break;
}
if (dlSamples.length > 0) {
data.dl = parseFloat(p90(headlinePool(dlSamples)).toFixed(1));
data.dlS = dlSamples.map(s => parseFloat(s.mbps.toFixed(2)));
measuredAny = true;
}
} catch (e) {}

// ---------- 负载延迟/抖动: 背景传输期间并发探测 (CF 的 ↓/↑) ----------
// 先不 await 地发起一笔背景传输, 在它进行期间发 generate_204 探测。
// 自检: 样本必须在背景传输未结束时发起, 且耗时 <= 空载延迟*4+200ms 才采信
// (串行引擎下探测被排队到背景传输之后, 耗时爆表, 自动丢弃); 有效样本 >= 2 才出数。
const medianNum = (nums) => {
if (!nums.length) return null;
const s = [...nums].sort((a, b) => a - b);
const m = Math.floor(s.length / 2);
return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const summarizeLoaded = (times) => {
if (!times || times.length < 2) return null;
let jitter = 0;
let dsum = 0;
for (let i = 1; i < times.length; i++) dsum += Math.abs(times[i] - times[i - 1]);
jitter = parseFloat((dsum / (times.length - 1)).toFixed(1));
return { ping: medianNum(times), jitter};
};
let engineParallel = null; // 引擎并发性: null 未测, 整个运行期只测一次
const probeParallel = async () => {
const one = async () => {
const t = Date.now();
try {
const r = await http.get('https://cp.cloudflare.com/generate_204', { timeout: 2000});
if (r && r.status === 204) return Date.now() - t;
} catch (e) {}
return null;
};
const single = await one();
if (single == null) return true; // 探测本身失败时不拦截, 按并发处理
const t0 = Date.now();
const rs = await Promise.all([one(), one()]);
if (rs[0] == null || rs[1] == null) return true;
return (Date.now() - t0) < single * 1.6; // 齐发总耗时接近单发 = 并发; 接近两倍 = 串行
};
const measureLoaded = async (startBg, idlePing) => {
if (engineParallel === null) engineParallel = await probeParallel();
let bgDone = false;
let bgResult = null;
const spans = []; // 背景传输块时间片 [开始, 结束]; 开始即登记, 结束回填 (在飞的块不隐形)
const beginSpan = () => {
const s = [Date.now(), Infinity];
spans.push(s);
return () => { s[1] = Date.now(); };
};
const bgPromise = (async () => {
try { bgResult = await startBg(beginSpan); } catch (e) {}
bgDone = true;
})();
const maxDur = Math.min(2500, Math.max(800, (idlePing || 250) * 4 + 200));
const times = [];
if (engineParallel) {
for (let i = 0; i < 4; i++) {
if (bgDone) break;
const wasLoading = !bgDone;
const t0 = Date.now();
let ok = false;
try {
const resp = await http.get('https://cp.cloudflare.com/generate_204', { timeout: 2000});
ok = !!resp && resp.status === 204;
} catch (e) { ok = false; }
const dt = Date.now() - t0;
const overlapped = spans.some(([a, b]) => t0 < b && a < t0 + dt);
if (ok && wasLoading && dt <= maxDur && overlapped) times.push(dt);
}
}
await bgPromise;
return { times, bgResult };
};

// ---------- 下载负载延迟 (↓): 背景下载顺带作为一个额外测速样本 ----------
try {
if (dlSamples.length > 0 && Date.now() - measureStart < 18000) {
const { times, bgResult } = await measureLoaded(async (beginSpan) => {
// v2.11: 1MB 一块连续拉约 2.2 秒, 每块读完即释放 (旧版单请求最高 20MB 整包驻留)
const t0 = Date.now();
let total = 0;
while (Date.now() - t0 < 2200 && total < 40000000) {
const endSpan = beginSpan();
try {
const resp = await http.get(`https://speed.cloudflare.com/__down?bytes=1000000&r=${Date.now()}`, {
headers: { 'Cache-Control': 'no-cache'},
timeout: 6000
});
if (!resp || resp.status !== 200) { endSpan(); break; }
const buf = await resp.arrayBuffer();
endSpan();
if (!buf || !buf.byteLength) break;
total += buf.byteLength;
} catch (e) { endSpan(); break; }
}
const sec = (Date.now() - t0) / 1000;
if (total > 0 && sec > 0.2) {
return { bytes: total, mbps: (total * 8) / sec / 1e6, seconds: sec };
}
return null;
}, data.ping);
if (bgResult) {
dlSamples.push(bgResult);
data.dl = parseFloat(p90(headlinePool(dlSamples)).toFixed(1));
data.dlS = dlSamples.map(s => parseFloat(s.mbps.toFixed(2)));
}
const L = summarizeLoaded(times);
if (L) { data.dlPing = L.ping; data.dlJitter = L.jitter; }
}
} catch (e) {}

// ---------- 3) 上传测速: 阶梯多样本采样 (仿 Cloudflare) ----------
const UL_PLAN = [100000, 100000, 300000, 300000, 1000000, 1000000, 3000000];
const ulSamples = []; // {bytes, mbps, seconds}
try {
if (typeof http.post === 'function') {
const ulPhaseStart = Date.now();
for (const planBytes of UL_PLAN) {
if (Date.now() - measureStart > 26000) break;
let sample = null;
try {
const payload = '0'.repeat(planBytes); // ASCII 每字符 1 字节
const t0 = Date.now();
const resp = await http.post('https://speed.cloudflare.com/__up', {
headers: { 'Cache-Control': 'no-cache', 'Content-Type': 'text/plain'},
body: payload,
timeout: 8000
});
const seconds = (Date.now() - t0) / 1000;
if (resp && resp.status === 200 && seconds > 0) {
sample = { bytes: planBytes, mbps: (planBytes * 8) / seconds / 1e6, seconds};
ulSamples.push(sample);
}
} catch (e) { break; }
if (!sample) break;
if (Date.now() - ulPhaseStart > 7000) break;
if (sample.seconds > 3) break;
}
if (ulSamples.length > 0) {
data.ul = parseFloat(p90(headlinePool(ulSamples)).toFixed(2));
data.ulS = ulSamples.map(s => parseFloat(s.mbps.toFixed(2)));
measuredAny = true;
}
}
} catch (e) {}

// ---------- 上传负载延迟 (↑) ----------
try {
if (ulSamples.length > 0 && typeof http.post === 'function' && Date.now() - measureStart < 24000) {
const { times } = await measureLoaded(async (beginSpan) => {
// v2.11: 500KB 一块连续发约 2.2 秒, 避免旧版最高 8MB 大字符串整包驻留
const t0 = Date.now();
const chunk = '0'.repeat(500000);
let total = 0;
while (Date.now() - t0 < 2200 && total < 16000000) {
const endSpan = beginSpan();
try {
const resp = await http.post('https://speed.cloudflare.com/__up', {
headers: { 'Cache-Control': 'no-cache', 'Content-Type': 'text/plain'},
body: chunk,
timeout: 6000
});
endSpan();
if (!resp || resp.status !== 200) break;
total += 500000;
} catch (e) { endSpan(); break; }
}
return null;
}, data.ping);
const L = summarizeLoaded(times);
if (L) { data.ulPing = L.ping; data.ulJitter = L.jitter; }
}
} catch (e) {}

if (measuredAny) {
try { const mi = await metaPromise; if (mi) data.ipInfo = mi; } catch (e) {}
data.ts = Date.now();
try { ctx.storage.setJSON(CACHE_KEY, data);} catch (e) {}
}

// ---------- 渲染 ----------
// InfoIcon 用工厂函数: 每次生成新节点对象, 避免同一对象被多处引用时渲染器串位
const infoIcon = () => ({ type: 'image', src: 'sf-symbol:info.circle', width: 10, height: 10, color: C.sub});

const StatBlock = (title, value, unit, valSize) => {
const valChildren = [
{ type: 'text', text: String(value), font: { size: valSize, weight: 'heavy'}, textColor: C.text, maxLines: 1, minScale: 0.5}
];
if (unit) {
valChildren.push({ type: 'text', text: unit, font: { size: 12, weight: 'bold'}, textColor: C.text, maxLines: 1});
}
return {
type: 'stack', direction: 'column', gap: 2,
children: [
{
type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
children: [
{ type: 'text', text: title, font: { size: 12, weight: 'bold'}, textColor: C.text, maxLines: 1, minScale: 0.7},
infoIcon()
]
},
{
type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
children: valChildren
}
]
};
};

// 小号专用迷你指标: 无 info 图标, 数字与单位同行, 字号小
const MiniStat = (title, value, unit) => ({
type: 'stack', direction: 'column', gap: 1,
children: [
{ type: 'text', text: title, font: { size: 10, weight: 'bold'}, textColor: C.sub, maxLines: 1},
{
type: 'stack', direction: 'row', alignItems: 'center', gap: 3,
children: [
{ type: 'text', text: String(value), font: { size: 14, weight: 'heavy'}, textColor: C.text, maxLines: 1, minScale: 0.6},
{ type: 'text', text: unit, font: { size: 9, weight: 'bold'}, textColor: C.text, maxLines: 1}
]
}
]
});

// ---------- 曲线图: 由样本现场生成 SVG (与网络诊断雷达同款 data-URI 图片渲染) ----------
const svgURI = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
const sparkline = (samples, color, width, height) => {
if (!samples || samples.length < 2) return null;
const peak = p90(samples);
const max = Math.max(...samples, peak) * 1.12;
const stepX = width / (samples.length - 1);
const X = (i) => (i * stepX).toFixed(1);
const Y = (v) => (height - 2 - (v / max) * (height - 8)).toFixed(1);
const pts = samples.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
const area = `0,${height} ${pts} ${width},${height}`;
const p90y = Y(peak);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><polygon points="${area}" fill="${color}" opacity="0.16"/><line x1="0" y1="${p90y}" x2="${width}" y2="${p90y}" stroke="#8E8E93" stroke-width="1" stroke-dasharray="4 3"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
return { type: 'image', src: svgURI(svg), width: width, height: height};
};

// 时间显示的是"这份数据的测量时间": 本次测成功就是现在, 用的是缓存就显示缓存的时间
const shownTime = data.ts? new Date(data.ts): new Date();
const timeStr = `${String(shownTime.getHours()).padStart(2, '0')}:${String(shownTime.getMinutes()).padStart(2, '0')}`;

const plValue = (typeof data.pl === 'number')? data.pl: '-';
const plUnit = (typeof data.pl === 'number')? '%': '';

const makeHeader = (compact) => ({
type: 'stack', direction: 'column', gap: compact? 4: 8,
children: [
{
type: 'stack', direction: 'row', alignItems: 'center', gap: compact? 5: 8,
children: compact? [
{ type: 'image', src: 'sf-symbol:hare.fill', width: 15, height: 15, color: CONFIG.color.rabbit},
{ type: 'text', text: 'Speed Test', font: { size: 15, weight: 'heavy'}, textColor: { light: CONFIG.color.titleLight, dark: CONFIG.color.titleDark}, maxLines: 1, minScale: 0.7},
{ type: 'spacer'},
{ type: 'text', text: timeStr, font: { size: 11, weight: 'medium'}, textColor: C.sub, maxLines: 1}
]: [
{ type: 'image', src: 'sf-symbol:hare.fill', width: CONFIG.size.header, height: CONFIG.size.header, color: CONFIG.color.rabbit},
{ type: 'text', text: 'Speed Test', font: { size: CONFIG.size.header, weight: 'heavy'}, textColor: { light: CONFIG.color.titleLight, dark: CONFIG.color.titleDark}, maxLines: 1, minScale: 0.7},
{ type: 'spacer'},
{ type: 'text', text: `time ${timeStr}`, font: { size: CONFIG.size.time, weight: 'medium'}, textColor: C.sub, maxLines: 1}
]
},
{ type: 'stack', height: compact? 1: 2, backgroundColor: C.line}
]
});

let content;
let padding = 18;

if (isLarge) {
// ---------- 大号: 仿 speed.cloudflare.com 版式 (v2.5) ----------
// Download/Upload 大数字 + 全宽曲线; 底部三列指标按官网成组:
// 标题 -> 空载大字 -> ↓ 下载负载 -> ↑ 上传负载 (Packet Loss 无负载行)。
const CHART_W = typeof reka !== 'undefined' ? 368 : 336;
const dlChart = sparkline(data.dlS, CONFIG.color.dlLine, CHART_W, 38);
const ulChart = sparkline(data.ulS, CONFIG.color.ulLine, CHART_W, 30);
padding = 14;

const cfLabel = (title) => ({
type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
children: [
{ type: 'text', text: title, font: { size: 13, weight: 'bold'}, textColor: C.text, maxLines: 1},
infoIcon()
]
});
const cfBig = (value, unit, size) => ({
type: 'stack', direction: 'row', alignItems: 'end', gap: 5,
children: [
{ type: 'text', text: String(value), font: { size: size, weight: 'heavy'}, textColor: C.text, maxLines: 1, minScale: 0.5},
{ type: 'text', text: unit, font: { size: 13, weight: 'bold'}, textColor: C.text, maxLines: 1}
]
});
const p90Caption = { type: 'text', text: '90th percentile', font: { size: 8, weight: 'medium'}, textColor: C.sub, maxLines: 1};

// 负载行 (官网样式): 彩色箭头 + 黑色数值, ↓ 一行 ↑ 一行
const loadedRow = (arrow, val, color) => ({
type: 'stack', direction: 'row', alignItems: 'center', gap: 3,
children: [
{ type: 'text', text: arrow, font: { size: 10, weight: 'bold'}, textColor: color, maxLines: 1},
{ type: 'text', text: `${val} ms`, font: { size: 10, weight: 'medium'}, textColor: C.text, maxLines: 1}
]
});
// 底部指标组: 标题 -> 空载大字 -> ↓/↑ 负载行 (测到才挂)
const cfMini = (title, value, unit, dlLoaded, ulLoaded) => {
const kids = [
cfLabel(title),
{
type: 'stack', direction: 'row', alignItems: 'end', gap: 3,
children: [
{ type: 'text', text: String(value), font: { size: 18, weight: 'heavy'}, textColor: C.text, maxLines: 1, minScale: 0.5},
{ type: 'text', text: unit, font: { size: 11, weight: 'bold'}, textColor: C.text, maxLines: 1}
]
}
];
if (dlLoaded !== null && dlLoaded !== undefined) kids.push(loadedRow('↓', dlLoaded, CONFIG.color.dlLine));
if (ulLoaded !== null && ulLoaded !== undefined) kids.push(loadedRow('↑', ulLoaded, CONFIG.color.ulLine));
return { type: 'stack', direction: 'column', alignItems: 'start', gap: 2, flex: 1, children: kids};
};

const dlLeftKids = [cfLabel('Download'), cfBig(data.dl, 'Mbps', 40)];
if (dlChart) dlLeftKids.push(p90Caption);
// 右上: 本次测速线路 IP 信息 (取不到就不显示, 版式与之前一致)
let dlHeadNode;
if (data.ipInfo) {
const ii = data.ipInfo;
const infoKids = [
{ type: 'text', text: ii.ip, font: { size: 12.5, weight: 'bold' }, textColor: C.text, maxLines: 1, minScale: 0.55 }
];
if (ii.org) infoKids.push({ type: 'text', text: ii.org, font: { size: 9.5, weight: 'medium' }, textColor: C.text, maxLines: 1, minScale: 0.65 });
if (ii.asn) infoKids.push({ type: 'text', text: ii.asn, font: { size: 9, weight: 'medium' }, textColor: C.sub, maxLines: 1, minScale: 0.7, textAlign: 'right' });
const srvLine = [ii.server, ii.proto].filter(Boolean).join(' · ');
if (srvLine) infoKids.push({ type: 'text', text: srvLine, font: { size: 9, weight: 'medium' }, textColor: C.sub, maxLines: 1, minScale: 0.7, textAlign: 'right' });
dlHeadNode = {
type: 'stack', direction: 'row', alignItems: 'start', gap: 8,
children: [
{ type: 'stack', direction: 'column', alignItems: 'start', gap: 3, children: dlLeftKids },
{ type: 'spacer'},
{ type: 'stack', direction: 'column', alignItems: 'start', gap: 2, width: 148, children: infoKids }
]
};
} else {
dlHeadNode = { type: 'stack', direction: 'column', alignItems: 'start', gap: 3, children: dlLeftKids };
}
const dlKids = [dlHeadNode];
if (dlChart) dlKids.push(dlChart);
const ulKids = [cfLabel('Upload'), cfBig(data.ul, 'Mbps', 26)];
if (ulChart) { ulKids.push(p90Caption); ulKids.push(ulChart); }

content = [
makeHeader(false),
{ type: 'spacer', length: 6},
{ type: 'stack', direction: 'column', alignItems: 'start', gap: 3, children: dlKids},
{ type: 'spacer', length: 8},
{ type: 'stack', height: 1, backgroundColor: C.divider},
{ type: 'spacer', length: 6},
{ type: 'stack', direction: 'column', alignItems: 'start', gap: 3, children: ulKids},
{ type: 'spacer', length: 18},
{
type: 'stack', direction: 'row', alignItems: 'start', gap: 8,
children: [
cfMini('Latency', data.ping, 'ms', data.dlPing, data.ulPing),
cfMini('Jitter', data.jitter, 'ms', data.dlJitter, data.ulJitter),
cfMini('Packet Loss', plValue, plUnit, null, null)
]
}
];
} else if (isMedium) {
content = [
makeHeader(false),
{ type: 'spacer', length: 8},
{ type: 'text', text: '您的网络速度', font: { size: Math.max(12, CONFIG.size.sectionTitle - 2), weight: 'bold'}, textColor: C.text},
{ type: 'spacer', length: 8},
{
type: 'stack', direction: 'row', alignItems: 'center',
children: [
{
type: 'stack', flex: 1, children: [StatBlock('下载速度', data.dl, 'Mbps', CONFIG.size.dlNumMedium)]
},
{ type: 'spacer', length: 8},
{
type: 'stack', direction: 'column', flex: 1, gap: 6,
children: [
StatBlock('上传速度', data.ul, 'Mbps', CONFIG.size.ulNumMedium),
StatBlock('网络延迟', data.ping, 'ms', CONFIG.size.ulNumMedium),
// 中号高度塞不下第三个完整 StatBlock, 丢包率用单行紧凑形式
{
type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
children: [
{ type: 'text', text: '丢包率', font: { size: 12, weight: 'bold'}, textColor: C.text, maxLines: 1},
{ type: 'text', text: `${plValue}${plUnit}`, font: { size: CONFIG.size.ulNumMedium, weight: 'heavy'}, textColor: C.text, maxLines: 1}
]
}
]
}
]
}
];
} else {
// ---------- 小号专用布局: 单列下载 + 2x2 迷你指标, 无 info 图标, 无副标题 ----------
padding = 12;
content = [
makeHeader(true),
{ type: 'spacer', length: 6},
{
type: 'stack', direction: 'column', gap: 1,
children: [
{ type: 'text', text: '下载速度', font: { size: 11, weight: 'bold'}, textColor: C.sub, maxLines: 1},
{
type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
children: [
{ type: 'text', text: String(data.dl), font: { size: 30, weight: 'heavy'}, textColor: C.text, maxLines: 1, minScale: 0.6},
{ type: 'text', text: 'Mbps', font: { size: 11, weight: 'bold'}, textColor: C.text, maxLines: 1}
]
}
]
},
{ type: 'spacer', length: 8},
{
type: 'stack', direction: 'row', gap: 8,
children: [
{ type: 'stack', flex: 1, children: [MiniStat('上传', data.ul, 'Mbps')]},
{ type: 'stack', flex: 1, children: [MiniStat('延迟', data.ping, 'ms')]}
]
},
{ type: 'spacer', length: 6},
{
type: 'stack', direction: 'row', gap: 8,
children: [
{ type: 'stack', flex: 1, children: [MiniStat('抖动', data.jitter, 'ms')]},
{ type: 'stack', flex: 1, children: [MiniStat('丢包率', plValue, plUnit)]}
]
}
];
}

return {
type: 'widget',
padding: padding,
backgroundColor: C.bg,
children: content
};
}

export default async function (ctx) {
  const r = await __main(ctx);
  return __withCards(typeof reka !== 'undefined' ? __resolveLight(r) : r);
}

// 桌面小组件结构化卡片：从面板视图文字中提取 标签/数值 对
function __cardsFromView(view) {
  const texts = [];
  const walk = n => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'text' && n.text) texts.push(String(n.text).trim());
    (n.children || []).forEach(walk);
  };
  walk(view);
  const cards = [], used = new Set();
  const isNum = t => /^[¥$]?-?[\d.,]+\s*(%|ms|Mbps|GB|MB|KB|元|天|分)?$/i.test(t) || /^\d+\.\d+\.\d+\.\d+$/.test(t);
  for (let i = 0; i < texts.length && cards.length < 8; i++) {
    const t = texts[i];
    if (used.has(i) || !isNum(t)) continue;
    let label = '';
    for (let j = i - 1; j >= 0 && j >= i - 2; j--) {
      if (!used.has(j) && !isNum(texts[j]) && texts[j].length <= 12 && !/更新|^\d{2}-\d{2}/.test(texts[j])) { label = texts[j]; used.add(j); break; }
    }
    if (!label) continue;
    used.add(i);
    let sub = '';
    if (i + 1 < texts.length && /^[▲▼↑↓]/.test(texts[i + 1])) { sub = texts[i + 1]; used.add(i + 1); }
    cards.push({ label, value: t, ...(sub ? { subtitle: sub } : {}) });
  }
  return cards;
}
function __withCards(view) {
  try {
    if (view && typeof view === 'object' && !view.cards) {
      const cards = __cardsFromView(view);
      if (cards.length) return view;
    }
  } catch (e) {}
  return view;
}

// 桌面大组件高度有限：整体等比压缩视图，避免上下超出边界
function __shrinkView(n) {
  if (!n || typeof n !== 'object') return n;
  if (Array.isArray(n.children)) n.children = n.children.filter(c => c && c.type !== 'spacer').map(__shrinkView);
  if (n.font && n.font.size) n.font.size = Math.max(8, Math.round(n.font.size * 0.88));
  for (const k of ['gap','spacing']) if (typeof n[k] === 'number') n[k] = Math.round(n[k] * 0.75);
  if (typeof n.padding === 'number') n.padding = Math.round(n.padding * 0.7);
  if (Array.isArray(n.padding)) n.padding = n.padding.map(v => Math.round(v * 0.7));
  if (typeof n.height === 'number' && n.height > 24) n.height = Math.round(n.height * 0.82);
  return n;
}

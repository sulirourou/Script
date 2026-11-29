// @name XPTV Forward VOD
// @version 1.0.1
// @description 把 XPTV 订阅转发为 DreamBy 自定义媒体库的 VOD 脚本
// @author DreamBy
// @license MIT
// @homepage https://app.dreamby.vip
// @support https://app.dreamby.vip
// @icon https://app.dreamby.vip/favicon.ico
// @match *://*/*
// @grant none
// @run-at document-start
// ==/UserScript==
// 把 XPTV 订阅转发为 DreamBy 可用的自定义媒体库：
// 1. 在 DreamBy 中添加本脚本；
// 2. 加载 all.json 订阅，生成全部站点；
// 3. 各站点作为 VOD 源；
// 4. 支持搜索、详情与播放；
// 注意：本脚本依赖各站点的 CMS API，站点变更可能导致失效。
// 本文件基于 DreamBy 官方示例（MIT）修改，订阅地址改为自有仓库。

const SOURCE_ID = 'xptv-forward-vod';
const SOURCE_NAME = 'XPTV Forward VOD';
const SOURCE_TYPE = 'vod';
const SUBSCRIPTION_URL = 'https://raw.githubusercontent.com/sulirourou/Script/main/VOD/all.json';
const DEFAULT_SITES = [];
const USER_AGENT = 'Mozilla/5.0 (compatible; DreamBy/1.0)';
function logError() { try { if (typeof console !== 'undefined' && console.error) console.error.apply(console, arguments); } catch (e) {} }

let configCache = null;
let loadConfigPromise = null;

function fetchJSON(url, options = {}) {
const headers = { Accept: 'application/json', 'User-Agent': USER_AGENT, ...(options.headers || {}) };
let p;
if (typeof Widget !== 'undefined' && Widget.http && typeof Widget.http.get === 'function') {
p = Widget.http.get(url, { headers: headers, timeout: 15 });
} else if (typeof $http !== 'undefined' && $http && typeof $http.get === 'function') {
p = $http.get(url, { headers: headers, timeout: 15 });
} else if (typeof fetch === 'function') {
p = fetch(url, { headers: headers, redirect: 'follow' }).then(function (resp) {
if (!resp.ok) throw new Error('HTTP ' + resp.status);
return resp.text();
});
} else {
return Promise.reject(new Error('当前小程序环境缺少 HTTP 请求能力'));
}
return Promise.resolve(p).then(function (response) {
const raw = response && response.data !== undefined ? response.data : response && response.body !== undefined ? response.body : response;
if (raw && typeof raw === 'object') return raw;
const text = String(raw == null ? '' : raw).trim();
if (!text) throw new Error('HTTP 空响应');
return JSON.parse(text);
});
}

function normalizeSites(data) {
const raw = Array.isArray(data)? data: data?.sites || data?.list || data?.data || [];
return normalizeList(raw)
.filter((site) => site && site.url && site.status!== 'disabled')
.map((site) => ({
name: site.name || site.title || site.url,
url: site.url,
api: site.api || site.url,
group: site.group || site.type || site.category || 'other',
icon: site.icon || '',
remarks: site.remarks || '',
type: site.type || '',
ext: typeof site.ext === 'string'? site.ext: site.ext? JSON.stringify(site.ext): '',
sort: site.sort?? site.order?? site.index?? 0,
}))
.sort((a, b) => (a.sort - b.sort) || String(a.name).localeCompare(String(b.name)));
}

function loadConfig() {
if (configCache) return Promise.resolve(configCache);
if (loadConfigPromise) return loadConfigPromise;
loadConfigPromise = fetchJSON(SUBSCRIPTION_URL)
.then((data) => {
const sites = normalizeSites(data);
const seen = new Set();
configCache = sites.filter((site) => {
const key = `${site.url}||${site.api}`;
if (seen.has(key)) return false;
seen.add(key);
return true;
});
return configCache;
})
.catch((error) => {
logError('[XPTV Forward VOD] load config failed', error);
configCache = normalizeSites(DEFAULT_SITES);
return configCache;
});
return loadConfigPromise;
}

function buildSiteList(sites) {
return sites.map((site) => ({
id: `${SOURCE_ID}:${encodeURIComponent(site.url)}`,
siteId: `${SOURCE_ID}:${encodeURIComponent(site.url)}`,
title: cleanSiteTitle(site.name),
name: cleanSiteTitle(site.name),
subtitle: groupTitle(site.group),
group: site.group,
url: site.url,
api: site.api,
icon: site.icon || `${site.api.replace(/\/$/, '')}/favicon.ico`,
remarks: site.remarks || '',
type: site.type || '',
ext: site.ext || '',
}));
}

function getSiteList() {
return loadConfig().then((sites) => buildSiteList(sites));
}

function getHome() {
return loadConfig().then((sites) => {
const list = buildSiteList(sites);
return {
class: [
{ type_id: 'movie', type_name: '【电影】'},
{ type_id: 'anime', type_name: '【动漫】'},
{ type_id: 'cloud', type_name: '【云盘】'},
{ type_id: 'other', type_name: '【其他】'},
],
list,
filters: {},
};
});
}

function getHomeContent() { return getHome();}

function fetchSiteSearch(site, keyword) {
const urls = [
`${site.api.replace(/\/$/, '')}/api.php/provide/vod?ac=detail&wd=${encodeURIComponent(keyword)}`,
`${site.api.replace(/\/$/, '')}/api.php/provide/vod?ac=videolist&wd=${encodeURIComponent(keyword)}`,
];
return (async () => {
for (const url of urls) {
try {
const data = await fetchJSON(url);
const list = normalizeList(data?.list);
if (list.length) {
return list.map((item) => ({
vod_id: item.vod_id || item.id || '',
vod_name: item.vod_name || item.name || '',
vod_pic: item.vod_pic || item.pic || '',
vod_remarks: item.vod_remarks || item.remarks || '',
type_name: item.type_name || item.typeName || '',
vod_year: item.vod_year || '',
vod_area: item.vod_area || '',
vod_actor: item.vod_actor || '',
vod_director: item.vod_director || '',
vod_content: item.vod_content || item.vod_blurb || '',
site,
}));
}
} catch (error) { logError('[XPTV Forward VOD] search failed', site.url, error);}
}
return [];
})();
}

function search(keyword) {
return loadConfig().then(async (sites) => {
const results = await Promise.all(sites.map((site) => fetchSiteSearch(site, keyword)));
const seen = new Set();
const list = [];
for (const item of results.flat()) {
const key = `${item.vod_name}||${item.vod_id}||${item.site?.url}`;
if (seen.has(key)) continue;
seen.add(key);
list.push({
id: buildPlayId(item.site, { name: item.vod_name, url: String(item.vod_id), vodId: String(item.vod_id)}),
vod_id: item.vod_id,
vod_name: item.vod_name,
vod_pic: item.vod_pic,
vod_remarks: item.vod_remarks,
type_name: item.type_name,
vod_year: item.vod_year,
site: item.site,
});
if (list.length >= 60) break;
}
return { list};
});
}

function parsePlayUrl(playUrl) {
const sources = String(playUrl || '').split('$$$').filter(Boolean);
const episodes = [];
sources.forEach((source, sourceIndex) => {
source.split('#').filter(Boolean).forEach((part) => {
const [name, url] = part.split('$');
if (!url) return;
episodes.push({ name: name || `【第${episodes.length + 1}集】`, url: url.trim(), source: sourceIndex});
});
});
return episodes;
}

function buildPlayId(site, episode) {
return `xptv:${base64Encode(JSON.stringify({ site: { url: site.url, api: site.api, name: site.name}, episode, vodName: episode.vodName || episode.name || ''}))}`;
}

function getDetail(id) {
const payload = decodePayload(id);
const site = payload.site || {};
const vodId = payload.vodId || payload.episode?.vodId || payload.episode?.url || '';
const vodName = payload.vodName || payload.episode?.vodName || payload.episode?.name || '';
if (payload.playUrl) {
return Promise.resolve({
vod_id: vodId, vod_name: vodName,
vod_play_from: site.name || site.url || '',
vod_play_url: `${vodName}$${payload.playUrl}`,
episodes: [{ name: vodName, url: payload.playUrl, playUrl: payload.playUrl}],
});
}
const api = String(site.api || site.url || '').replace(/\/$/, '');
if (!api ||!vodId) return Promise.resolve({ vod_id: vodId, vod_name: vodName, episodes: []});
return fetchJSON(`${api}/api.php/provide/vod?ac=detail&ids=${encodeURIComponent(vodId)}`)
.then((data) => {
const item = normalizeList(data?.list)[0] || {};
const playUrl = item.vod_play_url || '';
const episodes = parsePlayUrl(playUrl).map((episode) => ({
...episode,
playUrl: buildPlayId(site, {...episode, vodId: String(vodId), vodName: item.vod_name || vodName}),
}));
return {
vod_id: vodId,
vod_name: item.vod_name || vodName,
vod_pic: item.vod_pic || '',
vod_remarks: item.vod_remarks || '',
type_name: item.type_name || '',
vod_year: item.vod_year || '',
vod_content: item.vod_content || '',
vod_play_from: site.name || site.url || '',
vod_play_url: playUrl,
episodes,
};
})
.catch((error) => { logError('[XPTV Forward VOD] detail failed', error); return { vod_id: vodId, vod_name: vodName, episodes: []};});
}

function getPlay(id) {
const payload = decodePayload(id);
const playUrl = payload.playUrl || payload.episode?.url || '';
const site = payload.site || {};
if (!playUrl) return Promise.resolve({ url: '', type: 'm3u8'});
return Promise.resolve({
url: playUrl,
type: extensionFromURL(playUrl) === 'mp4'? 'mp4': 'm3u8',
headers: { Referer: site.url || '', 'User-Agent': USER_AGENT},
});
}
function getPlayInfo(id) { return getPlay(id);}

function decodePayload(value) {
const text = String(value || '');
if (!text.startsWith('xptv:')) return {};
try { return JSON.parse(base64Decode(text.slice(5))) || {};}
catch (error) { return {};}
}

function normalizeList(value) { return Array.isArray(value)? value: [];}

function inferType(title, card) {
const text = `${title || ''} ${card && (card.remarks || card.typeName || card.type_name) || ''}`;
if (/(第\d+季|第\d+集|season|episode)/i.test(text)) return 'series';
return 'movie';
}

function groupTitle(group) {
if (group === 'movie') return '【电影】';
if (group === 'anime') return '【动漫】';
if (group === 'cloud') return '【云盘】';
return '【其他】';
}

function cleanSiteTitle(value) {
return String(value || '').replace(/^[\[\(【].*?[\]\)】]/, '').replace(/\s+/g, ' ').trim();
}

function extensionFromURL(url) {
const match = String(url || '').split('?')[0].match(/\.([A-Za-z0-9]+)$/);
return match? match[1].toLowerCase(): '';
}

function safeParseJSON(value) {
if (typeof value!== 'string') return value || null;
try { return JSON.parse(value);} catch (error) { return null;}
}

function argsify(ctx) {
if (!ctx) return {};
if (typeof ctx === 'string') {
try { return JSON.parse(ctx);} catch (error) { return { value: ctx};}
}
return ctx;
}

function base64Encode(text) {
if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(text)));
if (typeof $utils!== 'undefined' && $utils.base64Encode) return $utils.base64Encode(text);
return text;
}

function base64Decode(text) {
try {
if (typeof atob === 'function') return decodeURIComponent(escape(atob(text)));
} catch (error) {
try { return atob(text);} catch (_) {}
}
if (typeof $utils!== 'undefined' && $utils.base64Decode) return $utils.base64Decode(text);
return text;
}

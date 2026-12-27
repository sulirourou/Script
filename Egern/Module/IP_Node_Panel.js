// IP信息面板增强：点哪个策略组/节点，就看哪个的出口
// 需将 Egern「IP 信息 URL」显式设为 http://ip-api.com/json/${ip}?lang=zh-CN&nc=1（留空会走原生面板）
// 策略组识别：① ${ip} 精确匹配 ② 对比 ctx.storage 唯一/收敛变化（多出口池抑抖）③ 30s 内同入口连点沿用；冲突或未命中拒猜
// 纯净度：优先经策略组查 my.ippure.com（钉 v4），失败自动回退双栈竞速（cloudflare.com / api64.ipify.org）

// ==================== 1. CONFIG & TEXT ====================

const __IPAPI_FIELDS = 'status,country,countryCode,regionName,city,zip,lat,lon,timezone,offset,isp,org,as,asname,reverse,mobile,proxy,hosting,query';

const __NO_CACHE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
};

const __KV_KEY = 'ipcheck_groups';
const __KV_TTL = 24 * 3600 * 1000;
const __KV_LAST_TTL = 30 * 1000;
const __KV_POOL_MAX = 6;
const __KV_RECENT_MAX = 4;
const __KV_RECENT_TTL = 30 * 60 * 1000;
const __KV_MAX = 16;

const TEXT = {
  purityIpv6: '仅支持IPV4评分',
  purityFailed: '未测得',
  unmatchedTip: '请先切换至目标节点，并确认所在策略组已填入模块变量',
  noGroupsTip: '请在模块变量中填写至少一个手动选择策略组',
  conflictTip: '检测到多个策略组同时变动，请确认均为手动选择组并单次切换后重试',
  missingUrlIpTip: '未读到节点 IP，请将 IP 信息 URL 设为 http://ip-api.com/json/${ip}?lang=zh-CN&nc=1',
  probeFailReset: '请求失败（连接中断）',
  probeFailTimeout: '请求失败（连接超时）',
  probeFailRefused: '请求失败（拒绝连接）',
  probeFailDns: '请求失败（域名解析失败）',
  probeFailTls: '请求失败（握手失败）',
  probeFailUnreach: '请求失败（网络不可达）',
  probeFailHttp: '请求失败（服务无响应）',
  probeFailGeneric: '请求失败（节点不可用）',
  typeHosting: '机房IP（云服务器）',
  typeProxy: '代理IP（被标记为代理出口）',
  typeMobile: '移动网络IP',
  typeNormal: '普通IP（未被标记为代理或机房）',
};

const COUNTRY_ZH = {
  US: '美国', JP: '日本', HK: '香港', TW: '台湾', SG: '新加坡', KR: '韩国',
  GB: '英国', DE: '德国', FR: '法国', NL: '荷兰', CA: '加拿大', AU: '澳大利亚',
  CN: '中国', MO: '澳门', CH: '瑞士', SE: '瑞典', ES: '西班牙', IT: '意大利',
  IN: '印度', BR: '巴西', RU: '俄罗斯', TR: '土耳其', AE: '阿联酋', MY: '马来西亚',
  TH: '泰国', VN: '越南', PH: '菲律宾', ID: '印度尼西亚', NZ: '新西兰', PL: '波兰',
  FI: '芬兰', NO: '挪威', DK: '丹麦', IE: '爱尔兰', AT: '奥地利', BE: '比利时',
  NG: '尼日利亚',
};

const TIERS = [[15, '优质'], [25, '良好'], [40, '普通'], [50, '低危'], [70, '中危'], [100, '高危']];
const tierOf = (s) => (TIERS.find(([max]) => s <= max) || [0, '高危'])[1];

function __trunc(v, max) {
  const s = String(v);
  return s.length > max ? s.slice(0, max) + '…' : s;
}

function isDebugOn(ctx) {
  const v = ctx && ctx.env && ctx.env.DEBUG;
  if (v == null || String(v).trim() === '') return true;
  return /^(开启|on|true|1)$/i.test(String(v).trim());
}

function flagOf(code) {
  if (!code || code === 'TW' || !/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(0x1F1E6 + code.charCodeAt(0) - 65, 0x1F1E6 + code.charCodeAt(1) - 65) + ' ';
}

function countryName(code, fallback) {
  if (code && COUNTRY_ZH[code]) return COUNTRY_ZH[code];
  try {
    const n = new Intl.DisplayNames(['zh-Hans'], { type: 'region' }).of(code);
    if (n && n !== code) return n;
  } catch (_) {}
  return fallback || code || '未知';
}

// ==================== 2. STORAGE ====================

function kvLoad(ctx, now) {
  const empty = { v: 1, m: {}, last: null };
  if (!ctx || !ctx.storage || typeof ctx.storage.getJSON !== 'function') return empty;
  let raw = null;
  try {
    raw = ctx.storage.getJSON(__KV_KEY);
  } catch (_) {
    return empty;
  }
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return empty;
  const m = {};
  let pruned = false;
  if (raw.m && typeof raw.m === 'object') {
    for (const k of Object.keys(raw.m)) {
      const e = raw.m[k];
      if (e && typeof e === 'object' && typeof e.ts === 'number' && now - e.ts <= __KV_TTL) {
        m[k] = {
          ip: e.ip ? String(e.ip) : '',
          err: e.err ? String(e.err) : '',
          errNode: e.errNode ? String(e.errNode) : '',
          pool: Array.isArray(e.pool) ? [...new Set(e.pool.map(String).filter(Boolean))].slice(-__KV_POOL_MAX) : [],
          bounces: typeof e.bounces === 'number' && e.bounces > 0 ? Math.min(e.bounces, 10) : 0,
          recent: Array.isArray(e.recent)
            ? e.recent
              .filter((x) => x && typeof x === 'object' && x.ip && typeof x.ts === 'number' && now - x.ts <= __KV_RECENT_TTL)
              .map((x) => ({ ip: String(x.ip), ts: x.ts }))
              .slice(-__KV_RECENT_MAX)
            : [],
          ts: e.ts,
        };
      } else {
        pruned = true;
      }
    }
  }
  let last = null;
  if (raw.last && typeof raw.last === 'object' && typeof raw.last.ts === 'number' && now - raw.last.ts <= __KV_LAST_TTL) {
    const groups = Array.isArray(raw.last.groups)
      ? raw.last.groups.map(String).filter(Boolean)
      : (raw.last.group ? [String(raw.last.group)] : []);
    if (groups.length) {
      last = {
        groups,
        group: groups[0],
        urlIp: raw.last.urlIp ? String(raw.last.urlIp) : '',
        ts: raw.last.ts,
      };
    } else {
      pruned = true;
    }
  } else if (raw.last != null) {
    pruned = true;
  }
  if (Object.keys(m).length === 0 && !last) {
    try {
      if (typeof ctx.storage.delete === 'function') ctx.storage.delete(__KV_KEY);
    } catch (_) {}
    return empty;
  }
  if (pruned) {
    try {
      if (typeof ctx.storage.setJSON === 'function') ctx.storage.setJSON(__KV_KEY, { v: 1, m, last });
    } catch (_) {}
  }
  return { v: 1, m, last };
}

function kvSave(ctx, state, now) {
  if (!ctx || !ctx.storage) return;
  const entries = Object.entries((state && state.m) || {})
    .filter(([, e]) => e && typeof e.ts === 'number' && now - e.ts <= __KV_TTL)
    .sort((a, b) => b[1].ts - a[1].ts)
    .slice(0, __KV_MAX);
  const m = {};
  for (let i = 0; i < entries.length; i++) m[entries[i][0]] = entries[i][1];
  const last = state && state.last
    && ((Array.isArray(state.last.groups) && state.last.groups.length) || state.last.group)
    && typeof state.last.ts === 'number' && now - state.last.ts <= __KV_LAST_TTL
    ? state.last
    : null;
  try {
    if (Object.keys(m).length === 0 && !last) {
      if (typeof ctx.storage.delete === 'function') ctx.storage.delete(__KV_KEY);
    } else if (typeof ctx.storage.setJSON === 'function') {
      ctx.storage.setJSON(__KV_KEY, { v: 1, m, last });
    }
  } catch (_) {}
}

// ==================== 3. PROBE ====================

function safeLookupIP(ctx, target) {
  if (!ctx || typeof ctx.lookupIP !== 'function' || !target) return null;
  try {
    const lv = ctx.lookupIP(target);
    if (lv && typeof lv.then === 'function') return null;
    return lv || null;
  } catch (_) {
    return null;
  }
}

function firstIpOk(probes) {
  return new Promise((resolve) => {
    let settled = false;
    let pending = probes.length;
    const errs = new Array(probes.length);
    if (!pending) {
      resolve({ ip: '', via: '', errs: [] });
      return;
    }
    for (let i = 0; i < probes.length; i++) {
      const p = probes[i];
      Promise.resolve().then(() => p.run()).then((res) => {
        if (settled) return;
        if (res && res.ip) {
          settled = true;
          resolve({ ip: String(res.ip).trim(), via: p.via, errs: [] });
          return;
        }
        errs[i] = p.label + '：' + ((res && res.err) || '返回无 IP');
        pending--;
        if (pending === 0) {
          settled = true;
          resolve({ ip: '', via: '', errs });
        }
      }).catch((e) => {
        if (settled) return;
        errs[i] = p.label + '：' + __trunc((e && e.message) || e, 100);
        pending--;
        if (pending === 0) {
          settled = true;
          resolve({ ip: '', via: '', errs });
        }
      });
    }
  });
}

async function fetchInfo(ctx, target) {
  try {
    const r = await ctx.http.get(
      'http://ip-api.com/json/' + encodeURIComponent(target) + '?lang=zh-CN&fields=' + __IPAPI_FIELDS,
      { policy: 'DIRECT', timeout: 5000 }
    );
    if (r && r.status === 200) return await r.json();
  } catch (_) {}
  return null;
}

function extractErrNode(text) {
  if (!text) return '';
  const m = String(text).match(/\(via\s+([^:()]+?):/);
  return m && m[1] ? m[1].trim() : '';
}

function matchFailText(s) {
  if (!s) return '';
  if (/timed?\s*out|timeout|deadline/i.test(s)) return TEXT.probeFailTimeout;
  if (/connection\s*reset|unexpected\s*eof|\beof\b|broken\s*pipe|closed|aborted/i.test(s)) return TEXT.probeFailReset;
  if (/connection\s*refused|refused/i.test(s)) return TEXT.probeFailRefused;
  if (/\bdns\b|resolve|lookup|no\s*such\s*host|nodename/i.test(s)) return TEXT.probeFailDns;
  if (/\btls\b|\bssl\b|handshake|certificate/i.test(s)) return TEXT.probeFailTls;
  if (/unreachable|no\s*route/i.test(s)) return TEXT.probeFailUnreach;
  if (/\bHTTP\s*[45]\d\d\b/i.test(s)) return TEXT.probeFailHttp;
  return '';
}

function classifyProbeFailure(r) {
  const fbText = Array.isArray(r && r.fbErrs) ? r.fbErrs.join(' ') : '';
  return matchFailText(fbText) || matchFailText((r && (r.ippureErr || r.err)) || '') || TEXT.probeFailGeneric;
}

function prevKnownIps(prevEntry) {
  if (!prevEntry) return [];
  const out = [];
  if (Array.isArray(prevEntry.pool)) {
    for (let i = 0; i < prevEntry.pool.length; i++) {
      const ip = String(prevEntry.pool[i] || '').trim();
      if (ip && !out.includes(ip)) out.push(ip);
    }
  }
  const cur = prevEntry.ip ? String(prevEntry.ip).trim() : '';
  if (cur && !out.includes(cur)) out.push(cur);
  return out;
}

function isGroupChanged(r, prevEntry) {
  if (!prevEntry) return false;
  if (r.ip) return !prevKnownIps(prevEntry).includes(r.ip);
  if (prevEntry.ip) return true;
  return (prevEntry.errNode || '') !== (r.errNode || '');
}

function isBounce(r, prevEntry) {
  if (!r || !r.ip || !prevEntry || !prevEntry.ip || prevEntry.ip === r.ip) return false;
  return Array.isArray(prevEntry.recent) && prevEntry.recent.some((x) => x && x.ip === r.ip);
}

function appendRecent(prevEntry, ip, now) {
  const list = [];
  const add = (addr, ts) => {
    if (!addr || now - ts > __KV_RECENT_TTL) return;
    const idx = list.findIndex((x) => x.ip === addr);
    if (idx >= 0) list.splice(idx, 1);
    list.push({ ip: addr, ts });
  };
  if (prevEntry && Array.isArray(prevEntry.recent)) {
    for (let i = 0; i < prevEntry.recent.length; i++) {
      add(prevEntry.recent[i].ip, prevEntry.recent[i].ts);
    }
  }
  if (prevEntry && prevEntry.ip && !list.some((x) => x.ip === prevEntry.ip)) {
    add(prevEntry.ip, typeof prevEntry.ts === 'number' ? prevEntry.ts : now);
  }
  if (ip) add(ip, now);
  return list.slice(-__KV_RECENT_MAX);
}

async function probeGroup(ctx, g) {
  let ippureErr = '';
  try {
    const r = await ctx.http.get('https://my.ippure.com/v1/info', { policy: g, timeout: 3000 });
    if (r && r.status === 200) {
      const d = await r.json();
      if (d && d.ip) {
        return { group: g, ip: String(d.ip), ippure: d, fbVia: '', ippureErr: '', fbErrs: [], err: '', errNode: '' };
      }
      ippureErr = '返回无 IP';
    } else {
      ippureErr = 'HTTP ' + (r ? r.status : 'null');
    }
  } catch (e) {
    ippureErr = __trunc((e && e.message) || e, 100);
  }

  const fbTimeout = /timed?\s*out|timeout|deadline/i.test(ippureErr) ? 2000 : 3000;
  const fb = await firstIpOk([
    {
      via: 'cf',
      label: 'CF',
      async run() {
        const r = await ctx.http.get('https://cloudflare.com/cdn-cgi/trace', { policy: g, timeout: fbTimeout });
        if (!r || r.status !== 200) return { err: 'HTTP ' + (r ? r.status : 'null') };
        const txt = await r.text();
        const m = txt.match(/^ip=(.+)$/m);
        return m && m[1].trim() ? { ip: m[1].trim() } : { err: '返回无 ip=' };
      },
    },
    {
      via: 'ipify',
      label: 'ipify',
      async run() {
        const r = await ctx.http.get('https://api64.ipify.org?format=json', { policy: g, timeout: fbTimeout });
        if (!r || r.status !== 200) return { err: 'HTTP ' + (r ? r.status : 'null') };
        const d = await r.json();
        return d && d.ip ? { ip: String(d.ip).trim() } : { err: '返回无 ip' };
      },
    },
  ]);

  if (fb.ip) {
    return { group: g, ip: fb.ip, ippure: null, fbVia: fb.via, ippureErr, fbErrs: [], err: '', errNode: '' };
  }

  return {
    group: g,
    ip: '',
    ippure: null,
    fbVia: '',
    ippureErr,
    fbErrs: fb.errs,
    err: 'IPPure：' + ippureErr + '；' + fb.errs.join('；'),
    errNode: extractErrNode([ippureErr, ...fb.errs].join(' ')),
  };
}

// ==================== 4. MATCH ====================

function pickTargetGroup(urlIp, results, prevState, filteredChanged) {
  const prevM = (prevState && prevState.m) || {};
  const changed = Array.isArray(filteredChanged)
    ? filteredChanged
    : results.filter((r) => isGroupChanged(r, prevM[r.group]));

  if (urlIp) {
    const matches = results.filter((r) => r.ip && r.ip === urlIp);
    if (matches.length >= 1) return { targets: matches, reason: 'exact' };
  }

  if (changed.length >= 1) {
    const changedIps = [...new Set(changed.map((r) => r.ip).filter(Boolean))];
    if (changedIps.length === 1 && changed.every((r) => r.ip === changedIps[0])) {
      return { targets: results.filter((r) => r.ip === changedIps[0]), reason: 'diff' };
    }
    if (changed.every((r) => !r.ip)) {
      return { targets: changed, reason: 'diff' };
    }
    return { targets: changed, reason: 'conflict' };
  }

  if (changed.length === 0 && prevState && prevState.last && Array.isArray(prevState.last.groups) && prevState.last.groups.length) {
    const last = prevState.last;
    const hit = (urlIp && last.urlIp === urlIp) || !urlIp;
    if (hit) {
      const matched = results.filter((r) => last.groups.includes(r.group));
      if (matched.length >= 1) {
        const distinctIps = [...new Set(matched.map((r) => r.ip).filter(Boolean))];
        if (distinctIps.length <= 1) {
          return { targets: matched, reason: 'repeat' };
        }
        return { targets: [matched[0]], reason: 'repeat' };
      }
    }
  }

  if (changed.length === 0 && urlIp) {
    const exactFail = results.filter((r) => {
      if (r.ip) return false;
      const pe = prevM[r.group];
      if (!pe) return false;
      if (prevKnownIps(pe).includes(urlIp)) return true;
      return Array.isArray(pe.recent) && pe.recent.some((x) => x && x.ip === urlIp);
    });
    if (exactFail.length >= 1) {
      return { targets: exactFail, reason: 'exact_fail' };
    }
  }

  return { targets: [], reason: 'unmatched' };
}

// ==================== 5. TEMPLATES & ENTRY ====================

function buildIpFields(target, info, local) {
  const fields = { 'IP地址': target };
  const code = (info && info.countryCode) || (local && local.country) || '';
  if (info && info.status === 'success') {
    const parts = [flagOf(code) + (info.country || countryName(code))];
    if (info.regionName && info.regionName !== info.country) parts.push(info.regionName);
    if (info.city && info.city !== info.regionName) parts.push(info.city);
    fields['出口'] = parts.join(' · ');
    fields['互联网服务提供商'] = info.org || info.isp || '未知';
    if (info.as) fields['网络编号'] = info.as;
    if ('hosting' in info || 'proxy' in info || 'mobile' in info) {
      const types = [];
      if (info.hosting) types.push(TEXT.typeHosting);
      if (info.proxy) types.push(TEXT.typeProxy);
      if (info.mobile) types.push(TEXT.typeMobile);
      fields['IP类型'] = types.length ? types.join('、') : TEXT.typeNormal;
    }
  } else if (local && local.country) {
    fields['出口'] = flagOf(local.country) + countryName(local.country);
    if (local.organization) fields['互联网服务提供商'] = local.organization;
    if (local.asn) fields['网络编号'] = 'AS' + local.asn;
  }
  if (info && info.countryCode && local && local.country) {
    fields['地理判定'] = '在线库：' + countryName(info.countryCode, info.country)
      + ' / 本地库：' + countryName(local.country);
  }
  if (info && info.reverse) fields['服务器域名'] = info.reverse;
  return fields;
}

function buildGroupFields(r, info, local) {
  if (!r.ip) {
    return { '节点状态': classifyProbeFailure(r) };
  }
  const fields = buildIpFields(r.ip, info, local);
  if (r.ippure && typeof r.ippure.fraudScore === 'number') {
    const score = r.ippure.fraudScore;
    fields['纯净度'] = score + '（' + tierOf(score) + '）';
    fields['网络属性'] = (r.ippure.isResidential ? '住宅' : '机房')
      + ' · ' + (r.ippure.isBroadcast ? '广播' : '原生');
  } else if (r.ip.includes(':') || r.ippure) {
    fields['纯净度'] = TEXT.purityIpv6;
  } else if (r.ippureErr) {
    fields['纯净度'] = TEXT.purityFailed;
  }
  return fields;
}

function formatEntry(urlIp, rawJson, local) {
  const parts = [];
  if (rawJson && typeof rawJson === 'object' && rawJson.status === 'success' && (!rawJson.query || String(rawJson.query) === urlIp)) {
    const cName = rawJson.countryCode ? countryName(rawJson.countryCode, rawJson.country) : rawJson.country;
    if (cName) parts.push(cName);
    if (rawJson.regionName && rawJson.regionName !== rawJson.country) parts.push(rawJson.regionName);
    if (rawJson.city && rawJson.city !== rawJson.regionName) parts.push(rawJson.city);
    const org = rawJson.org || rawJson.isp;
    if (org) parts.push(org);
  } else if (local && local.country) {
    parts.push(countryName(local.country));
    if (local.organization) parts.push(local.organization);
  }
  return parts.length ? urlIp + '\n' + parts.join(' · ') : urlIp;
}

function tplSingleGroup({ targets, primary, info, local, urlIp, rawJson, urlLocal }) {
  const body = { '策略组': targets.map((r) => r.group).join(' / ') };
  Object.assign(body, buildGroupFields(primary, info, local));
  if (urlIp && urlIp !== primary.ip) {
    body['节点入口'] = formatEntry(urlIp, rawJson, urlLocal);
  }
  return body;
}

function tplConflict({ targets, urlIp, rawJson, urlLocal }) {
  const body = { '冲突策略组': targets.map((r) => r.group).join('、') };
  if (urlIp) {
    body['所点入口'] = formatEntry(urlIp, rawJson, urlLocal);
  }
  body['提示'] = TEXT.conflictTip;
  return body;
}

function tplUnmatched({ entryIp, entryInfo, entryLocal }) {
  const body = {};
  if (entryIp) {
    const raw = buildIpFields(entryIp, entryInfo, entryLocal);
    for (const [k, v] of Object.entries(raw)) {
      if (k === 'IP地址') body['入口IP'] = v;
      else if (k === '出口') body['入口归属'] = v;
      else body[k] = v;
    }
    body['提示'] = TEXT.unmatchedTip;
  } else {
    body['提示'] = TEXT.missingUrlIpTip;
  }
  return body;
}

function tplNoGroups({ urlIp, rawJson, urlLocal }) {
  const body = {};
  if (urlIp) {
    body['节点入口'] = formatEntry(urlIp, rawJson, urlLocal);
    body['提示'] = TEXT.noGroupsTip;
  } else {
    body['提示'] = TEXT.missingUrlIpTip;
  }
  return body;
}

function tplError({ err, reqUrl }) {
  return {
    '脚本异常': String((err && err.message) || err),
    '请求URL': reqUrl,
  };
}

export default async function (ctx) {
  const t0 = Date.now();
  try {
    return await main(ctx, t0);
  } catch (e) {
    let reqUrlFallback = '(无)';
    try { reqUrlFallback = String((ctx && ctx.request && ctx.request.url) || '(无)'); } catch (_) {}
    const body = tplError({ err: e, reqUrl: reqUrlFallback });
    if (isDebugOn(ctx)) body['调试'] = (Date.now() - t0) + 'ms · error';
    return { headers: __NO_CACHE_HEADERS, body };
  }
}

async function main(ctx, t0) {
  const debugOn = isDebugOn(ctx);
  const reqUrl = String((ctx && ctx.request && ctx.request.url) || '');

  let rawJson = null;
  if (ctx && ctx.response) {
    try { rawJson = JSON.parse(await ctx.response.text()); } catch (_) {}
  }

  let rawUrlIp = '';
  try {
    const m = reqUrl.match(/ip-api\.com\/json\/([^/?#]+)/);
    if (m) rawUrlIp = decodeURIComponent(m[1]);
  } catch (_) {}
  const urlIp = rawUrlIp && !rawUrlIp.includes('${') ? rawUrlIp : '';
  const urlLocal = urlIp ? safeLookupIP(ctx, urlIp) : null;

  const DEFAULT_GROUPS = 'Oracle Cloud ARM,Oracle Cloud AMD,Google Cloud SUI,Google Cloud,iServer,AllServer,Proxy';
  const groups = String((ctx && ctx.env && ctx.env.GROUPS) || DEFAULT_GROUPS)
    .split(/[,，、;；\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 16);

  let body;
  let debugLine = '';

  if (groups.length) {
    const now = Date.now();
    const prevState = kvLoad(ctx, now);
    const results = await Promise.all(groups.map((g) => probeGroup(ctx, g)));

    const rawChanged = results.filter((r) => isGroupChanged(r, prevState.m[r.group]));
    const flapGroups = [];
    const learnedPools = {};
    const markFlap = (r) => {
      if (r.group in learnedPools) return;
      flapGroups.push(r.group);
      learnedPools[r.group] = [...new Set(prevKnownIps(prevState.m[r.group]).concat(r.ip).filter(Boolean))].slice(-__KV_POOL_MAX);
    };

    const hasExact = Boolean(urlIp && results.some((r) => r.ip && r.ip === urlIp));
    let changed;
    if (hasExact) {
      for (let i = 0; i < rawChanged.length; i++) {
        const r = rawChanged[i];
        if (r.ip !== urlIp && isBounce(r, prevState.m[r.group])) {
          markFlap(r);
        }
      }
      changed = rawChanged.filter((r) => !(r.group in learnedPools));
    } else {
      changed = rawChanged;
      if (rawChanged.length >= 2) {
        const bouncing = rawChanged.filter((r) => isBounce(r, prevState.m[r.group]));
        const fresh = rawChanged.filter((r) => !isBounce(r, prevState.m[r.group]));
        if (fresh.length >= 1 && bouncing.length >= 1) {
          for (let i = 0; i < bouncing.length; i++) markFlap(bouncing[i]);
          changed = fresh;
        }
      }
      if (changed.length === 1) {
        const only = changed[0];
        const onlyPrev = prevState.m[only.group];
        if (
          urlIp
          && prevState.last
          && prevState.last.urlIp === urlIp
          && Array.isArray(prevState.last.groups)
          && prevState.last.groups.includes(only.group)
          && onlyPrev
          && onlyPrev.bounces >= 1
          && isBounce(only, onlyPrev)
        ) {
          markFlap(only);
          changed = [];
        }
      }
    }

    const picked = pickTargetGroup(urlIp, results, prevState, changed);

    const changedSet = new Set(changed.map((r) => r.group));
    const nextM = Object.assign({}, prevState.m);
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const prevEntry = prevState.m[r.group];
      const prevKnown = prevKnownIps(prevEntry);
      let nextPool;
      if (r.group in learnedPools) {
        nextPool = learnedPools[r.group];
      } else if (!changedSet.has(r.group) && r.ip && prevKnown.includes(r.ip)) {
        nextPool = prevKnown.slice(-__KV_POOL_MAX);
      } else if (r.ip) {
        nextPool = [r.ip];
      } else {
        nextPool = [];
      }
      let nextBounces = 0;
      if (r.group in learnedPools) {
        nextBounces = 0;
      } else if (isBounce(r, prevEntry)) {
        nextBounces = Math.min((prevEntry.bounces || 0) + 1, 10);
      } else if (r.ip && prevEntry && prevEntry.ip === r.ip) {
        nextBounces = prevEntry.bounces || 0;
      }
      const nextRecent = appendRecent(prevEntry, r.ip, now);
      nextM[r.group] = {
        ip: r.ip,
        err: r.err,
        errNode: r.errNode,
        pool: nextPool,
        bounces: nextBounces,
        recent: nextRecent,
        ts: now,
      };
    }
    const nextLast = picked.targets.length && picked.reason !== 'conflict'
      ? { groups: picked.targets.map((r) => r.group), group: picked.targets[0].group, urlIp, ts: now }
      : null;
    kvSave(ctx, { v: 1, m: nextM, last: nextLast }, now);

    if (picked.reason === 'exact' || picked.reason === 'exact_fail' || picked.reason === 'diff' || picked.reason === 'repeat') {
      const primary = picked.targets.find((r) => r.ippure && typeof r.ippure.fraudScore === 'number')
        || picked.targets.find((r) => r.ip)
        || picked.targets[0];
      const info = primary.ip ? await fetchInfo(ctx, primary.ip) : null;
      const local = primary.ip ? safeLookupIP(ctx, primary.ip) : null;
      body = tplSingleGroup({ targets: picked.targets, primary, info, local, urlIp, rawJson, urlLocal });
      if (debugOn) {
        debugLine = (Date.now() - t0) + 'ms · ' + picked.reason + ':' + body['策略组']
          + (!primary.ip && primary.err ? ' · err=' + __trunc(primary.err, 80) : '')
          + (primary.ip && primary.fbVia ? ' · fb=' + primary.fbVia : '')
          + (primary.ip && primary.ippureErr ? ' · ippure=' + __trunc(primary.ippureErr, 40) : '')
          + (urlIp ? ' · urlIp=' + urlIp : '');
      }
    } else if (picked.reason === 'conflict') {
      body = tplConflict({ targets: picked.targets, urlIp, rawJson, urlLocal });
      if (debugOn) {
        debugLine = (Date.now() - t0) + 'ms · conflict · '
          + picked.targets.map((r) => r.group).join(',');
      }
    } else {
      const entryInfo = (urlIp && rawJson && typeof rawJson === 'object' && rawJson.status === 'success' && (!rawJson.query || String(rawJson.query) === urlIp))
        ? rawJson
        : null;
      body = tplUnmatched({ entryIp: urlIp, entryInfo, entryLocal: urlLocal });
      if (debugOn) {
        debugLine = (Date.now() - t0) + 'ms · unmatched' + (urlIp ? ' · urlIp=' + urlIp : '');
      }
    }
    if (debugOn && flapGroups.length) {
      debugLine += ' · flap=' + flapGroups.join(',');
    }
  } else {
    body = tplNoGroups({ urlIp, rawJson, urlLocal });
    if (debugOn) {
      debugLine = (Date.now() - t0) + 'ms · no_groups' + (urlIp ? ' · urlIp=' + urlIp : '');
    }
  }

  if (debugOn && debugLine) body['调试'] = debugLine;
  return { headers: __NO_CACHE_HEADERS, body };
}

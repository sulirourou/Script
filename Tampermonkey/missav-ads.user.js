/*
 * 由来：本脚本由墨鱼（ddgksf2013）的 missav 去广告脚本 missav.ads.js（V1.0.6，2025.12.20，
 * https://t.me/ddgksf2021）转换而来。原脚本是 Quantumult X / Egern 等代理工具用的
 * http-response 重写脚本，往 missav 页面注入隐藏广告的样式并拦截 window.open 弹窗；
 * 本油猴版按原样保留其广告选择器与弹窗拦截逻辑，改为浏览器端 document-start 注入，
 * 覆盖 missav.ws / missav.live / missav.com / missav.ai 四个域名。
 * 转换日期：2026.12.28
 */

// ==UserScript==
// @name         missav 去广告
// @namespace    https://t.me/ddgksf2021
// @version      1.0.6
// @description  missav 网页净化（由墨鱼 ddgksf2013 的 missav.ads.js V1.0.6 转换）
// @author       ddgksf2013
// @match        *://missav.ws/*
// @match        *://missav.live/*
// @match        *://missav.com/*
// @match        *://missav.ai/*
// @run-at       document-start
// @grant        unsafeWindow
// ==/UserScript==

(function () {
    'use strict';

    // 拦截弹窗（原脚本注入逻辑）
    const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    pageWindow.open = function () {
        console.log('Blocked window.open:', arguments);
        return null;
    };

    // 隐藏广告元素（原脚本注入的样式，原样保留）
    const css = `
a[href^='https://theporndude.com'],
a[href*='mycomic'],
a[href*='myavlive'],
a[href*='bit.ly'],
a[target=_blank][href*='bit.ly'],
a[href*='/vip'],
img[src*='.gif'],
iframe[src*='ads'],
div[style*='z-index: 1001'],
ul.space-y-2.mb-4.ml-4.list-disc.text-nord14,
div.space-y-5.mb-5,
div.under_player,
div[style="width: 300px; height: 250px;"] {
    display: none !important;
    pointer-events: none !important;
}
body { overflow-x: hidden !important; }
`;

    function injectStyle() {
        const style = document.createElement('style');
        style.textContent = css;
        (document.head || document.documentElement).appendChild(style);
    }

    if (document.head || document.documentElement) {
        injectStyle();
    } else {
        document.addEventListener('DOMContentLoaded', injectStyle);
    }
})();

# Tampermonkey 油猴脚本

## missav-ads.user.js

由来：由墨鱼（ddgksf2013）的 missav 去广告脚本 `missav.ads.js`（V1.0.6，2025.12.20，https://t.me/ddgksf2021）转换而来。原脚本是 Quantumult X / Egern 等代理工具用的 http-response 重写脚本，往 missav 页面注入隐藏广告的样式并拦截 `window.open` 弹窗；本油猴版按原样保留其广告选择器与弹窗拦截逻辑，改为浏览器端 `document-start` 注入，覆盖 missav.ws / missav.live / missav.com / missav.ai 四个域名。

转换日期：2026.12.28

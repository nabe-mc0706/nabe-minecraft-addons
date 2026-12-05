// 公開中の配布ページが実際に開かれたときだけ、Cloudflareの集計を読み込みます。
(() => {
  const token = document.currentScript?.dataset.siteToken;
  if (!/^[0-9a-f]{32}$/.test(token)) return;

  function start() {
    if (navigator.globalPrivacyControl || navigator.doNotTrack === "1" || window.doNotTrack === "1") return;
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href");
    const path = location.pathname.replace(/\/index\.html$/, "/");
    if (location.protocol !== "https:" || canonical !== location.origin + path) return;
    if (document.querySelector("script[data-cf-beacon]")) return;

    const beacon = document.createElement("script");
    beacon.type = "module";
    beacon.async = true;
    beacon.crossOrigin = "anonymous";
    beacon.referrerPolicy = "strict-origin";
    beacon.src = "https://static.cloudflareinsights.com/beacon.min.js";
    // ソース閲覧画面では、ファイルや行を選ぶだけでもURLが変わります。
    // その操作は同じページ内なので、追加の閲覧には数えません。
    beacon.dataset.cfBeacon = JSON.stringify({ token, spa: false });
    document.head.append(beacon);
  }

  if (document.prerendering) {
    document.addEventListener("prerenderingchange", start, { once: true });
  } else {
    start();
  }
})();

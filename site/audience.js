// 文章の長さが変わるので、ページ全体をどのくらい読み進めたかを引き継ぎます。
const editionPositionKey = "nabe-addons:edition-position";
const readingPanes = document.querySelectorAll("[data-reading-scroll]");

function scrollRange(element) {
  return Math.max(0, element.scrollHeight - element.clientHeight);
}

function progressOf(element) {
  return Math.max(0, Math.min(1, element.scrollTop / Math.max(1, scrollRange(element))));
}

function restoreEditionPosition() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(editionPositionKey));
    sessionStorage.removeItem(editionPositionKey);
  } catch {
    return;
  }
  const navigation = performance.getEntriesByType("navigation")[0];
  if (!saved || saved.url !== location.href || !Number.isFinite(saved.progress) ||
      (navigation && navigation.type !== "navigate")) return;

  const pending = new AbortController();
  const cancel = () => pending.abort();
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "pagehide", "popstate", "hashchange", "resize"]) {
    window.addEventListener(event, cancel, { passive: true, signal: pending.signal });
  }
  function restore() {
    if (pending.signal.aborted) return;
    window.scrollTo({ top: saved.progress * scrollRange(document.scrollingElement), behavior: "instant" });
    for (const pane of readingPanes) {
      const position = saved.panes?.[pane.id];
      if (position && pane.clientHeight) {
        pane.scrollTop = position.progress * scrollRange(pane);
        pane.scrollLeft = position.left;
      }
    }
  }
  // コードや画像が後から届いて高さが変わる間も、同じ位置に合わせます。
  // 読む方が操作を始めたら補正を終え、その後のスクロールはブラウザーに任せます。
  const observer = new ResizeObserver(restore);
  observer.observe(document.body);
  for (const pane of readingPanes) {
    observer.observe(pane);
    if (pane.firstElementChild) observer.observe(pane.firstElementChild);
  }
  pending.signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  restore();
  // ブラウザーが以前の見出し（#packs など）に移動した後も、押した場所に合わせます。
  window.addEventListener("pageshow", () => {
    restore();
    requestAnimationFrame(() => {
      restore();
      if (saved.keyboard && !pending.signal.aborted) {
        document.querySelector(".reading-switch [aria-current]")?.focus({ preventScroll: true });
      }
    });
  }, { once: true, signal: pending.signal });
}

restoreEditionPosition();

for (const link of document.querySelectorAll(".reading-switch a[data-edition]")) {
  const target = new URL(link.href);
  function updateDestination() {
    target.search = location.search;
    target.hash = location.hash;
    link.href = target.href;
  }
  updateDestination();
  for (const event of ["focus", "pointerdown", "contextmenu"]) {
    link.addEventListener(event, updateDestination);
  }
  window.addEventListener("popstate", updateDestination);
  window.addEventListener("hashchange", updateDestination);
  link.addEventListener("click", event => {
    updateDestination();
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    if (link.hasAttribute("aria-current")) {
      event.preventDefault();
      return;
    }
    const panes = {};
    for (const pane of readingPanes) {
      if (pane.clientHeight) panes[pane.id] = { progress: progressOf(pane), left: pane.scrollLeft };
    }
    try {
      sessionStorage.setItem(editionPositionKey, JSON.stringify({
        url: target.href, progress: progressOf(document.scrollingElement), panes, keyboard: event.detail === 0
      }));
    } catch {
      // 保存が制限されていても、リンクからもう一方のページを開けます。
    }
  });
}

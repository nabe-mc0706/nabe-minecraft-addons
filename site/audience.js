// 文章の長さが変わるので、ページ全体をどのくらい読み進めたかを引き継ぎます。
const editionPositionKey = "nabe-addons:edition-position";

function scrollRange() {
  const page = document.scrollingElement;
  return Math.max(0, page.scrollHeight - page.clientHeight);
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
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "pagehide"]) {
    window.addEventListener(event, cancel, { passive: true, signal: pending.signal });
  }
  function restore() {
    if (!pending.signal.aborted) window.scrollTo({ top: saved.progress * scrollRange(), behavior: "instant" });
  }
  restore();
  // ブラウザーが以前の見出し（#packs など）に移動した後も、押した場所に合わせます。
  window.addEventListener("pageshow", () => {
    restore();
    requestAnimationFrame(() => {
      restore();
      if (saved.keyboard && !pending.signal.aborted) {
        document.querySelector(".reading-switch [aria-current]")?.focus({ preventScroll: true });
      }
      cancel();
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
    const progress = Math.max(0, Math.min(1, window.scrollY / Math.max(1, scrollRange())));
    try {
      sessionStorage.setItem(editionPositionKey, JSON.stringify({
        url: target.href, progress, keyboard: event.detail === 0
      }));
    } catch {
      // 保存が制限されていても、リンクからもう一方のページを開けます。
    }
  });
}

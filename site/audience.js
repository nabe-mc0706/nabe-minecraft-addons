// The two editions have the same page and source anchors.
for (const link of document.querySelectorAll("a[data-edition]")) {
  const target = new URL(link.href);
  function keepPlace() {
    target.search = location.search;
    target.hash = location.hash;
    link.href = target.href;
  }
  keepPlace();
  for (const event of ["focus", "pointerdown", "click", "contextmenu"]) {
    link.addEventListener(event, keepPlace);
  }
  window.addEventListener("popstate", keepPlace);
  window.addEventListener("hashchange", keepPlace);
}

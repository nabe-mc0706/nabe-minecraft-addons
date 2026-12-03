(() => {
  "use strict";
  const el = id => document.getElementById("sv-" + id);
  const kids = document.querySelector(".sv-shell").dataset.kids === "true";
  const say = (staff, child) => kids ? child : staff;
  const files = JSON.parse(el("files").textContent);
  const byPath = new Map(files.map(file => [file.path, file]));
  const primary = byPath.has("BP/scripts/main.js") ? "BP/scripts/main.js" : files[0].path;
  // Keep links to the previous release's script names usable after the reorganization.
  const renamedScripts = {
    "camera-appearance": "camera/appearance", "camera-previews": "camera/previews",
    "camera-program": "camera/program", "camera-recovery": "camera/recovery",
    "receiver-effects": "receiver/effects", "receiver-list": "receiver/list",
    "receiver-targets": "receiver/targets", "return-remote": "items/return-remote",
    "makecode-ui": "ui/makecode-ui", "saved-photos": "photo/saved-photos",
    "studio-bridge": "studio/bridge", "studio-transfer": "studio/transfer",
    "block_models": "block-models", "frame_item_variants": "frame-item-variants",
    "item_sprites": "item-sprites", "scan_existing_frames": "scan-existing-frames",
  };
  const pageLength = 100;
  const catalog = el("catalog"), tree = el("tree"), status = el("status");
  const narrow = window.matchMedia("(max-width: 740px)");
  catalog.open = !narrow.matches;
  narrow.addEventListener("change", event => { catalog.open = !event.matches; });

  let active = null, source = "", lines = [], readable = false;
  let first = 0, marked = 0, request = 0, pending = null, loaded = false;
  let latestURL = "", lastQuery = "", matchLine = -1, matchOffset = -1;
  const folders = Array.from(tree.querySelectorAll("details"));

  function linkTo(file, line = 0, pretty = false) {
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("file", file);
    if (file.endsWith(".json")) url.searchParams.set("view", pretty ? "formatted" : "original");
    url.hash = line ? "L" + line : "";
    return url;
  }
  function go(file, line, pretty) {
    const url = linkTo(file, line, pretty);
    if (url.href !== location.href) history.pushState(null, "", url);
    refresh();
  }
  document.querySelectorAll("a[data-file]").forEach(link => {
    link.addEventListener("click", e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      el("filter").value = "";
      filterTree();
      if (narrow.matches) catalog.open = false;
      go(link.dataset.file, 0, link.dataset.file.endsWith(".json"));
    });
  });

  function filterTree() {
    const query = el("filter").value.trim().toLowerCase();
    tree.querySelectorAll(".sv-file").forEach(link => {
      const searchable = link.dataset.file + " " + (byPath.get(link.dataset.file).title || "");
      link.parentElement.hidden = !searchable.toLowerCase().includes(query);
    });
    folders.slice().reverse().forEach(folder => {
      const matches = !!folder.querySelector("li:not([hidden]) > .sv-file");
      folder.parentElement.hidden = !matches;
      if (query && matches) folder.open = true;
    });
    el("empty").hidden = !!tree.querySelector("li:not([hidden]) > .sv-file");
  }
  el("filter").addEventListener("input", filterTree);

  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }
  function resumeSelection(file) {
    tree.querySelectorAll("[aria-current]").forEach(link => link.removeAttribute("aria-current"));
    const selected = Array.from(tree.querySelectorAll(".sv-file")).find(link => link.dataset.file === file.path);
    selected.setAttribute("aria-current", "page");
    for (let node = selected.parentElement; node && node !== tree; node = node.parentElement) {
      if (node.tagName === "DETAILS") node.open = true;
    }
  }
  function showMeta(file) {
    const end = file.path.lastIndexOf("/");
    el("name").textContent = file.title || file.path.slice(end + 1);
    el("path").textContent = kids ? file.path : file.path.slice(0, end);
    el("note").textContent = file.note;
    el("note").hidden = !file.note;
    el("type").textContent = file.label;
    el("weight").textContent = file.size.toLocaleString("ja-JP") + " バイト";
    el("download").href = file.raw;
    el("download").download = file.path.slice(end + 1);
    el("download").hidden = false;
    el("raw").href = file.raw;
    if (file.reading) {
      el("reading").href = file.reading;
      el("reading").download = file.reading.split("/").pop();
    }
    const select = el("function");
    select.replaceChildren(new Option(say("関数を選んでください", "どんな しごとを みますか？"), ""));
    for (const [line, note] of Object.entries(file.comments || {})) {
      if (!note.name) continue;
      const label = kids ? line + "ぎょう　" + note.text.split("。")[0] : note.name + "（" + line + "行）";
      select.add(new Option(label, line));
    }
    el("functions").hidden = select.options.length < 2;
    resumeSelection(file);
  }
  el("function").addEventListener("change", event => {
    const line = Number(event.target.value);
    if (line) go(active.path, line, false);
  });
  function makeLines() {
    let view = source;
    if (readable) view = JSON.stringify(JSON.parse(source), null, 2);
    lines = view.split(/\r\n|\r|\n/);
    if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
    for (const [number, text] of Object.entries(active.translated || {})) lines[number - 1] = text;
    el("line").max = lines.length;
    el("format").hidden = !active.path.toLowerCase().endsWith(".json");
    el("format").textContent = readable ? say("原文の行に戻す", "もとの ならびに もどす") : say("JSONを整形して読む", "よみやすく ならべる");
    el("format").setAttribute("aria-pressed", String(readable));
    lastQuery = "";
    matchLine = -1;
    matchOffset = -1;
    el("match").hidden = true;
  }
  function tokenise(code, text) {
    if (text.length > 800 || !/\.(js|json)$/.test(active.path)) {
      code.textContent = text;
      return;
    }
    const tokens = /\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:const|let|function|return|import|from|if|else|for|while|try|catch|export|new|true|false|null|await|async)\b/g;
    let offset = 0;
    for (const match of text.matchAll(tokens)) {
      code.append(text.slice(offset, match.index));
      const span = document.createElement("span"), token = match[0];
      span.className = token.startsWith("//") ? "sv-comment" : /^["']/.test(token) ? "sv-string" : "sv-keyword";
      span.textContent = token;
      code.append(span);
      offset = match.index + token.length;
    }
    code.append(text.slice(offset));
  }
  function draw(line) {
    marked = Math.min(Math.max(0, line || 0), lines.length);
    first = Math.floor(Math.max(0, marked - 1) / pageLength) * pageLength;
    const stop = Math.min(first + pageLength, lines.length), fragment = document.createDocumentFragment();
    for (let i = first; i < stop; i++) {
      const number = i + 1, row = document.createElement("div");
      const note = active.comments?.[number];
      if (note) {
        const explanation = document.createElement("p");
        explanation.className = "sv-annotation";
        explanation.textContent = note.text;
        fragment.append(explanation);
      }
      const anchor = document.createElement("a"), code = document.createElement("code");
      row.className = "sv-row" + (number === marked ? " sv-marked" : "");
      row.dataset.line = number;
      anchor.href = linkTo(active.path, number, readable);
      anchor.setAttribute("aria-label", number + say("行目へのリンク", "ぎょうめを ひらく"));
      anchor.textContent = number;
      tokenise(code, lines[i]);
      row.append(anchor, code);
      fragment.append(row);
    }
    el("code").replaceChildren(fragment);
    el("range").textContent = (readable ? say("整形表示 ", "ならべかえた コード　") : "") + (first + 1).toLocaleString() + "–" +
      stop.toLocaleString() + " / " + lines.length.toLocaleString() + say(" 行", " ぎょう");
    el("prev").disabled = first === 0;
    el("next").disabled = stop === lines.length;
    el("scroll").scrollLeft = 0;
    const hit = el("code").querySelector(".sv-marked");
    const note = hit?.previousElementSibling;
    const focus = note?.classList.contains("sv-annotation") ? note : hit;
    el("scroll").scrollTop = focus ? Math.max(0, focus.offsetTop - el("code").offsetTop - 8) : 0;
    el("function").value = active.comments?.[marked]?.name ? String(marked) : "";
  }
  el("code").addEventListener("click", e => {
    const anchor = e.target.closest("a");
    if (!anchor || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(active.path, Number(anchor.parentElement.dataset.line), readable);
  });
  el("prev").addEventListener("click", () => go(active.path, Math.max(1, first - pageLength + 1), readable));
  el("next").addEventListener("click", () => go(active.path, first + pageLength + 1, readable));
  el("jump").addEventListener("submit", e => {
    e.preventDefault();
    go(active.path, el("line").valueAsNumber, readable);
  });
  el("format").addEventListener("click", () => go(active.path, 0, !readable));
  el("find").addEventListener("submit", e => {
    e.preventDefault();
    const term = el("query").value;
    if (!term) return;
    const continuing = lastQuery === term && matchLine >= 0;
    const start = continuing ? matchLine : Math.max(0, marked - 1);
    for (let n = 0; n <= lines.length; n++) {
      const index = (start + n) % lines.length;
      const note = active.comments?.[index + 1]?.text;
      const prefix = note ? note + "\n" : "";
      const found = (prefix + lines[index]).indexOf(term, n === 0 && continuing ? matchOffset + 1 : 0);
      if (found < 0) continue;
      lastQuery = term; matchLine = index; matchOffset = found;
      const inNote = found < prefix.length;
      const at = inNote ? found : found - prefix.length;
      go(active.path, index + 1, readable);
      el("match").textContent = (index + 1).toLocaleString() + say("行目に見つかりました。", "ぎょうめに ありました。");
      el("match").hidden = false;
      // Reveal the match even in generated JSON that occupies a single long line.
      const row = el("code").querySelector('[data-line="' + (index + 1) + '"]');
      const code = inNote ? row?.previousElementSibling : row?.querySelector("code");
      if (code) {
        const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
        let node, count = 0, startNode, startOffset;
        while ((node = walker.nextNode())) {
          const next = count + node.length;
          if (!startNode && at < next) { startNode = node; startOffset = at - count; }
          if (startNode && next >= at + term.length) {
            const range = document.createRange();
            range.setStart(startNode, startOffset);
            range.setEnd(node, at + term.length - count);
            const rect = range.getBoundingClientRect(), pane = el("scroll").getBoundingClientRect();
            el("scroll").scrollLeft += Math.min(rect.left - pane.left - 70, Math.max(0, rect.right - pane.right + 25));
            if (window.CSS?.highlights && window.Highlight) CSS.highlights.set("sv-hit", new Highlight(range));
            break;
          }
          count = next;
        }
      }
      return;
    }
    el("match").textContent = say("一致する文字はありません。", "その ことばは みつかりません。");
    el("match").hidden = false;
  });

  async function refresh() {
    if (latestURL === location.href) return;
    latestURL = location.href;
    const url = new URL(location.href), path = url.searchParams.get("file") || primary;
    const oldName = /^BP\/scripts\/([a-z_-]+)\.js$/.exec(path)?.[1];
    const renamed = oldName && Object.hasOwn(renamedScripts, oldName) && "BP/scripts/" + renamedScripts[oldName] + ".js";
    const file = byPath.get(path) || byPath.get(renamed);
    if (file && path !== file.path) {
      url.searchParams.set("file", file.path);
      history.replaceState(null, "", url);
      latestURL = url.href;
    }
    const mode = url.searchParams.get("view");
    const pretty = file?.path.endsWith(".json") && (mode === "formatted" || (!mode && !url.hash));
    const fragment = /^#L([1-9]\d*)$/.exec(url.hash);
    const line = fragment ? Number(fragment[1]) : 0;
    if (file && file === active && loaded && file.kind === "text") {
      if (readable !== pretty) {
        readable = pretty;
        makeLines();
      }
      draw(line);
      return;
    }
    const sequence = ++request;
    if (pending) pending.abort();
    pending = new AbortController();
    active = file; source = ""; lines = []; loaded = false; readable = pretty;
    el("text").hidden = true; el("preview").hidden = true;
    el("preview").replaceChildren(); el("preview").classList.remove("sv-binary"); el("code").replaceChildren();
    el("query").value = ""; el("line").value = ""; el("match").hidden = true;
    if (!file) {
      el("name").textContent = say("ファイルが見つかりません", "ファイルが みつかりません");
      for (const id of ["path", "note", "type", "weight"]) el(id).textContent = "";
      el("download").hidden = true;
      tree.querySelectorAll("[aria-current]").forEach(link => link.removeAttribute("aria-current"));
      message(say("一覧からファイルを選んでください。", "「ファイルを えらぶ」から、みたい ものを おしてください。"));
      return;
    }
    showMeta(file);
    if (file.kind !== "text") {
      if (file.kind === "image") {
        const img = document.createElement("img");
        img.src = file.raw;
        img.alt = el("name").textContent + say(" の画像", " の え");
        el("preview").append(img);
        el("preview").hidden = false;
        message("");
      } else {
        message(say("保存されたバイト列を16進数で表示します。左端は、先頭から数えた位置です。", "たてものの かたちを、ゲームが よめる すうじに しています。ひだりの すうじで、はじめからの ばしょが わかります。"));
        try {
          const response = await fetch(file.raw, {signal:pending.signal});
          if (!response.ok) throw Error(response.status);
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (sequence !== request) return;
          const rows = [];
          for (let i = 0; i < bytes.length; i += 16) {
            const values = Array.from(bytes.subarray(i, i+16), b => b.toString(16).padStart(2, "0"));
            rows.push(i.toString(16).padStart(6, "0") + "    " + values.join(" "));
          }
          const pre = document.createElement("pre");
          pre.className = "sv-hex";
          pre.textContent = rows.join("\n");
          el("preview").append(pre); el("preview").classList.add("sv-binary");
          el("preview").hidden = false;
        } catch (error) {
          if (sequence === request && error.name !== "AbortError") message(say("「元のファイルを保存」から構造データを取得できます。", "「もとの ファイルを ほぞん」から、この たてものの データを うけとれます。"));
        }
      }
      return;
    }
    message(say("コードを読み込んでいます…", "コードを ひらいています…"));
    try {
      const response = await fetch(file.raw, {signal: pending.signal});
      if (!response.ok) throw Error(response.status);
      const text = await response.text();
      if (sequence !== request) return;
      source = text;
      makeLines();
      el("text").hidden = false;
      message("");
      draw(line);
      loaded = true;
    } catch (error) {
      if (sequence !== request || error.name === "AbortError") return;
      message(say("表示できませんでした。「元のファイルを保存」から原文を開けます。", "コードを ひらけませんでした。「もとの ファイルを ほぞん」も ためせます。"));
    }
  }
  window.addEventListener("popstate", refresh);
  window.addEventListener("hashchange", refresh);
  refresh();
})();

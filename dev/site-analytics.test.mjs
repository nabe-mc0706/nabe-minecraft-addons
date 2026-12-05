import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const loader = readFileSync(new URL("../site/analytics.js", import.meta.url), "utf8");
const production = "https://nabe-mc0706.github.io/nabe-minecraft-addons/kids/install/";
const siteToken = "a".repeat(32);

function tab({ url = production, canonical = production, token = siteToken, privacy = {}, prerender = false } = {}) {
  const scripts = [];
  const events = new EventTarget();
  const document = {
    currentScript: { dataset: { siteToken: token } },
    querySelector: (selector) => selector === 'link[rel="canonical"]'
      ? { getAttribute: () => canonical } : scripts.find(script => script.dataset.cfBeacon),
    head: { append: script => scripts.push(script) },
    createElement: () => ({ dataset: {} }),
    prerendering: prerender,
    addEventListener: events.addEventListener.bind(events),
  };
  const load = () => runInNewContext(loader, { document, navigator: privacy, window: {}, location: new URL(url) });
  load();
  return { scripts, load, events };
}

test("公開ページはindex.htmlや共有リンクから開いても一度だけ数える", () => {
  for (const suffix of ["", "index.html", "?file=guide#L2"]) {
    const { scripts, load } = tab({ url: production + suffix });
    load();
    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].src, "https://static.cloudflareinsights.com/beacon.min.js");
    assert.equal(scripts[0].type, "module");
    assert.deepEqual(JSON.parse(scripts[0].dataset.cfBeacon), { token: siteToken, spa: false });
  }
});

test("手元のプレビュー・別のサイト・非公開の設定では外部スクリプトを追加しない", () => {
  for (const url of [
    "http://localhost:8000/kids/install/", "file:///preview/kids/install/index.html",
    production.replace("https:", "http:"), production.replace("nabe-mc0706.", "preview."),
    production.replace("nabe-minecraft-addons/", "another-project/"),
  ]) assert.equal(tab({ url }).scripts.length, 0);
  for (const token of ["", "not-a-site-token", siteToken + "0"]) assert.equal(tab({ token }).scripts.length, 0);
  assert.equal(tab({ canonical: null }).scripts.length, 0);
  for (const privacy of [{ globalPrivacyControl: true }, { doNotTrack: "1" }]) {
    assert.equal(tab({ privacy }).scripts.length, 0);
  }
});

test("ブラウザーの先読みは、実際に画面が開かれた時点で初めて数える", () => {
  const { scripts, events } = tab({ prerender: true });
  assert.equal(scripts.length, 0);
  events.dispatchEvent(new Event("prerenderingchange"));
  events.dispatchEvent(new Event("prerenderingchange"));
  assert.equal(scripts.length, 1);
});

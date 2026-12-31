import test, { before } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { rewriteHtmlMedia, safeUrl } from "../../viewer/src/safeHtml.ts";
before(() => {
  globalThis.DOMParser = new JSDOM("").window.DOMParser;
});
const clean = (html, resolve = (url) => url) => rewriteHtmlMedia(html, {}, resolve);
test("the preview removes everything that can run code", () => {
  for (const html of [
    '<img src="x" onerror="alert(1)">',
    '<a href="javascript:alert(1)">x</a>',
    '<a href=" java\nscript:alert(1)">x</a>',
    '<a href="data:text/html,x">x</a>',
    '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
    '<math><mtext><style><img src=x onerror=alert(1)></style></mtext></math>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<form action="javascript:alert(1)"><button formaction="javascript:alert(1)">x</button></form>',
    '<custom-tag onclick="alert(1)"><b onclick="alert(1)">x</b></custom-tag>',
    '<p style="position:fixed">x</p><script>alert(1)</script>',
  ])
    assert.doesNotMatch(clean(html), /script|onerror|onclick|alert|style|iframe|form|svg|data:/i, html);
});
test("the address that replaces a media URL is checked too", () => {
  assert.doesNotMatch(clean('<a href="https://a.example/">x</a><img src="b">', () => "javascript:alert(1)"), /javascript/);
});
test("article content is kept", () => {
  assert.equal(
    clean('<h2 class="t">A</h2><custom-tag><p>B <b>c</b></p></custom-tag><a href="https://a.example/x">l</a><img src="m" srcset="n" alt="d">', (url) => (url === "m" ? "/arbitrary/IMAGE/N/m" : url)),
    '<h2 class="t">A</h2><p>B <b>c</b></p><a href="https://a.example/x" target="_blank" rel="noopener noreferrer">l</a><img src="/arbitrary/IMAGE/N/m" alt="d" loading="lazy">',
  );
  for (const url of ["/a:b", "#x", "?q=a:b", "qortal://APP/N", "mailto:a@b.example"]) assert.equal(safeUrl(url), url);
});

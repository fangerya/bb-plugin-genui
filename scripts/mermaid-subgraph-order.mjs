// Checks the subgraph order of Diagrams against the Mermaid BB actually ships.
// Mermaid 11 hands sibling subgraphs to its layout last to first, so two
// subgraphs written "Today, Proposed" come out "Proposed, Today"
// (https://github.com/mermaid-js/mermaid/issues/7741). sketchMermaid
// (ui/components/sketch.ts) writes sibling subgraphs in reverse to cancel that.
// This script answers both halves:
//
//   mermaidReverses        BB's Mermaid still draws siblings last to first,
//                          so the workaround is still needed.
//   diagramsInWrittenOrder Every probe drawn through sketchMermaid comes out
//                          in the order it was written.
//
// When mermaidReverses turns false, BB ships a Mermaid with the bug fixed and
// the workaround now reverses Diagrams instead: remove it.
//
//   node scripts/mermaid-subgraph-order.mjs [--dist <dir>] [--watch]
//
// --dist is BB's web app build (the folder holding index.html and assets/).
// It defaults to the build of the BB server running now. The script serves that
// folder on localhost and imports BB's own mermaid.core chunk in headless
// Chromium, so it tests exactly the Mermaid BB draws with. It prints one JSON
// object and exits 1 when the probe itself fails.
//
// --watch is for the genui project's bb automation "Gate: genui
// subgraph-order check". When --watch prints anything, the gate starts the
// report agent "Weekly check: can the genui subgraph-order workaround go?".
// The first run prints its verdict, so the first report shows the check is
// live. After that it prints nothing and exits 0 while the
// workaround is still needed and working, and prints each change once per BB
// version. It remembers what it reported in ~/.local/state/genui-subgraph-order/.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "..");
const STATE_DIR = path.join(os.homedir(), ".local/state/genui-subgraph-order");

/**
 * Each probe lists its sibling subgraphs in written order and the axis they
 * sit along. A probe that is `raw` goes to Mermaid as written; the others go
 * through sketchMermaid first, as a Diagram does.
 */
const PROBES = [
  {
    name: "raw TB, two siblings",
    raw: true,
    axis: "x",
    siblings: ["First", "Second"],
    source: "flowchart TB\n  subgraph First\n    a1 --> a2\n  end\n  subgraph Second\n    b1 --> b2\n  end",
  },
  {
    name: "Diagram TB, two siblings",
    axis: "x",
    siblings: ["Today", "Proposed"],
    source: 'flowchart TB\n  subgraph T["Today"]\n    t1 --> t2\n  end\n  subgraph P["Proposed"]\n    p1 --> p2\n  end',
  },
  {
    name: "Diagram LR, two siblings",
    axis: "y",
    siblings: ["Today", "Proposed"],
    source: 'flowchart LR\n  subgraph T["Today"]\n    t1 --> t2\n  end\n  subgraph P["Proposed"]\n    p1 --> p2\n  end',
  },
  {
    name: "Diagram TB, three siblings",
    axis: "x",
    siblings: ["One", "Two", "Three"],
    source: "flowchart TB\n  subgraph One\n    a1 --> a2\n  end\n  subgraph Two\n    b1 --> b2\n  end\n  subgraph Three\n    c1 --> c2\n  end",
  },
  {
    name: "Diagram TB, nested siblings",
    axis: "x",
    siblings: ["Left", "Right"],
    source:
      "flowchart TB\n  subgraph Outer\n    subgraph Left\n      l1 --> l2\n    end\n    subgraph Right\n      r1 --> r2\n    end\n  end",
  },
];

/** The web app build of the BB server that is running now, from the runtime record in BB's data folder. */
function bbAppDist() {
  const { dataDir } = JSON.parse(execFileSync("bb", ["status", "--json"], { encoding: "utf8" }));
  const { entryPath } = JSON.parse(readFileSync(path.join(dataDir, "bb-app-runtime.json"), "utf8"));
  // entryPath is …/app-versions/<version>/node_modules/bb-app/dist/bb-app.js
  return path.resolve(path.dirname(entryPath), "../app/dist");
}

function bbVersion(dist) {
  return /app-versions\/([^/]+)\//.exec(dist)?.[1] ?? "unknown";
}

const MIME = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json" };

// BB's mermaid.core chunk imports from BB's app entry, which mounts the app on
// #root as it loads; the app then fails to reach a server, which is harmless.
const PROBE_PAGE = (mermaidChunk) => `<!doctype html><html><body><div id="root" hidden></div><div id="out"></div>
<script type="module">
const mermaid = (await import("/assets/${mermaidChunk}")).default;
mermaid.initialize({ startOnLoad: false });
window.probe = async (id, source) => {
  const { svg } = await mermaid.render(id, source);
  const out = document.getElementById("out");
  out.innerHTML = svg;
  return [...out.querySelectorAll("g.cluster")].map((cluster) => {
    const box = cluster.getBoundingClientRect();
    return { label: cluster.textContent.trim(), x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
};
window.ready = true;
</script></body></html>`;

/** Serves BB's app build read-only, plus the probe page, on a free localhost port. */
async function serve(dist, mermaidChunk) {
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/probe.html") {
      response.writeHead(200, { "content-type": "text/html" }).end(PROBE_PAGE(mermaidChunk));
      return;
    }
    const file = path.join(dist, path.normalize(url.pathname));
    if (!file.startsWith(dist + path.sep)) return response.writeHead(403).end();
    try {
      const body = readFileSync(file);
      response.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

async function probe(dist) {
  const mermaidChunk = readdirSync(path.join(dist, "assets")).find((name) => /^mermaid\.core-.*\.js$/.test(name));
  if (!mermaidChunk) throw new Error(`No assets/mermaid.core-*.js in ${dist}: BB changed how it bundles Mermaid`);
  const mermaidVersion = /`(\d+\.\d+\.\d+)`/.exec(readFileSync(path.join(dist, "assets", mermaidChunk), "utf8"))?.[1] ?? "unknown";
  const { sketchMermaid } = await import(path.join(ROOT, "ui/components/sketch.ts"));

  const server = await serve(dist, mermaidChunk);
  // The installed Chrome, not a Playwright download: other projects' installs prune
  // the download this playwright-core version asks for.
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/probe.html`);
    await page.waitForFunction(() => window.ready === true, null, { timeout: 30_000 }).catch(() => {
      throw new Error(`BB's Mermaid did not load: ${errors.join("; ") || "no page error"}`);
    });
    const results = [];
    for (const [index, { name, raw, axis, siblings, source }] of PROBES.entries()) {
      const text = raw ? source : sketchMermaid(source);
      const clusters = await page.evaluate(([id, text]) => window.probe(id, text), [`probe${index}`, text]);
      const drawn = siblings
        .map((label) => ({ label, at: clusters.find((cluster) => cluster.label === label)?.[axis] }))
        .sort((a, b) => a.at - b.at)
        .map(({ label, at }) => (at === undefined ? `${label} (missing)` : label));
      results.push({ name, raw: raw === true, written: siblings, drawn });
    }
    const inOrder = (result) => result.drawn.join() === result.written.join();
    const rawProbe = results.find((result) => result.raw);
    return {
      bb: bbVersion(dist),
      mermaid: mermaidVersion,
      dist,
      mermaidReverses: rawProbe.drawn.join() === [...rawProbe.written].reverse().join(),
      diagramsInWrittenOrder: results.filter((result) => !result.raw).every(inOrder),
      probes: results,
    };
  } finally {
    await browser.close();
    server.close();
  }
}

/** The automation's report: the verdict on the first run, then nothing while all is well, else each new finding once per BB version. */
function watch(result) {
  const healthy = result.mermaidReverses && result.diagramsInWrittenOrder;
  const key = healthy ? "still needed" : `${result.bb}|${result.mermaid}|${result.mermaidReverses}|${result.diagramsInWrittenOrder}`;
  const stateFile = path.join(STATE_DIR, "reported");
  let reported;
  try {
    reported = readFileSync(stateFile, "utf8").trim();
  } catch {}
  if (reported !== undefined && (healthy || reported === key)) return;
  const verdict = healthy
    ? `Still needed: BB ${result.bb} ships Mermaid ${result.mermaid}, which still draws sibling subgraphs last to first, and the swap keeps Diagrams in written order.`
    : result.mermaidReverses
      ? `sketchMermaid no longer keeps Diagram subgraphs in written order with BB ${result.bb} (Mermaid ${result.mermaid}). Its subgraph swap needs a look.`
      : `BB ${result.bb} ships Mermaid ${result.mermaid}, which draws sibling subgraphs in written order. Remove the subgraph swap from sketchMermaid (see its comment in ui/components/sketch.ts): it now reverses Diagrams.`;
  console.log(verdict);
  console.log(JSON.stringify(result, null, 2));
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(stateFile, `${key}\n`);
}

const args = process.argv.slice(2);
const distFlag = args.indexOf("--dist");
const dist = path.resolve(distFlag === -1 ? bbAppDist() : args[distFlag + 1]);
const result = await probe(dist);
if (args.includes("--watch")) watch(result);
else console.log(JSON.stringify(result, null, 2));

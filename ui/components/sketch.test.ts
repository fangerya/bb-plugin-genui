import { describe, expect, it } from "vitest";
import { darkened, shapeClassLines, sketchMermaid, sketchPalette } from "./sketch";

describe("darkened", () => {
  // Excalidraw's dark canvas is its white canvas through invert(93%) hue-rotate(180deg).
  it("matches Excalidraw's dark theme filter", () => {
    expect(darkened("#ffffff")).toBe("#121212");
    expect(darkened("#000000")).toBe("#ededed");
  });
});

describe("sketchMermaid", () => {
  it("adds the hand-drawn look in front of the diagram", () => {
    const out = sketchMermaid("flowchart LR\n  a --> b");
    expect(out.startsWith("---\nconfig:\n  look: handDrawn")).toBe(true);
    expect(out).toContain("---\nflowchart LR\n  a --> b");
  });

  it("leaves a diagram with its own front matter or init directive alone", () => {
    const own = "---\nconfig:\n  theme: forest\n---\nflowchart LR\n  a --> b";
    expect(sketchMermaid(own)).toBe(own);
    const init = "%%{init: {'theme': 'dark'}}%%\nsequenceDiagram\n  A->>B: hi";
    expect(sketchMermaid(init)).toBe(init);
  });

  it("styles other diagram types without flowchart classes", () => {
    const out = sketchMermaid("sequenceDiagram\n  A->>B: hi {x}");
    expect(out).toContain("look: handDrawn");
    expect(out).not.toContain("classDef");
  });

  it("draws in the dark palette under a dark theme", () => {
    const dark = sketchPalette(true);
    const out = sketchMermaid("flowchart LR\n  ok{Valid?} --> b", true);
    expect(out).toContain(`background: "${dark.canvas}"`);
    expect(out).toContain(`classDef sketchDecision fill:${dark.yellow}`);
    expect(out).not.toContain(sketchPalette(false).yellow);
  });
});

describe("sketchMermaid subgraph direction", () => {
  const INHERIT = "  flowchart:\n    inheritDir: true\n";
  const frontMatter = (out: string) => out.slice(0, out.indexOf("\n---\n") + 5);
  const body = (out: string) => out.slice(out.indexOf("\n---\n") + 5);

  // Mermaid's dagre layout turns a subgraph that no edge leaves to LR in a TB
  // flowchart; inheritDir keeps it TB.
  it("makes subgraphs of a top-to-bottom flowchart follow its direction", () => {
    for (const header of ["flowchart TB", "graph TD", "flowchart", "%% two flows\nflowchart TB"]) {
      expect(frontMatter(sketchMermaid(`${header}\n  subgraph s\n    a --> b\n  end`))).toContain(INHERIT);
    }
    expect(frontMatter(sketchMermaid("flowchart TB; subgraph S; a --> b; end"))).toContain(INHERIT);
  });

  it("leaves the diagram's own text alone", () => {
    const source = 'flowchart TB\na["first\nsubgraph fake\nend\nlast"]';
    expect(body(sketchMermaid(source))).toBe(source);
  });

  it("keeps Mermaid's subgraph layout for other directions and diagram types", () => {
    for (const source of [
      "flowchart LR\n  subgraph s\n    a --> b\n  end",
      "flowchart BT\n  subgraph s\n    a --> b\n  end",
      "flowchart-elk TD\n  a --> b",
      "stateDiagram-v2\n  state s {\n    a --> b\n  }",
    ]) {
      expect(sketchMermaid(source)).not.toContain("inheritDir");
    }
  });
});

// BB's Mermaid draws sibling subgraphs last to first (mermaid#7741), so the
// body Mermaid gets lists them last to first and they are drawn as written.
describe("sketchMermaid subgraph order", () => {
  const body = (out: string) => out.slice(out.indexOf("\n---\n") + 5);
  const lines = (...rows: string[]) => rows.join("\n");

  it("writes two sibling subgraphs last to first", () => {
    const source = lines("flowchart TB", '  subgraph T["Today"]', "    t1 --> t2", "  end", '  subgraph P["Proposed"]', "    p1 --> p2", "  end");
    expect(body(sketchMermaid(source))).toBe(
      lines("flowchart TB", '  subgraph P["Proposed"]', "    p1 --> p2", "  end", '  subgraph T["Today"]', "    t1 --> t2", "  end"),
    );
  });

  it("writes three siblings last to first in any flowchart direction", () => {
    for (const header of ["flowchart LR", "graph TD", "%% three steps\nflowchart"]) {
      const source = lines(header, "subgraph One", "a", "end", "subgraph Two", "b", "end", "subgraph Three", "c", "end");
      expect(body(sketchMermaid(source))).toBe(lines(header, "subgraph Three", "c", "end", "subgraph Two", "b", "end", "subgraph One", "a", "end"));
    }
  });

  it("reverses siblings inside a subgraph too", () => {
    const source = lines(
      "flowchart TB",
      "  subgraph Outer",
      "    subgraph Left",
      "      l1 --> l2",
      "    end",
      "    subgraph Right",
      "      r1 --> r2",
      "    end",
      "  end",
      "  subgraph Other",
      "    o1",
      "  end",
    );
    expect(body(sketchMermaid(source))).toBe(
      lines(
        "flowchart TB",
        "  subgraph Other",
        "    o1",
        "  end",
        "  subgraph Outer",
        "    subgraph Right",
        "      r1 --> r2",
        "    end",
        "    subgraph Left",
        "      l1 --> l2",
        "    end",
        "  end",
      ),
    );
  });

  it("keeps the lines around and between subgraphs where they are", () => {
    const source = lines("flowchart TB", "  start --> a1", "  subgraph A", "    a1", "  end", "  x --> y", "  subgraph B", "    b1", "  end", "  a1 --> b1");
    expect(body(sketchMermaid(source))).toBe(
      lines("flowchart TB", "  start --> a1", "  subgraph B", "    b1", "  end", "  x --> y", "  subgraph A", "    a1", "  end", "  a1 --> b1"),
    );
  });

  it("moves text that spans lines with its subgraph, even when it reads subgraph or end", () => {
    const source = lines("flowchart TB", 'subgraph "first', "end", 'subgraph fake"', "a1", "end", "subgraph B", "b1[the", "end]", "end");
    expect(body(sketchMermaid(source))).toBe(
      lines("flowchart TB", "subgraph B", "b1[the", "end]", "end", 'subgraph "first', "end", 'subgraph fake"', "a1", "end"),
    );
  });

  const twoBlocks = ["subgraph A", "a1 --> a2", "end", "subgraph B", "b1 --> b2", "end"];
  it.each([
    { when: "statements run together on one line", source: lines("flowchart TB", "x1 --> x2; subgraph S; s1; end", ...twoBlocks) },
    { when: "a subgraph has no end", source: lines("flowchart TB", ...twoBlocks, "subgraph C", "c1") },
    { when: "an end has no subgraph", source: lines("flowchart TB", ...twoBlocks, "end") },
    // linkStyle indexes count edges in the order they are written.
    { when: "linkStyle picks edges by index", source: lines("flowchart TB", ...twoBlocks, "linkStyle 0 stroke:red") },
    // Mermaid numbers subgraphs without an id in the order they end.
    {
      when: "a line names a numbered subgraph",
      source: lines("flowchart TB", "subgraph Today", "a1", "end", "subgraph Proposed", "b1", "end", "style subGraph0 fill:#eee"),
    },
    // A node in two subgraphs belongs to the one that ends first.
    { when: "two subgraphs share a node", source: lines("flowchart TB", "subgraph A", "a1 --> shared", "end", "subgraph B", "shared --> b1", "end") },
    // A class line acts only on nodes written before it.
    { when: "a line between subgraphs names a node in one", source: lines("flowchart TB", "subgraph A", "a1", "end", "class a1 hot", "subgraph B", "b1", "end") },
    { when: "the diagram is a flowchart-elk", source: lines("flowchart-elk TB", ...twoBlocks) },
  ])("keeps the written order when $when", ({ source }) => {
    expect(body(sketchMermaid(source))).toBe(source);
  });

  it("still reverses nested siblings when their parents share a node", () => {
    const source = lines("flowchart TB", "subgraph A", "subgraph L", "l1", "end", "subgraph R", "r1", "end", "shared", "end", "subgraph B", "shared", "end");
    expect(body(sketchMermaid(source))).toBe(
      lines("flowchart TB", "subgraph A", "subgraph R", "r1", "end", "subgraph L", "l1", "end", "shared", "end", "subgraph B", "shared", "end"),
    );
  });

  it("does not count linkStyle default as an edge index", () => {
    const source = lines("flowchart TB", "subgraph A", "a1", "end", "subgraph B", "b1", "end", "linkStyle default stroke:red");
    expect(body(sketchMermaid(source))).toBe(lines("flowchart TB", "subgraph B", "b1", "end", "subgraph A", "a1", "end", "linkStyle default stroke:red"));
  });
});

describe("shapeClassLines", () => {
  it("colours decisions, stores, terminals and events by shape", () => {
    const lines = shapeClassLines(
      [
        "flowchart TD",
        "  start((Start)) --> form[Form]",
        "  form --> ok{Valid?}",
        "  ok -->|yes| db[(Users)]",
        "  ok -->|no| hex{{Retry}}",
        "  hook>Webhook] --> form",
      ].join("\n"),
    );
    expect(lines).toEqual([
      "  classDef sketchDecision fill:#ffec99",
      "  class ok,hex sketchDecision",
      "  classDef sketchStore fill:#b2f2bb",
      "  class db sketchStore",
      "  classDef sketchTerminal fill:#ffc9c9",
      "  class start sketchTerminal",
      "  classDef sketchEvent fill:#d0bfff",
      "  class hook sketchEvent",
    ]);
  });

  it("does not take arrows or edge text for node shapes", () => {
    expect(shapeClassLines("graph LR\n  a --> b\n  b -->|go {now}| c\n  c -.-> d")).toEqual([]);
  });

  it("keeps the model's own colours", () => {
    expect(shapeClassLines("flowchart LR\n  ok{Valid?}\n  classDef hot fill:#f00")).toEqual([]);
    expect(shapeClassLines("flowchart LR\n  ok{Valid?}:::hot")).toEqual([]);
    expect(shapeClassLines("flowchart LR\n  ok{Valid?}\n  style ok fill:#f00")).toEqual([]);
  });
});

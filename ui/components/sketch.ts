// Turns a model's Mermaid source into an Excalidraw-looking diagram: Mermaid's
// hand-drawn look (rough strokes, hachure fills) in Excalifont, in Excalidraw's
// palette. Excalidraw's dark theme is its light canvas through
// `invert(93%) hue-rotate(180deg)`; the dark palette here is that filter
// worked out per colour, so the SVG is drawn dark natively and BB's zoom view,
// which copies the SVG elsewhere, shows it right too. Pure: no DOM.

/** The font family the diagram text uses; Excalifont is loaded by sketchFont.ts. */
export const SKETCH_FONT_FAMILY = "Excalifont, 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive";

/** Excalidraw's stroke and fill colours (its default palette, light theme). */
const LIGHT = {
  ink: "#1e1e1e",
  canvas: "#ffffff",
  blue: "#a5d8ff",
  green: "#b2f2bb",
  yellow: "#ffec99",
  red: "#ffc9c9",
  violet: "#d0bfff",
  gray: "#f1f3f5",
  /** Clickable nodes (Diagram details): outline, hover hachure, selected hachure. */
  link: "#1971c2",
  hover: "#74c0fc",
  selected: "#ffd43b",
} as const;

export type SketchPalette = { readonly [K in keyof typeof LIGHT]: string };

const channel = (value: number) => Math.round(Math.min(255, Math.max(0, value)));

/** A colour through Excalidraw's dark-theme filter: invert(93%), then hue-rotate(180deg). */
export function darkened(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => 255 * 0.93 + parseInt(hex.slice(at, at + 2), 16) * (1 - 2 * 0.93));
  // The CSS hue-rotate matrix at 180°.
  const rotated = [-0.574 * r + 1.43 * g + 0.144 * b, 0.426 * r + 0.43 * g + 0.144 * b, 0.426 * r + 1.43 * g - 0.856 * b];
  return `#${rotated.map((value) => channel(value).toString(16).padStart(2, "0")).join("")}`;
}

const DARK = Object.fromEntries(Object.entries(LIGHT).map(([name, hex]) => [name, darkened(hex)])) as SketchPalette;

export function sketchPalette(dark: boolean): SketchPalette {
  return dark ? DARK : LIGHT;
}

/** One seed, so every render of the same diagram draws the same wobble. */
const SEED = 7;

/**
 * `backdrop` is the colour the diagram is drawn on; edge labels are cut out of the lines with it.
 * `topToBottom` makes subgraphs that set no direction follow the flowchart's.
 */
function frontmatter(colors: SketchPalette, backdrop: string, topToBottom: boolean): string {
  const variables: Record<string, string> = {
    fontFamily: SKETCH_FONT_FAMILY,
    fontSize: "17px",
    background: backdrop,
    primaryColor: colors.blue,
    mainBkg: colors.blue,
    secondaryColor: colors.green,
    tertiaryColor: colors.yellow,
    primaryBorderColor: colors.ink,
    nodeBorder: colors.ink,
    primaryTextColor: colors.ink,
    textColor: colors.ink,
    lineColor: colors.ink,
    edgeLabelBackground: backdrop,
    clusterBkg: colors.gray,
    clusterBorder: colors.ink,
    titleColor: colors.ink,
    actorBkg: colors.blue,
    actorBorder: colors.ink,
    actorTextColor: colors.ink,
    actorLineColor: colors.ink,
    signalColor: colors.ink,
    signalTextColor: colors.ink,
    labelBoxBkgColor: colors.yellow,
    labelBoxBorderColor: colors.ink,
    labelTextColor: colors.ink,
    loopTextColor: colors.ink,
    noteBkgColor: colors.yellow,
    noteBorderColor: colors.ink,
    noteTextColor: colors.ink,
    activationBkgColor: colors.gray,
    activationBorderColor: colors.ink,
  };
  return [
    "---",
    "config:",
    "  look: handDrawn",
    `  handDrawnSeed: ${SEED}`,
    "  theme: base",
    // Mermaid's dagre layout turns a subgraph that no edge leaves to LR in a TB
    // flowchart, and such subgraphs sit side by side: two flows compared in two
    // subgraphs become one strip too wide to read. Only TB is changed, so LR
    // flowcharts keep their subgraphs top to bottom.
    ...(topToBottom ? ["  flowchart:", "    inheritDir: true"] : []),
    "  darkMode: false",
    `  fontFamily: "${SKETCH_FONT_FAMILY}"`,
    "  themeVariables:",
    ...Object.entries(variables).map(([name, value]) => `    ${name}: "${value}"`),
    "---",
  ].join("\n");
}

/** Flowchart node shapes that get their own colour, as Excalidraw users colour-code. */
const SHAPE_CLASSES = [
  // id{text} or id{{text}}: a decision.
  { name: "sketchDecision", color: "yellow", openers: ["{", "{{"] },
  // id[(text)]: a data store.
  { name: "sketchStore", color: "green", openers: ["[("] },
  // id((text)) or id(((text))): a start or end point.
  { name: "sketchTerminal", color: "red", openers: ["((", "((("] },
  // id>text]: a flag, often an input or event.
  { name: "sketchEvent", color: "violet", openers: [">"] },
] as const;

/** Lines that define no nodes. */
const NOT_NODES = /^\s*(%%|subgraph\b|end\b|direction\b|click\b|class\b|classDef\b|style\b|linkStyle\b|flowchart\b|graph\b)/;
/** Arrows and `&` separate the nodes on a line: -->, ---, -.->, ==>, --o, <-->, ~~~ … */
const SEPARATORS = /\s*(?:<?(?:-{2,}|-\.+-|={2,}|~{3,})[->ox]?|&)\s*/;
/** A segment that starts a node: its id and the shape opener after it, if any. */
const NODE_START = /^([A-Za-z_][\w-]*)\s*(\{\{|\{|\[\(|\(\(\(|\(\(|>)?/;

function isFlowchart(source: string): boolean {
  return /^\s*(flowchart|graph)\b/.test(source);
}

/** The direction in a flowchart's header after any comment lines, "" for none; undefined for other diagrams and flowchart-elk. */
function flowchartDirection(source: string): string | undefined {
  const header = source.split("\n").find((line) => line.trim() !== "" && !/^\s*%%/.test(line)) ?? "";
  return /^\s*(?:flowchart|graph)(?![\w-])\s*(\w*)/.exec(header)?.[1];
}

/** A flowchart that lays out top to bottom: TB, TD or no direction. */
function isTopToBottomFlowchart(source: string): boolean {
  const direction = flowchartDirection(source);
  return direction !== undefined && ["", "TB", "TD"].includes(direction);
}

/** The model set its own look: front matter or an init directive. */
function hasOwnStyling(source: string): boolean {
  return /^\s*---/.test(source) || /%%\{\s*init/.test(source);
}

function hasOwnClasses(source: string): boolean {
  return /\bclassDef\b|^\s*style\s|:::/m.test(source);
}

/** Class lines colouring decisions, data stores, terminals and events in a flowchart. */
export function shapeClassLines(source: string, colors: SketchPalette = LIGHT): string[] {
  if (!isFlowchart(source) || hasOwnClasses(source)) return [];
  const members = new Map<string, Set<string>>(SHAPE_CLASSES.map((shape) => [shape.name, new Set()]));
  for (const line of source.split("\n")) {
    if (NOT_NODES.test(line)) continue;
    // Edge text (|…|) and quoted labels can hold braces that are not shapes.
    const bare = line.replace(/\|[^|]*\|/g, " ").replace(/"[^"]*"/g, '""');
    for (const segment of bare.split(SEPARATORS)) {
      const [, id, opener] = NODE_START.exec(segment.trim()) ?? [];
      if (id === undefined || opener === undefined) continue;
      const shape = SHAPE_CLASSES.find((candidate) => (candidate.openers as readonly string[]).includes(opener));
      if (shape !== undefined) members.get(shape.name)?.add(id);
    }
  }
  const lines: string[] = [];
  for (const shape of SHAPE_CLASSES) {
    const ids = [...(members.get(shape.name) ?? [])];
    if (ids.length === 0) continue;
    lines.push(`  classDef ${shape.name} fill:${colors[shape.color]}`, `  class ${ids.join(",")} ${shape.name}`);
  }
  return lines;
}

/** A source line, and its code: the line with comments, quoted text, text in brackets, |edge text| and :::classes blanked. */
type Line = { kind: "line"; text: string; code: string };

/** A flowchart as a tree: a subgraph holds the lines between its `subgraph` and its `end`. */
type Segment = Line | { kind: "subgraph"; open: Line; body: Segment[]; close: Line };

/** Each line with its code. Quoted text and text in brackets can span lines. */
function codeLines(source: string): Line[] {
  let quoted = false;
  let depth = 0;
  return source.split("\n").map((text) => {
    // Mermaid drops comment lines before it reads the rest.
    if (/^\s*%%/.test(text)) return { kind: "line", text, code: "" };
    let code = "";
    let piped = false;
    for (const char of text) {
      if (char === '"') quoted = !quoted;
      else if (!quoted) {
        if (piped) piped = char !== "|";
        else if ("[({".includes(char)) depth += 1;
        else if ("])}".includes(char)) depth = Math.max(0, depth - 1);
        else if (char === "|") piped = depth === 0;
      }
      code += quoted || piped || depth > 0 || '"[({])}|'.includes(char) ? " " : char;
    }
    return { kind: "line", text, code: code.replace(/:::[\w-]+/g, " ") };
  });
}

/** Code that ties the diagram's meaning to where its subgraphs are written. */
const ORDER_BOUND = [
  // A subgraph or end that is not its line's first word: statements run together with `;`.
  /\S.*\b(?:subgraph|end)\b/,
  // linkStyle indexes count edges in the order they are written.
  /\blinkStyle\s+(?!default\b)/,
  // Mermaid numbers subgraphs without an id in the order they end.
  /\bsubGraph\d/,
];

/** The lines as a tree, or undefined when subgraphs and ends don't pair up. */
function parseSegments(lines: Line[]): Segment[] | undefined {
  const levels: Segment[][] = [[]];
  const opens: Line[] = [];
  for (const line of lines) {
    if (/^\s*subgraph\b/.test(line.code)) {
      opens.push(line);
      levels.push([]);
    } else if (/^\s*end\b/.test(line.code)) {
      if (opens.length === 0) return undefined;
      const body = levels.pop()!;
      levels[levels.length - 1].push({ kind: "subgraph", open: opens.pop()!, body, close: line });
    } else {
      levels[levels.length - 1].push(line);
    }
  }
  return opens.length === 0 ? levels[0] : undefined;
}

function flatLines(segment: Segment): Line[] {
  return segment.kind === "line" ? [segment] : [segment.open, ...segment.body.flatMap(flatLines), segment.close];
}

/** Words of Mermaid's flowchart syntax, which name nothing. */
const KEYWORDS = new Set(
  "subgraph end direction TB TD BT RL LR flowchart graph style linkStyle classDef class click call href default interpolate _self _blank _parent _top accTitle accDescr".split(" "),
);

/**
 * Whether two segments name the same thing, any word but a keyword counting as
 * a name. Mermaid gives a node in two subgraphs to the one that ends first, and
 * a class or click line acts only on nodes written before it.
 */
function shareNames(segments: Segment[]): boolean {
  const seen = new Set<string>();
  for (const segment of segments) {
    const words = flatLines(segment).flatMap((line) => line.code.match(/[\p{L}\p{N}_]+/gu) ?? []);
    for (const name of new Set(words.filter((word) => !KEYWORDS.has(word)))) {
      if (seen.has(name)) return true;
      seen.add(name);
    }
  }
  return false;
}

/** Sibling subgraphs last to first at every level; other lines keep their places. */
function reverseSiblings(segments: Segment[]): Segment[] {
  const nested = segments.map((segment) => (segment.kind === "subgraph" ? { ...segment, body: reverseSiblings(segment.body) } : segment));
  const blocks = nested.filter((segment) => segment.kind === "subgraph");
  if (blocks.length < 2) return nested;
  // Lines between the first and last subgraph trade places with them.
  const span = nested.slice(nested.indexOf(blocks[0]), nested.indexOf(blocks[blocks.length - 1]) + 1);
  if (shareNames(span)) return nested;
  return nested.map((segment) => (segment.kind === "subgraph" ? blocks.pop()! : segment));
}

/**
 * Writes a flowchart's sibling subgraphs last to first, so BB's Mermaid draws
 * them as written. Its flowDb.getData hands subgraphs to the layout from the
 * end of its list, so "Today, Proposed" was drawn "Proposed, Today", nested
 * siblings too (https://github.com/mermaid-js/mermaid/issues/7741). Other lines
 * keep their places. The text stays as written where moving a subgraph could
 * change the diagram: see ORDER_BOUND, parseSegments and shareNames.
 *
 * Remove once `node scripts/mermaid-subgraph-order.mjs` reports
 * `"mermaidReverses": false`: from then on this reverses Diagrams instead. The
 * genui project's bb automation "Weekly check: can the genui subgraph-order
 * workaround go?" runs it and opens a thread when that happens. Remove with it
 * everything from `type Line` down to here, its call in sketchMermaid, its
 * tests, its CHANGELOG line if unreleased, the probe script, the automation
 * and ~/.local/state/genui-subgraph-order/.
 */
function reverseSiblingSubgraphs(source: string): string {
  if (flowchartDirection(source) === undefined) return source;
  const lines = codeLines(source);
  if (lines.some((line) => ORDER_BOUND.some((pattern) => pattern.test(line.code)))) return source;
  const tree = parseSegments(lines);
  if (tree === undefined) return source;
  return reverseSiblings(tree)
    .flatMap(flatLines)
    .map((line) => line.text)
    .join("\n");
}

/**
 * The source BB's Mermaid renderer gets. A diagram that brings its own front
 * matter or init directive keeps it untouched; one with its own class or style
 * lines keeps its colours but still gets the hand-drawn look. The diagram has
 * no canvas of its own: it is drawn on `backdrop`, Excalidraw's canvas colour
 * if none is given. Subgraphs of a top-to-bottom flowchart stay top to bottom
 * unless they set their own direction, and sibling subgraphs are drawn in the
 * order they are written.
 */
export function sketchMermaid(source: string, dark = false, backdrop?: string): string {
  const trimmed = source.trim();
  if (hasOwnStyling(trimmed)) return trimmed;
  const colors = sketchPalette(dark);
  return [
    frontmatter(colors, backdrop ?? colors.canvas, isTopToBottomFlowchart(trimmed)),
    reverseSiblingSubgraphs(trimmed),
    ...shapeClassLines(trimmed, colors),
  ].join("\n");
}

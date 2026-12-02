// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as PluginSdkApp from "@get-bb/plugin-sdk/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UiRuntimeContext, type TextFile, type UiRuntime } from "../runtime";
import { Diff } from "./code";

// BB's diff viewer and @pierre/diffs' PatchDiff, reduced to what they were given.
vi.mock("@get-bb/plugin-sdk/app", async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSdkApp>()),
  experimental_Icon: ({ name }: { name: string }) => <i data-icon={name} />,
  experimental_useCodeTheme: () => ({ mode: "light", name: "test-theme", theme: {} }),
  experimental_Diff: ({ experimental_fullFileContents: full }: { experimental_fullFileContents?: unknown }) => (
    <pre data-host-diff data-versions={full === undefined ? "none" : "both"} />
  ),
}));
vi.mock("@pierre/diffs/react", () => ({
  PatchDiff: ({ patch }: { patch: string }) => <pre data-piece>{patch.slice(patch.indexOf("@@"))}</pre>,
}));

const LINES = Array.from({ length: 30 }, (_, index) => `line ${index + 1}`);
const BEFORE = `${LINES.join("\n")}\n`;
const AFTER = `${LINES.map((line) => (line === "line 10" ? "TEN" : line === "line 20" ? "TWENTY" : line)).join("\n")}\n`;
const PATCH = "--- a/f.txt\n+++ b/f.txt\n@@ -9,3 +9,3 @@\n line 9\n-line 10\n+TEN\n line 11\n@@ -19,3 +19,3 @@\n line 19\n-line 20\n+TWENTY\n line 21\n";

function runtime(readText: (path: string) => Promise<TextFile>): UiRuntime {
  return { setValue() {}, async run() {}, openFile: null, loadImage: null, holdHeight: () => () => {}, readText, loadAudio: null, loadAsset: null, superseded: false, threadId: null, blockKey: null };
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

async function renderDiff(readText: (path: string) => Promise<TextFile>): Promise<HTMLElement> {
  await act(async () => root.render(<UiRuntimeContext value={runtime(readText)}><Diff props={{ patch: PATCH }} /></UiRuntimeContext>));
  return container.querySelector("pre")!;
}

const strips = () => [...container.querySelectorAll("button[aria-expanded]")] as HTMLButtonElement[];
const pieces = () => [...container.querySelectorAll("[data-piece]")].map((piece) => piece.textContent!);

describe("Diff", () => {
  it("puts a strip where each run of unmodified lines is hidden", async () => {
    await renderDiff(async () => ({ ok: true, text: AFTER }));
    expect(strips().map((strip) => strip.textContent)).toEqual(["Show 8 unmodified lines", "Show 7 unmodified lines", "Show 9 unmodified lines"]);
    expect(strips().every((strip) => strip.getAttribute("aria-expanded") === "false")).toBe(true);
    expect(pieces()).toHaveLength(2);
    expect(container.querySelector("[data-host-diff]")).toBeNull();
  });

  it("opens one gap in place, and folds it again", async () => {
    await renderDiff(async () => ({ ok: true, text: AFTER }));
    act(() => strips()[1]!.click());
    expect(strips()[1]!.textContent).toBe("Hide 7 unmodified lines");
    expect(strips()[1]!.getAttribute("aria-expanded")).toBe("true");
    expect(strips()[0]!.textContent).toBe("Show 8 unmodified lines");
    expect(strips()[2]!.textContent).toBe("Show 9 unmodified lines");
    expect(pieces()).toHaveLength(3);
    expect(pieces()[1]).toContain("@@ -12,7 +12,7 @@");
    expect(pieces()[1]).toContain(" line 18");
    act(() => strips()[1]!.click());
    expect(strips()[1]!.textContent).toBe("Show 7 unmodified lines");
    expect(pieces()).toHaveLength(2);
  });

  it("says line for a gap of one", async () => {
    const one = "--- a/f.txt\n+++ b/f.txt\n@@ -1,2 +1,2 @@\n line 1\n-line 2\n+TWO\n";
    const text = `${["line 1", "TWO", "line 3"].join("\n")}\n`;
    await act(async () => root.render(<UiRuntimeContext value={runtime(async () => ({ ok: true, text }))}><Diff props={{ patch: one }} /></UiRuntimeContext>));
    expect(strips().map((strip) => strip.textContent)).toEqual(["Show 1 unmodified line"]);
  });

  it("draws BB's own viewer, with no strips, when the file can't be read", async () => {
    await renderDiff(async () => ({ ok: false, error: "nope" }));
    expect(container.querySelector<HTMLElement>("[data-host-diff]")!.dataset.versions).toBe("none");
    expect(strips()).toHaveLength(0);
  });
});

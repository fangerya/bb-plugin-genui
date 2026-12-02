// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as PluginSdkApp from "@get-bb/plugin-sdk/app";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UiRuntimeContext, type TextFile, type UiRuntime } from "../runtime";
import { Diff } from "./code";

// BB's diff viewer, reduced to what it was given.
vi.mock("@get-bb/plugin-sdk/app", async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSdkApp>()),
  experimental_Icon: ({ name }: { name: string }) => <i data-icon={name} />,
  experimental_Diff: ({ experimental_fullFileContents: full }: { experimental_fullFileContents?: { old: { content: string }; new: { content: string } } }) => (
    <pre data-versions={full === undefined ? "none" : "both"}>{full === undefined ? "" : `${full.old.content}|${full.new.content}`}</pre>
  ),
}));

const BEFORE = "one\ntwo\nthree\nfour\nfive\nsix\nseven\n";
const AFTER = "one\ntwo\nthree\nFOUR\nfive\nsix\nseven\n";
const PATCH = "--- a/f.txt\n+++ b/f.txt\n@@ -3,3 +3,3 @@\n three\n-four\n+FOUR\n five\n";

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

describe("Diff", () => {
  it("gives BB's viewer both versions once the file reads", async () => {
    const viewer = await renderDiff(async () => ({ ok: true, text: AFTER }));
    expect(viewer.dataset.versions).toBe("both");
    expect(viewer.textContent).toBe(`${BEFORE}|${AFTER}`);
  });

  it("gives it none when the file can't be read", async () => {
    const viewer = await renderDiff(async () => ({ ok: false, error: "nope" }));
    expect(viewer.dataset.versions).toBe("none");
  });
});

import { describe, expect, it } from "vitest";
import { diffPieces, type DiffPiece } from "./diff-pieces";
import type { FileVersions } from "./patch-versions";

const lines = (count: number, edits: Record<number, string> = {}) => Array.from({ length: count }, (_, index) => edits[index + 1] ?? `line ${index + 1}`);
const text = (rows: string[]) => `${rows.join("\n")}\n`;
const versions = (old: string, now: string): FileVersions => ({ old: { path: "f.txt", content: old }, new: { path: "f.txt", content: now } });
const head = "--- a/f.txt\n+++ b/f.txt\n";

/** Each piece as a short label, with a gap's size and a hunk's header. */
function shape(pieces: readonly DiffPiece[] | null): string[] {
  return (pieces ?? []).map((piece) => (piece.kind === "gap" ? `gap ${piece.oldStart}/${piece.newStart} x${piece.count}` : /^@@.*@@$/m.exec(piece.patch)![0]));
}

describe("diffPieces", () => {
  it("puts a gap before and after a lone hunk", () => {
    const pieces = diffPieces(`${head}@@ -9,3 +9,3 @@\n line 9\n-line 10\n+TEN\n line 11\n`, versions(text(lines(20)), text(lines(20, { 10: "TEN" }))));
    expect(shape(pieces)).toEqual(["gap 1/1 x8", "@@ -9,3 +9,3 @@", "gap 12/12 x9"]);
    const gap = pieces![0] as Extract<DiffPiece, { kind: "gap" }>;
    expect(gap.count).toBe(8);
    expect(gap.patch).toContain("@@ -1,8 +1,8 @@\n line 1\n");
    expect(gap.patch.trimEnd().endsWith(" line 8")).toBe(true);
  });

  it("puts a gap between two hunks", () => {
    const now = lines(30, { 5: "FIVE", 25: "TWENTY-FIVE" });
    const pieces = diffPieces(`${head}@@ -4,3 +4,3 @@\n line 4\n-line 5\n+FIVE\n line 6\n@@ -24,3 +24,3 @@\n line 24\n-line 25\n+TWENTY-FIVE\n line 26\n`, versions(text(lines(30)), text(now)));
    expect(shape(pieces)).toEqual(["gap 1/1 x3", "@@ -4,3 +4,3 @@", "gap 7/7 x17", "@@ -24,3 +24,3 @@", "gap 27/27 x4"]);
  });

  it("renumbers a hunk the agent misnumbered, keeping its own lines", () => {
    // The second hunk says -27,1 +28,2, but really sits at old 28 / new 29.
    const old = lines(40);
    const now = [...old.slice(0, 18), "added a", ...old.slice(18, 28), "added b", ...old.slice(28)];
    const patch = `${head}@@ -18,2 +18,3 @@\n line 18\n+added a\n line 19\n@@ -27,1 +28,2 @@\n line 28\n+added b\n`;
    const pieces = diffPieces(patch, versions(text(old), text(now)));
    expect(shape(pieces)).toEqual(["gap 1/1 x17", "@@ -18,2 +18,3 @@", "gap 20/21 x8", "@@ -28,1 +29,2 @@", "gap 29/31 x12"]);
    const second = pieces![3] as Extract<DiffPiece, { kind: "hunk" }>;
    expect(second.patch).toContain("+added b");
    expect(now[29]).toBe("added b");
  });

  it("shows a fresh diff when a misnumbered hunk fits two places", () => {
    // The same edit was made twice, so the agent's hunk fits both and its header fits neither.
    const before = ["a", "b", "c", "d", "e"];
    const after = ["a", "b", "NEW", "d", "e"];
    const old = [...lines(5), ...before, ...lines(10), ...before, ...lines(5)];
    const now = [...lines(5), ...after, ...lines(10), ...after, ...lines(5)];
    const patch = `${head}@@ -1,5 +1,5 @@\n a\n b\n-c\n+NEW\n d\n e\n`;
    expect(shape(diffPieces(patch, versions(text(old), text(now))))).toEqual(["gap 1/1 x4", "@@ -5,7 +5,7 @@", "gap 12/12 x8", "@@ -20,7 +20,7 @@", "gap 27/27 x4"]);
  });

  it("has no leading gap for an insertion at the top of the file", () => {
    const pieces = diffPieces(`${head}@@ -0,0 +1,2 @@\n+first\n+second\n`, versions(text(lines(6)), text(["first", "second", ...lines(6)])));
    expect(shape(pieces)).toEqual(["@@ -0,0 +1,2 @@", "gap 1/3 x6"]);
  });

  it("has no trailing gap for a hunk at the end of the file", () => {
    const pieces = diffPieces(`${head}@@ -8,3 +8,3 @@\n line 8\n line 9\n-line 10\n+TEN\n`, versions(text(lines(10)), text(lines(10, { 10: "TEN" }))));
    expect(shape(pieces)).toEqual(["gap 1/1 x7", "@@ -8,3 +8,3 @@"]);
  });

  it("is null for a patch with no hunks", () => {
    expect(diffPieces(head, versions("a\n", "a\n"))).toBeNull();
  });
});

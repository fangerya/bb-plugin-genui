// A diff cut into the stretches of the file it shows, so the lines it leaves
// out can be offered as gaps. Needs both versions of the file.
import { parsePatch, structuredPatch } from "diff";
import type { FileVersions } from "./patch-versions";

/** A stretch of the file a diff shows, top to bottom: a hunk as written, or unchanged lines it leaves out. */
export type DiffPiece =
  | { readonly kind: "hunk"; readonly patch: string } // a one-hunk patch with absolute line numbers, for PatchDiff
  | { readonly kind: "gap"; readonly oldStart: number; readonly newStart: number; readonly count: number; readonly patch: string }; // patch: the gap as a context-only hunk, shown when open

interface Hunk {
  readonly oldStart: number;
  readonly oldLines: number;
  readonly newStart: number;
  readonly newLines: number;
  readonly lines: readonly string[];
}

/** A hunk and where it starts in each version, as 0-based line indexes. */
interface Placed {
  readonly hunk: Hunk;
  readonly oldAt: number;
  readonly newAt: number;
}

const CONTEXT = 3;

/** The lines of a file's text, without the line endings. */
function fileLines(content: string): string[] {
  if (content === "") return [];
  return (content.endsWith("\n") ? content.slice(0, -1) : content).split("\n");
}

const bare = (line: string): string => (line.endsWith("\r") ? line.slice(0, -1) : line);

/** The hunk's lines on one side of the change: `-` lines for the old side, `+` for the new. */
function side(hunk: Hunk, changed: "-" | "+"): string[] {
  return hunk.lines.filter((line) => line[0] === " " || line[0] === changed).map((line) => bare(line.slice(1)));
}

function matches(file: readonly string[], at: number, lines: readonly string[]): boolean {
  return at >= 0 && at + lines.length <= file.length && lines.every((line, index) => bare(file[at + index]!) === line);
}

/**
 * Where each hunk goes in the two versions. A hunk keeps the start its header
 * gives when its lines are there. Otherwise it goes where its lines are found,
 * after the previous hunk, with the same number of lines skipped on both
 * sides; null when that is not exactly one place.
 */
function place(hunks: readonly Hunk[], old: readonly string[], now: readonly string[]): Placed[] | null {
  const placed: Placed[] = [];
  let oldEnd = 0;
  let newEnd = 0;
  for (const hunk of hunks) {
    const oldSide = side(hunk, "-");
    const newSide = side(hunk, "+");
    const fits = (oldAt: number, newAt: number) =>
      oldAt >= oldEnd && newAt >= newEnd && oldAt - oldEnd === newAt - newEnd && matches(old, oldAt, oldSide) && matches(now, newAt, newSide);
    let oldAt = hunk.oldStart - 1;
    let newAt = hunk.newStart - 1;
    if (!fits(oldAt, newAt)) {
      const skew = newEnd - oldEnd;
      const found: number[] = [];
      for (let at = oldEnd; at + oldSide.length <= old.length; at += 1) if (fits(at, at + skew)) found.push(at);
      if (found.length !== 1) return null;
      oldAt = found[0]!;
      newAt = oldAt + skew;
    }
    placed.push({ hunk, oldAt, newAt });
    oldEnd = oldAt + oldSide.length;
    newEnd = newAt + newSide.length;
  }
  return old.length - oldEnd === now.length - newEnd ? placed : null;
}

/** A hunk header; a side with no lines is numbered by the line before it. */
function header(oldAt: number, oldCount: number, newAt: number, newCount: number): string {
  return `@@ -${oldCount === 0 ? oldAt : oldAt + 1},${oldCount} +${newCount === 0 ? newAt : newAt + 1},${newCount} @@`;
}

function piecesOf(placed: readonly Placed[], versions: FileVersions, old: readonly string[], now: readonly string[]): DiffPiece[] {
  const fileHeader = `diff --git a/${versions.old.path} b/${versions.new.path}\n--- a/${versions.old.path}\n+++ b/${versions.new.path}\n`;
  const noFinalNewline = !versions.new.content.endsWith("\n") && !versions.old.content.endsWith("\n");
  const pieces: DiffPiece[] = [];
  let oldEnd = 0;
  let newEnd = 0;
  const gap = (count: number) => {
    if (count === 0) return;
    const lines = old.slice(oldEnd, oldEnd + count).map((line) => ` ${line}`);
    if (noFinalNewline && oldEnd + count === old.length) lines.push("\\ No newline at end of file");
    pieces.push({ kind: "gap", oldStart: oldEnd + 1, newStart: newEnd + 1, count, patch: `${fileHeader}${header(oldEnd, count, newEnd, count)}\n${lines.join("\n")}\n` });
  };
  for (const { hunk, oldAt, newAt } of placed) {
    gap(oldAt - oldEnd);
    pieces.push({ kind: "hunk", patch: `${fileHeader}${header(oldAt, hunk.oldLines, newAt, hunk.newLines)}\n${hunk.lines.join("\n")}\n` });
    oldEnd = oldAt + side(hunk, "-").length;
    newEnd = newAt + side(hunk, "+").length;
  }
  gap(old.length - oldEnd);
  return pieces;
}

/**
 * The pieces of `patch` given both versions, or null when it has no hunks to
 * place. Hunks keep the text they were written with and are renumbered to
 * where they really are. When a hunk can't be placed for sure, the pieces
 * come from a fresh diff of the two versions instead.
 */
export function diffPieces(patch: string, versions: FileVersions): readonly DiffPiece[] | null {
  const old = fileLines(versions.old.content);
  const now = fileLines(versions.new.content);
  let authored: readonly Hunk[];
  try {
    const files = parsePatch(patch);
    authored = files.length === 1 ? files[0]!.hunks : [];
  } catch {
    return null;
  }
  if (authored.length === 0) return null;
  const placed = place(authored, old, now);
  if (placed !== null) return piecesOf(placed, versions, old, now);
  const fresh = structuredPatch(versions.old.path, versions.new.path, versions.old.content, versions.new.content, undefined, undefined, { context: CONTEXT });
  const regenerated = fresh === undefined ? null : place(fresh.hunks, old, now);
  return regenerated === null || regenerated.length === 0 ? null : piecesOf(regenerated, versions, old, now);
}

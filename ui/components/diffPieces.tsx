// A diff drawn piece by piece, so each stretch of unchanged lines it leaves
// out sits behind a strip that opens and folds it in place. Each piece is its
// own viewer from BB's own copy of @pierre/diffs, so a diff drawn here shows
// the user's code theme but not BB's line selection.
import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { type CodeOverflowMode, experimental_Diff as HostDiff, experimental_useCodeTheme as useCodeTheme } from "@get-bb/plugin-sdk/app";
import { PatchDiff } from "@pierre/diffs/react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { type DiffPiece, diffPieces } from "../../core/diff-pieces";
import type { FileVersions } from "../../core/patch-versions";

type Gap = Extract<DiffPiece, { kind: "gap" }>;

/** `patch` with its unmodified lines behind strips when both versions of the file are known; BB's own viewer otherwise. */
export function PatchBody({ patch, path, versions, overflow }: { patch: string; path: string; versions: FileVersions | null; overflow: CodeOverflowMode }) {
  const pieces = useMemo(() => (versions === null ? null : diffPieces(patch, versions)), [patch, versions]);
  if (pieces === null || versions === null) return <HostDiff patch={patch} path={path} overflow={overflow} />;
  // Each viewer sizes its gutter to its own last line; one width for all keeps the code in one column.
  const lines = Math.max(versions.old.content.split("\n").length, versions.new.content.split("\n").length);
  return <Pieces key={patch} pieces={pieces} overflow={overflow} numberWidth={`${String(lines).length}ch`} />;
}

type ViewerLook = { overflow: CodeOverflowMode; numberWidth: string };

function Pieces({ pieces, ...look }: { pieces: readonly DiffPiece[] } & ViewerLook) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const toggle = (newStart: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(newStart)) next.add(newStart);
      return next;
    });
  // With long lines scrolling, the frame scrolls the pieces sideways as one: they share the widest line's width and
  // don't scroll themselves (Pierre's overflow override), while gutters and strips stay at the frame's left edge.
  const scroll = look.overflow === "scroll";
  return (
    <div className={scroll ? "@container" : undefined}>
      <div className={scroll ? "w-max min-w-full [--diffs-overflow-override:clip]" : undefined}>
        {pieces.map((piece, index) =>
          piece.kind === "hunk" ? (
            <Viewer key={`hunk${index}`} patch={piece.patch} {...look} />
          ) : (
            <GapPiece key={`gap${piece.newStart}`} gap={piece} open={open.has(piece.newStart)} onToggle={() => toggle(piece.newStart)} {...look} />
          ),
        )}
      </div>
    </div>
  );
}

function GapPiece({ gap, open, onToggle, ...look }: { gap: Gap; open: boolean; onToggle: () => void } & ViewerLook) {
  const label = `${open ? "Hide" : "Show"} ${gap.count} unmodified ${gap.count === 1 ? "line" : "lines"}`;
  return (
    <section>
      <div className={cn("px-1.5 py-0.5", look.overflow === "scroll" && "sticky left-0 w-[100cqi]", open && "sticky top-0 z-10 bg-background")}>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex h-7 w-full items-center rounded-md bg-surface-recessed font-sans text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex w-8 shrink-0 items-center justify-center">
            <Icon name={open ? "ChevronUp" : "ChevronDown"} aria-hidden className="size-3.5" />
          </span>
          <span className="truncate">{label}</span>
        </button>
      </div>
      {open ? <Viewer patch={gap.patch} {...look} /> : null}
    </section>
  );
}

function Viewer({ patch, overflow, numberWidth }: { patch: string } & ViewerLook): ReactNode {
  const codeTheme = useCodeTheme();
  return (
    <PatchDiff
      patch={patch}
      options={{ diffStyle: "unified", hunkSeparators: "simple", disableFileHeader: true, overflow, theme: codeTheme.name, themeType: codeTheme.mode }}
      style={{ "--diffs-font-size": "12px", "--diffs-line-height": "18px", "--diffs-gap-block": "0px", "--diffs-min-number-column-width": numberWidth } as CSSProperties}
    />
  );
}

// A diff drawn piece by piece, so each stretch of unchanged lines it leaves
// out sits behind a strip that opens and folds it in place. Each piece is its
// own viewer from BB's own copy of @pierre/diffs, so a diff drawn here shows
// the user's code theme but not BB's line selection.
import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { type CodeOverflowMode, experimental_Diff as HostDiff, experimental_useCodeTheme as useCodeTheme } from "@get-bb/plugin-sdk/app";
import { PatchDiff } from "@pierre/diffs/react";
import { Icon } from "@/components/ui/icon";
import { type DiffPiece, diffPieces } from "../../core/diff-pieces";
import type { FileVersions } from "../../core/patch-versions";

type Gap = Extract<DiffPiece, { kind: "gap" }>;

/** `patch` with its unmodified lines behind strips when both versions of the file are known; BB's own viewer otherwise. */
export function PatchBody({ patch, path, versions, overflow }: { patch: string; path: string; versions: FileVersions | null; overflow: CodeOverflowMode }) {
  const pieces = useMemo(() => (versions === null ? null : diffPieces(patch, versions)), [patch, versions]);
  if (pieces === null) return <HostDiff patch={patch} path={path} overflow={overflow} />;
  return <Pieces key={patch} pieces={pieces} overflow={overflow} />;
}

function Pieces({ pieces, overflow }: { pieces: readonly DiffPiece[]; overflow: CodeOverflowMode }) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const toggle = (newStart: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(newStart)) next.add(newStart);
      return next;
    });
  return (
    <>
      {pieces.map((piece, index) =>
        piece.kind === "hunk" ? (
          <Viewer key={`hunk${index}`} patch={piece.patch} overflow={overflow} />
        ) : (
          <GapPiece key={`gap${piece.newStart}`} gap={piece} open={open.has(piece.newStart)} onToggle={() => toggle(piece.newStart)} overflow={overflow} />
        ),
      )}
    </>
  );
}

function GapPiece({ gap, open, onToggle, overflow }: { gap: Gap; open: boolean; onToggle: () => void; overflow: CodeOverflowMode }) {
  const label = `${open ? "Hide" : "Show"} ${gap.count} unmodified ${gap.count === 1 ? "line" : "lines"}`;
  return (
    <section>
      <div className={open ? "sticky top-0 z-10 bg-background px-1.5 py-0.5" : "px-1.5 py-0.5"}>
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
      {open ? <Viewer patch={gap.patch} overflow={overflow} /> : null}
    </section>
  );
}

function Viewer({ patch, overflow }: { patch: string; overflow: CodeOverflowMode }): ReactNode {
  const codeTheme = useCodeTheme();
  return (
    <PatchDiff
      patch={patch}
      options={{ diffStyle: "unified", hunkSeparators: "simple", disableFileHeader: true, overflow, theme: codeTheme.name, themeType: codeTheme.mode }}
      style={{ "--diffs-font-size": "12px", "--diffs-line-height": "18px", "--diffs-gap-block": "0px" } as CSSProperties}
    />
  );
}

// The two versions of a file a patch changes, rebuilt from the file as it is
// now, so BB's diff viewer can open the lines the patch leaves out.
import { applyPatch, parsePatch, reversePatch } from "diff";

/** One complete version of a file, as BB's diff viewer takes it. */
export interface FileVersion {
  readonly path: string;
  readonly content: string;
}

/** Both versions of the file a patch changes. */
export interface FileVersions {
  readonly old: FileVersion;
  readonly new: FileVersion;
}

/** A name from a patch header without its `a/` or `b/` prefix; undefined when it names no file. */
function headerName(name: string | undefined): string | undefined {
  if (name === undefined || name === "/dev/null") return undefined;
  return name.replace(/^[ab]\//, "");
}

/**
 * Both versions of the one file `patch` changes, from `current`: the file's
 * text now, which is either the version after the patch (tried first) or the
 * one before it. Null when the patch isn't a one-file patch, or `current`
 * is neither version.
 */
export function patchVersions(patch: string, path: string, current: string): FileVersions | null {
  let files: ReturnType<typeof parsePatch>;
  try {
    files = parsePatch(patch);
  } catch {
    return null;
  }
  if (files.length !== 1) return null;
  const file = files[0]!;
  const oldName = headerName(file.oldFileName);
  const newName = headerName(file.newFileName);
  const oldPath = oldName ?? newName ?? path;
  const newPath = newName ?? oldName ?? path;
  const before = applyPatch(current, reversePatch(file));
  if (before !== false) return { old: { path: oldPath, content: before }, new: { path: newPath, content: current } };
  const after = applyPatch(current, file);
  return after === false ? null : { old: { path: oldPath, content: current }, new: { path: newPath, content: after } };
}

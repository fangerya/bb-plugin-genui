import { describe, expect, it } from "vitest";
import { patchVersions } from "./patch-versions";

const BEFORE = ["import { a } from \"./a\";", "", "export function total(items: number[]) {", "  let sum = 0;", "  for (const item of items) sum += item;", "  return sum;", "}", "", "export function label(n: number) {", "  return `n=${n}`;", "}", ""].join("\n");
const AFTER = BEFORE.replace("  let sum = 0;\n  for (const item of items) sum += item;\n  return sum;", "  return items.reduce((sum, item) => sum + item, 0);");

const HUNK = ["@@ -2,7 +2,5 @@", " ", " export function total(items: number[]) {", "-  let sum = 0;", "-  for (const item of items) sum += item;", "-  return sum;", "+  return items.reduce((sum, item) => sum + item, 0);", " }", " ", ""].join("\n");
const patch = (head: string) => head + HUNK;
const HEADED = patch("--- a/src/total.ts\n+++ b/src/total.ts\n");

describe("patchVersions", () => {
  it("rebuilds the other version from the file before the change", () => {
    const versions = patchVersions(HEADED, "x.ts", BEFORE);
    expect(versions).toEqual({ old: { path: "src/total.ts", content: BEFORE }, new: { path: "src/total.ts", content: AFTER } });
  });

  it("rebuilds the other version from the file after the change", () => {
    const versions = patchVersions(HEADED, "x.ts", AFTER);
    expect(versions).toEqual({ old: { path: "src/total.ts", content: BEFORE }, new: { path: "src/total.ts", content: AFTER } });
  });

  it("is null when the file is neither version", () => {
    expect(patchVersions(HEADED, "x.ts", "something else entirely\nacross\nlines\n")).toBeNull();
  });

  it("is null for a patch that does not parse", () => {
    expect(patchVersions("@@ -1,9 +1,9 @@\n only\n", "x.ts", AFTER)).toBeNull();
  });

  it("is null for a patch of two files", () => {
    const two = HEADED + "--- a/other.ts\n+++ b/other.ts\n@@ -1,2 +1,2 @@\n-one\n+uno\n two\n";
    expect(patchVersions(two, "x.ts", AFTER)).toBeNull();
  });

  it("names a bare hunk's file from the path given", () => {
    const versions = patchVersions(HUNK, "src/total.ts", AFTER);
    expect(versions?.old).toEqual({ path: "src/total.ts", content: BEFORE });
    expect(versions?.new).toEqual({ path: "src/total.ts", content: AFTER });
  });

  it("keeps both names of a rename", () => {
    const versions = patchVersions(patch("--- a/old.ts\n+++ b/new.ts\n"), "x.ts", AFTER);
    expect(versions?.old.path).toBe("old.ts");
    expect(versions?.new.path).toBe("new.ts");
  });

  it("rebuilds an added file as empty before", () => {
    const text = "line one\nline two\nline three\n";
    const added = "--- /dev/null\n+++ b/src/new.ts\n@@ -0,0 +1,3 @@\n+line one\n+line two\n+line three\n";
    const versions = patchVersions(added, "x.ts", text);
    expect(versions).toEqual({ old: { path: "src/new.ts", content: "" }, new: { path: "src/new.ts", content: text } });
  });
});

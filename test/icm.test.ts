import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, ".."), stages = join(root, "icm/stages");
const read = (path: string) => readFileSync(join(root, path), "utf8");

for (const stage of readdirSync(stages)) test(`icm stage ${stage} has a complete contract`, () => {
  const text = readFileSync(join(stages, stage, "CONTEXT.md"), "utf8");
  for (const h of ["Inputs", "Process", "Checkpoints", "Outputs"]) assert.ok(text.includes(`\n## ${h}\n`), `missing ${h}`);
  assert.ok(text.split("\n").length <= 80, "a contract stays under 80 lines");
  assert.ok(read("icm/CONTEXT.md").includes(`stages/${stage}/`), "not in the routing table");

  // The contracts point to the method instead of repeating it, so a renamed section must fail here.
  const section = /`docs\/agents\/planning-assistant\.md` \| ([^|]+) \|/.exec(text)?.[1];
  assert.ok(section && read("docs/agents/planning-assistant.md").includes(`\n## ${section}\n`), `no section "${section}"`);

  for (const [, path] of text.matchAll(/`((?:docs|examples|icm)\/[^`]+)`/g)) {
    const fixed = path.split("<run>")[0];
    assert.ok(existsSync(join(root, fixed)), `${fixed} does not exist`);
  }
});

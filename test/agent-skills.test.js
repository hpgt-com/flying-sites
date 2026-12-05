// Tester for skillene til kodeagentene (.agents/skills/, se AGENTS.md). Kjør med `npm test`.
// Skillene skrives én gang i .agents/skills/ (Codex og Copilot). Claude Code leser .claude/skills/, der hver skill
// bare er en henvisning med samme navn og beskrivelse.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as yaml from "js-yaml";

const root = new URL("../", import.meta.url);
const dirs = (rel) => fs.readdirSync(new URL(rel, root), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
function frontMatter(rel) {
  const text = fs.readFileSync(new URL(rel, root), "utf8");
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, `${rel} mangler front matter`);
  return { data: yaml.load(m[1]), body: text.slice(m[0].length) };
}

test("hver skill har gyldig navn og beskrivelse", () => {
  for (const name of dirs(".agents/skills/")) {
    const { data } = frontMatter(`.agents/skills/${name}/SKILL.md`);
    assert.equal(data.name, name, `navnet i .agents/skills/${name}/SKILL.md må være mappenavnet`);
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(typeof data.description === "string" && data.description.length > 20 && data.description.length <= 1024);
  }
});

test("hver skill har en henvisning i .claude/skills med samme navn og beskrivelse", () => {
  assert.deepEqual(dirs(".claude/skills/"), dirs(".agents/skills/"));
  for (const name of dirs(".agents/skills/")) {
    const shared = frontMatter(`.agents/skills/${name}/SKILL.md`).data;
    const claude = frontMatter(`.claude/skills/${name}/SKILL.md`);
    assert.deepEqual(claude.data, shared, `.claude/skills/${name}/SKILL.md er ikke i takt med .agents/skills/${name}/SKILL.md`);
    assert.ok(claude.body.includes(`.agents/skills/${name}/SKILL.md`));
  }
});

test("skillene er nevnt i AGENTS.md", () => {
  const agents = fs.readFileSync(new URL("AGENTS.md", root), "utf8");
  for (const name of dirs(".agents/skills/")) assert.ok(agents.includes(`.agents/skills/${name}/`), `${name} mangler i AGENTS.md`);
});

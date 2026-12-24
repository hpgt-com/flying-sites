// Sjekken «proposal-approval» (.github/workflows/approval.yml): skriptet i arbeidsflyten kjørt mot et liksom-API.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import * as yaml from "js-yaml";

const workflow = (name) => yaml.load(readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), "utf8"));
const step = workflow("approval.yml").jobs["proposal-approval"].steps[0];
const REPO = "hpgt-com/flying-sites";
const user = (login) => ({ login, type: "User" });
const bot = (login) => ({ login: `${login}[bot]`, type: "Bot" });
const EDITOR = bot("hpgt-flying-sites-editor");
const push = (after, actor) => ({ after, actor });
const review = (login, state, commit_id, type = "User") => ({ user: { login, type }, state, commit_id });

// activity: nyeste først, som i API-et. Gir { ok, out }.
async function check({ author, activity = [], reviews = [], roles = { kari: "admin", ola: "read" }, repo = REPO, head = activity[0]?.after ?? "a", pageSize = 100 }) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    requests.push(url);
    const p = url.pathname.replace(`/repos/${REPO}`, "");
    const page = Number(url.searchParams.get("page") ?? 1);
    let body;
    if (p === "/activity") body = activity;
    else if (p === "/pulls/7/reviews") body = reviews;
    else body = { permission: roles[p.split("/")[2]] ?? "none" };
    if (Array.isArray(body)) {
      if (body.length > page * pageSize) {
        url.searchParams.set("page", page + 1);
        res.setHeader("link", `<http://127.0.0.1:${server.address().port}${url.pathname}${url.search}>; rel="next"`);
      }
      body = body.slice((page - 1) * pageSize, page * pageSize);
    }
    res.end(JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const dir = mkdtempSync(path.join(os.tmpdir(), "approval-"));
  try {
    writeFileSync(path.join(dir, "event.json"), JSON.stringify({ pull_request: { number: 7, user: author, head: { sha: head, ref: "rediger/x", repo: { full_name: repo } } } }));
    writeFileSync(path.join(dir, "script"), step.run);
    const env = { PATH: process.env.PATH, GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, GITHUB_REPOSITORY: REPO,
      GITHUB_EVENT_PATH: path.join(dir, "event.json"), GH_TOKEN: "t", TRUSTED_APPS: step.env.TRUSTED_APPS, WAIT_MS: "1" };
    const result = await new Promise((resolve) => {
      execFile(process.execPath, [path.join(dir, "script")], { env }, (err, stdout, stderr) => resolve({ ok: !err, out: stdout + stderr }));
    });
    return { ...result, requests };
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("personer og klubbens automatisering trenger ingen godkjenning", async () => {
  for (const who of [user("kari"), bot("dependabot"), bot("hpgt-automation")]) {
    const r = await check({ author: who, activity: [push("a", who)] });
    assert.ok(r.ok, `${who.login}: ${r.out}`);
  }
});

test("et forslag fra redigeringsappen er rødt til en vedlikeholder har godkjent", async () => {
  const proposal = { author: EDITOR, activity: [push("a", EDITOR)] };
  const red = await check(proposal);
  assert.ok(!red.ok);
  assert.match(red.out, /hpgt-flying-sites-editor\[bot\] og må godkjennes/);
  assert.ok((await check({ ...proposal, reviews: [review("kari", "APPROVED", "a")] })).ok);
});

test("andre apper, også kodeagenter, trenger godkjenning", async () => {
  for (const app of ["claude", "chatgpt-codex-connector", "cursor", "github-actions"]) {
    assert.ok(!(await check({ author: bot(app), activity: [push("a", bot(app))] })).ok, app);
  }
});

test("bare en gjeldende godkjenning fra en person med skrivetilgang teller", async () => {
  const no = async (reviews) => assert.ok(!(await check({ author: EDITOR, activity: [push("a", EDITOR)], reviews })).ok, JSON.stringify(reviews));
  await no([review("ola", "APPROVED", "a")]); // bare lesetilgang
  await no([review("ukjent", "APPROVED", "a")]);
  await no([review("claude[bot]", "APPROVED", "a", "Bot")]);
  await no([review("kari", "COMMENTED", "a")]);
  await no([review("kari", "DISMISSED", "a")]);
  await no([review("kari", "APPROVED", "a"), review("kari", "CHANGES_REQUESTED", "a")]);
  assert.ok((await check({ author: EDITOR, activity: [push("a", EDITOR)], reviews: [review("kari", "APPROVED", "a"), review("kari", "COMMENTED", "a")] })).ok);
});

test("en ny push fra appen etter godkjenningen må godkjennes på nytt", async () => {
  const activity = [push("b", EDITOR), push("a", EDITOR)];
  assert.ok(!(await check({ author: EDITOR, activity, reviews: [review("kari", "APPROVED", "a")] })).ok);
  assert.ok((await check({ author: EDITOR, activity, reviews: [review("kari", "APPROVED", "b")] })).ok);
});

test("«Update branch» fra en person beholder godkjenningen", async () => {
  const r = await check({ author: EDITOR, activity: [push("b", user("kari")), push("a", EDITOR)], reviews: [review("kari", "APPROVED", "a")] });
  assert.ok(r.ok, r.out);
});

test("en app som pusher til grenen til andre, stoppes", async () => {
  for (const author of [user("kari"), bot("dependabot")]) {
    assert.ok(!(await check({ author, activity: [push("b", EDITOR), push("a", author)] })).ok, author.login);
    assert.ok(!(await check({ author, activity: [push("c", author), push("b", EDITOR), push("a", author)] })).ok, "også under en senere push");
  }
});

test("alle sidene av aktivitetsloggen leses, og en push som mangler i den, gir rødt", async () => {
  const kari = user("kari");
  const long = await check({ author: kari, pageSize: 2, activity: [push("d", kari), push("c", kari), push("b", kari), push("a", EDITOR)] });
  assert.ok(!long.ok);
  const missing = await check({ author: kari, head: "x", activity: [push("a", kari)] });
  assert.ok(!missing.ok);
  assert.match(missing.out, /aktivitetsloggen/);
  assert.equal(missing.requests[0].searchParams.get("ref"), "refs/heads/rediger/x");
});

test("en fork fra en person trenger ikke aktivitetsloggen", async () => {
  const r = await check({ author: user("gjest"), repo: "gjest/flying-sites" });
  assert.ok(r.ok, r.out);
  assert.equal(r.requests.length, 0);
});

test("den påkrevde sjekken finnes bare i approval.yml, og kjøringen på nytt har et annet navn", () => {
  assert.deepEqual(Object.keys(workflow("approval.yml").on), ["pull_request"]);
  assert.ok(!("proposal-approval" in workflow("approval-rerun.yml").jobs));
});

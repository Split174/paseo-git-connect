import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "git-connect-test-"));
process.env.PASEO_HOME = path.join(tmp, "paseo home");
process.env.HOME = tmp;
const bin = path.join(tmp, "bin");
await fs.mkdir(bin);
async function command(name: string, script: string) { const p = path.join(bin, name); await fs.writeFile(p, `#!/bin/sh\nset -eu\n${script}\n`, { mode: 0o755 }); }
await command("ssh-keygen", `if [ "$1" = "-lf" ]; then echo '256 SHA256:fixture github.com (ED25519)'; else while [ "$1" != "-f" ]; do shift; done; printf private > "$2"; printf 'ssh-ed25519 PUBLIC test\\n' > "$2.pub"; fi`);
await command("ssh-keyscan", `echo 'github.com ssh-ed25519 AAAATEST'`);
await command("git", `printf '%s\\n' "$*" >> '${tmp}/git.log'`);
process.env.PATH = `${bin}:${process.env.PATH}`;
const { parseRemote, prepare, list, connect } = await import("../server/repositories");

test("remote validation rejects shell, option, alternate host and path attacks", () => {
  assert.equal(parseRemote("ssh://git@gitlab.com/group/sub/repo.git").url, "git@gitlab.com:group/sub/repo.git");
  for (const bad of ["git@evil.com:a/b", "git@github.com:a/../b", "git@github.com:a/-b", "git@github.com:a/b;whoami", "--upload-pack=x", "https://github.com/a/b"]) assert.throws(() => parseRemote(bad), bad);
});
test("prepare, verify fingerprint, clone, and retry registration", async () => {
  const d = await prepare({ url: "git@github.com:owner/repo.git" });
  assert.match(d.publicKey, /^ssh-ed25519 PUBLIC/);
  assert.equal((await list()).items.length, 1);
  let calls = 0;
  const paseo = { workspaces: { open: async (p: string) => { assert.equal(p, d.path); calls++; if (calls === 1) throw Error("registration unavailable"); } } };
  await assert.rejects(connect({ id: d.id, fingerprint: "wrong" }, { paseo }), /fingerprint/);
  await assert.rejects(connect({ id: d.id, fingerprint: d.fingerprint }, { paseo }), /registration unavailable/);
  assert.equal((await list()).items[0].status, "connected");
  assert.equal((await connect({ id: d.id, fingerprint: d.fingerprint }, { paseo })).status, "connected");
  const gitlog = await fs.readFile(path.join(tmp, "git.log"), "utf8");
  assert.equal(gitlog.split("\n").filter(l => l.includes("clone")).length, 1);
  assert.match(gitlog, /StrictHostKeyChecking=yes/);
  assert.match(gitlog, /IdentitiesOnly=yes/);
  assert.match(gitlog, /core.sshCommand/);
  assert.equal((await fs.stat(path.join(process.env.PASEO_HOME!, "git-connect", d.id))).mode & 0o777, 0o700);
});
test.after(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

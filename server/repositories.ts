import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import * as fs from "node:fs/promises";

const exec = promisify(execFileCallback);
const root = path.join(process.env.PASEO_HOME || path.join(homedir(), ".paseo"), "git-connect");
type Draft = { id: string; url: string; path: string; publicKey: string; fingerprint: string; status: "pending" | "connected" };

// Restrict both the remote and path to avoid SSH/Git option or shell injection.
export function parseRemote(value: string) {
  const match = /^(?:git@(github\.com|gitlab\.com):|ssh:\/\/git@(github\.com|gitlab\.com)\/)([A-Za-z0-9_][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*)+)$/i.exec(value.trim());
  if (!match) throw new Error("Use an SSH URL such as git@github.com:owner/repository.git (GitHub or GitLab only). Subgroups are supported.");
  const host = (match[1] || match[2]).toLowerCase();
  const repo = match[3];
  if (repo.split("/").some((part) => part === "." || part === "..")) throw new Error("Invalid repository path.");
  return { host, url: `git@${host}:${repo}` };
}
const dir = (id: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) throw new Error("Invalid ID");
  return path.join(root, id);
};
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
async function read(id: string): Promise<Draft> { return JSON.parse(await fs.readFile(path.join(dir(id), "draft.json"), "utf8")); }
async function save(d: Draft) { await fs.writeFile(path.join(dir(d.id), "draft.json"), JSON.stringify(d), { mode: 0o600 }); }

export async function list() {
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const entries = await fs.readdir(root, { withFileTypes: true });
  const drafts = await Promise.all(entries.filter(e => e.isDirectory()).map(async e => { try { return await read(e.name); } catch { return null; } }));
  return { items: drafts.filter((d): d is Draft => d !== null) };
}
export async function prepare({ url }: { url: string }): Promise<Draft> {
  const remote = parseRemote(url);
  const id = randomUUID();
  const folder = dir(id);
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  try {
    await exec("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", `paseo-${id}`, "-f", path.join(folder, "identity")], { timeout: 15000 });
    const publicKey = (await fs.readFile(path.join(folder, "identity.pub"), "utf8")).trim();
    const scan = await exec("ssh-keyscan", ["-T", "10", "-t", "ed25519", remote.host], { timeout: 15000, maxBuffer: 100000 });
    const lines = scan.stdout.split("\n").filter(line => line.startsWith(`${remote.host} ssh-ed25519 `));
    if (lines.length !== 1) throw new Error("Could not obtain a unique Ed25519 host key. Try again.");
    const hostKey = path.join(folder, "known_hosts.pending");
    await fs.writeFile(hostKey, lines[0] + "\n", { mode: 0o600 });
    const fingerprint = (await exec("ssh-keygen", ["-lf", hostKey, "-E", "sha256"], { timeout: 10000 })).stdout.trim();
    const d: Draft = { id, url: remote.url, path: path.join(homedir(), "paseo-repositories", id), publicKey, fingerprint, status: "pending" };
    await save(d);
    return d;
  } catch (error) { await fs.rm(folder, { recursive: true, force: true }); throw error; }
}
const active = new Set<string>();
export async function connect({ id, fingerprint }: { id: string; fingerprint: string }, { paseo }: { paseo: { workspaces: { open: (path: string) => Promise<unknown> } } }): Promise<Draft> {
  if (active.has(id)) throw new Error("Connection already in progress.");
  active.add(id);
  try {
    const d = await read(id);
    if (fingerprint !== d.fingerprint) throw new Error("Host fingerprint changed. Review it again before connecting.");
    const folder = dir(id);
    const knownHosts = path.join(folder, "known_hosts");
    if (d.status === "pending") {
      await fs.copyFile(path.join(folder, "known_hosts.pending"), knownHosts);
      const command = ["ssh", "-F", "/dev/null", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", `UserKnownHostsFile=${knownHosts}`, "-o", "GlobalKnownHostsFile=/dev/null", "-o", "IdentitiesOnly=yes", "-i", path.join(folder, "identity")].map(q).join(" ");
      await fs.mkdir(path.dirname(d.path), { recursive: true, mode: 0o700 });
      // Reserve the destination atomically; never remove a pre-existing directory.
      await fs.mkdir(d.path, { mode: 0o700 });
      try {
        await exec("git", ["-c", `core.sshCommand=${command}`, "clone", "--", d.url, d.path], { timeout: 120000, maxBuffer: 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
        await exec("git", ["-C", d.path, "config", "--local", "core.sshCommand", command], { timeout: 10000 });
      } catch (error) { await fs.rm(d.path, { recursive: true, force: true }); throw error; }
      d.status = "connected";
      await save(d);
    }
    // Opening the checkout creates a workspace and registers the project. Retry is safe after a registration error.
    await paseo.workspaces.open(d.path);
    return d;
  } finally { active.delete(id); }
}

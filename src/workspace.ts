// One folder of planning text, opened to an assistant. Edits collect in proposals; accepting one is the only way to change a file.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseBrief } from "./brief.ts";
import type { SourceFile } from "./compile.ts";
import { diffPlans, type PlanDiff } from "./diff.ts";
import { parseHistory } from "./history.ts";
import type { Diag } from "./parse.ts";
import { parseSim } from "./simulate.ts";
import { parseSlots } from "./slots.ts";
import { parseTrace } from "./trace.ts";

export const PRIVATE_DIR = ".pbt"; // proposals and generated reports; plan readers skip dot folders
const EDITABLE = /\.(pbt|brief|past|slots|sim|trace)$/;
const READABLE = /\.(pbt|brief|past|slots|sim|trace|csv|md)$/;
export const SHEETS = /\.xlsx$/i; // only for importing hours
const MAX_BYTES = 2_000_000;

export type Edit = { file: string; old_text: string; new_text: string };
type FileChange = { base: string | null; text: string }; // base: hash of the file the edit started from, null when it did not exist
type Stored = { id: string; title: string; plan?: string; created: string; status: "open" | "accepted"; approval?: string; files: Record<string, FileChange> };
export type ProposalView = { id: string; title: string; plan?: string; files: { file: string; created: boolean; removed: string[]; added: string[] }[]; planDiff?: PlanDiff; faults: Diag[] };

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const lf = (text: string) => text.replace(/\r\n/g, "\n");

export class Workspace {
  readonly root: string;

  constructor(folder: string) {
    if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new Error(`not a folder: ${folder}`);
    this.root = realpathSync(resolve(folder));
  }

  /** Absolute path inside the workspace. Links that lead outside are refused, also for files that do not exist yet. */
  private at(path: string): string {
    const full = resolve(this.root, path.replace(/\\/g, "/"));
    let real = full;
    while (!existsSync(real)) real = dirname(real);
    for (const p of [full, realpathSync(real)]) {
      const rel = relative(this.root, p);
      if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) throw new Error(`${path} is outside the workspace`);
    }
    return full;
  }
  /** One spelling per file, with forward slashes. Dot folders are private. */
  name(path: string): string {
    const rel = relative(this.root, this.at(path)).split(sep).join("/");
    if (rel.split("/").some((p) => p.startsWith(".") || p === "node_modules")) throw new Error(`${path} is not a planning file`);
    return rel;
  }

  files(dir = "", kind = READABLE): string[] {
    const start = this.name(dir);
    if (!existsSync(this.at(start)) || !statSync(this.at(start)).isDirectory()) throw new Error(`no folder ${dir}; pbt_list shows what is there`);
    const walk = (d: string): string[] => readdirSync(this.at(d), { withFileTypes: true }).flatMap((e) => {
      const p = d ? `${d}/${e.name}` : e.name;
      if (e.name.startsWith(".") || e.name === "node_modules") return [];
      return e.isDirectory() ? walk(p) : e.isFile() && kind.test(e.name) && !e.name.startsWith("~$") ? [p] : [];
    });
    return walk(start).sort();
  }

  exists(path: string, proposal?: string): boolean {
    const name = this.name(path);
    return existsSync(this.at(name)) || (!!proposal && Object.keys(this.load(proposal).files).some((f) => f === name || f.startsWith(`${name}/`)));
  }

  read(path: string, proposal?: string): string {
    const name = this.name(path);
    if (!READABLE.test(name)) throw new Error(`${path} is not a planning file`);
    const changed = proposal ? this.load(proposal).files[name] : undefined;
    if (changed) return changed.text;
    const full = this.at(name);
    if (!existsSync(full) || !statSync(full).isFile()) throw new Error(`no file ${path}; pbt_list shows what is there`);
    if (statSync(full).size > MAX_BYTES) throw new Error(`${path} is too large`);
    return readFileSync(full, "utf8");
  }

  readSheet(path: string): Uint8Array {
    const name = this.name(path), full = this.at(name);
    if (!SHEETS.test(name) || !existsSync(full) || !statSync(full).isFile()) throw new Error(`no spreadsheet ${path}; pbt_list shows what is there`);
    if (statSync(full).size > MAX_BYTES) throw new Error(`${path} is too large`);
    return readFileSync(full);
  }

  /** Plan files under a folder, as they are or as a proposal would leave them. Paths are relative to the plan, as in the CLI. */
  plan(dir: string, proposal?: string): SourceFile[] {
    const base = this.name(dir), prefix = base ? `${base}/` : "";
    const names = new Set(existsSync(this.at(base)) ? this.files(base) : []);
    if (proposal) for (const f of Object.keys(this.load(proposal).files)) if (f.startsWith(prefix)) names.add(f);
    const files = [...names].filter((f) => f.endsWith(".pbt")).sort().map((f) => ({ path: f.slice(prefix.length), text: this.read(f, proposal) }));
    if (!files.length) throw new Error(`no .pbt files under ${dir || "the workspace"}; pbt_list shows the plans`);
    return files;
  }

  /** For commands that only create files, such as a new draft or a timesheet import. */
  write(path: string, text: string): void {
    const full = this.at(this.name(path));
    mkdirSync(dirname(full), { recursive: true });
    this.replace(full, text);
  }
  writePrivate(name: string, text: string): string {
    const full = this.at(join(PRIVATE_DIR, name));
    mkdirSync(dirname(full), { recursive: true });
    this.replace(full, text);
    return full;
  }
  private replace(full: string, text: string): void { // never leaves a half-written file
    const temp = `${full}.${randomBytes(4).toString("hex")}.tmp`;
    writeFileSync(temp, text);
    renameSync(temp, full);
  }

  private folder(id: string): string {
    if (!/^p-[0-9a-f]{8}$/.test(id)) throw new Error(`no proposal ${id}`);
    return this.at(join(PRIVATE_DIR, "proposals", id));
  }
  private load(id: string): Stored {
    const file = join(this.folder(id), "proposal.json");
    if (!existsSync(file)) throw new Error(`no proposal ${id}; pbt_list shows the open ones`);
    return JSON.parse(readFileSync(file, "utf8"));
  }
  private save(p: Stored): void { this.writePrivate(`proposals/${p.id}/proposal.json`, JSON.stringify(p, null, 2)); }
  private open(id: string): Stored {
    const p = this.load(id);
    if (p.status !== "open") throw new Error(`proposal ${id} was already accepted; start a new one`);
    return p;
  }
  proposals(): { id: string; title: string; plan?: string }[] {
    const dir = this.at(join(PRIVATE_DIR, "proposals"));
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((id) => /^p-[0-9a-f]{8}$/.test(id) && existsSync(join(dir, id, "proposal.json"))).map((id) => this.load(id))
      .filter((p) => p.status === "open").sort((a, b) => a.created.localeCompare(b.created)).map(({ id, title, plan }) => ({ id, title, plan }));
  }

  /** Start a proposal, or add edits to one. All edits apply or none do. */
  propose(input: { proposal?: string; title?: string; plan?: string; edits: Edit[] }): ProposalView {
    let p: Stored;
    if (input.proposal) p = this.open(input.proposal);
    else {
      if (!input.title) throw new Error("a new proposal needs a title that says what changes and why");
      p = { id: `p-${randomBytes(4).toString("hex")}`, title: input.title, created: new Date().toISOString(), status: "open", files: {} };
    }
    if (input.plan !== undefined) {
      const plan = this.name(input.plan);
      if (p.plan !== undefined && p.plan !== plan) throw new Error(`proposal ${p.id} belongs to plan ${p.plan || "."}`);
      p.plan = plan;
    }
    input.edits.forEach((e, i) => {
      const where = `edit ${i + 1}, ${e.file}`, name = this.name(e.file);
      if (!EDITABLE.test(name)) throw new Error(`${where}: only .pbt, .brief, .past, .slots, .sim and .trace files can be edited; hours come from pbt_import_hours`);
      if (name.endsWith(".pbt") && (p.plan === undefined || (p.plan && !name.startsWith(`${p.plan}/`)))) throw new Error(`${where}: give the plan folder that holds this file`);
      const there = name in p.files || existsSync(this.at(name));
      if (!e.old_text) {
        if (there) throw new Error(`${where}: the file exists, so old_text must quote the text to replace`);
        p.files[name] = { base: null, text: lf(e.new_text) };
        return;
      }
      if (!there) throw new Error(`${where}: no such file; leave old_text empty to create it`);
      const raw = name in p.files ? p.files[name].text : this.read(name), base = name in p.files ? p.files[name].base : hash(raw);
      const text = lf(raw), old = lf(e.old_text), found = text.split(old).length - 1;
      if (found !== 1) throw new Error(`${where}: old_text occurs ${found} times; quote text that occurs exactly once`);
      const next = text.replace(old, () => lf(e.new_text));
      p.files[name] = { base, text: raw.includes("\r\n") ? next.replace(/\n/g, "\r\n") : next };
    });
    this.save(p);
    return this.view(p.id);
  }

  view(id: string): ProposalView {
    const p = this.open(id), faults: Diag[] = [];
    const files = Object.entries(p.files).map(([file, f]) => {
      const before = existsSync(this.at(file)) ? lf(this.read(file)).split("\n") : [], after = lf(f.text).split("\n");
      const minus = (a: string[], b: string[]) => { const left = [...b]; return a.filter((l) => { const i = left.indexOf(l); if (i >= 0) left.splice(i, 1); return i < 0 && l.trim() !== ""; }); };
      if (file.endsWith(".brief")) faults.push(...parseBrief(f.text, file).diagnostics);
      if (file.endsWith(".past")) faults.push(...parseHistory([{ path: file, text: f.text }]).diagnostics);
      if (file.endsWith(".sim")) faults.push(...parseSim(f.text, file).diagnostics);
      if (file.endsWith(".trace")) faults.push(...parseTrace(f.text, file).diagnostics);
      if (file.endsWith(".slots")) faults.push(...parseSlots(f.text, file).diagnostics);
      return { file, created: f.base === null, removed: minus(before, after), added: minus(after, before) };
    });
    const touchesPlan = Object.keys(p.files).some((f) => f.endsWith(".pbt"));
    const planDiff = touchesPlan ? diffPlans(this.planOrEmpty(p.plan!), this.plan(p.plan!, id)) : undefined;
    return { id, title: p.title, plan: p.plan, files, planDiff, faults };
  }
  private planOrEmpty(dir: string): SourceFile[] {
    return existsSync(this.at(dir)) && this.files(dir).some((f) => f.endsWith(".pbt")) ? this.plan(dir) : [];
  }

  /** Write a proposal to the real files. Earlier contents are kept beside it, since plan folders are often outside git. */
  accept(id: string, approval: string): { files: string[]; view: ProposalView; backup: string } {
    const p = this.open(id), view = this.view(id);
    if (view.planDiff?.errors || view.faults.some((d) => d.level === "error")) throw new Error(`proposal ${id} adds errors; fix them first (pbt_show_proposal lists them)`);
    const stale = Object.entries(p.files).filter(([file, f]) => (existsSync(this.at(file)) ? hash(readFileSync(this.at(file), "utf8")) : null) !== f.base).map(([file]) => file);
    if (stale.length) throw new Error(`${stale.join(", ")} changed since the proposal was made; read it again and make a new proposal`);
    for (const [file, f] of Object.entries(p.files)) if (f.base !== null) this.writePrivate(`proposals/${id}/before/${file}`, readFileSync(this.at(file), "utf8"));
    for (const [file, f] of Object.entries(p.files)) this.write(file, f.text);
    this.save({ ...p, status: "accepted", approval });
    return { files: Object.keys(p.files), view, backup: `${PRIVATE_DIR}/proposals/${id}/before` };
  }

  discard(id: string): void {
    this.open(id);
    rmSync(this.folder(id), { recursive: true });
  }
}

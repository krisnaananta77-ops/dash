#!/usr/bin/env node
// Daily Progress CLI. Node built-ins plus ../js/store.js only.
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, basename, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import * as S from '../js/store.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DATA = join(ROOT, 'data', 'progress.json');
const DEFAULT_CONFIG_PATH = join(ROOT, 'data', 'config.json');

export const XLSX_VERSION = '0.18.5';
export const XLSX_URL = `https://cdnjs.cloudflare.com/ajax/libs/xlsx/${XLSX_VERSION}/xlsx.full.min.js`;
export const XLSX_SHA512 = 'sha512-r22gChDnGvBylk90+2e/ycr3RVrDi8DIOkIGNhJlKfuyQM4tIRAI062MaV8sfjQKYVGjOBaZBOA87z+IhZE9DA==';
const XLSX_CACHE = join(ROOT, '.cache', 'xlsx.full.min.cjs');

class CliError extends Error {}
const die = (msg) => { throw new CliError(msg); };

const out = (s = '') => process.stdout.write(s + '\n');
const err = (s = '') => process.stderr.write(s + '\n');

// ------------------------------------------------------------ argv

const VALUE_FLAGS = new Set(['--data', '--config', '--now', '--out']);

export function parseGlobals(argv) {
  const flags = { data: null, config: null, now: null, out: null, noGit: false };
  const rest = [];
  let sub = null;
  let i = 0;
  const takeFlags = () => {
    while (i < argv.length) {
      const a = argv[i];
      if (VALUE_FLAGS.has(a)) {
        if (i + 1 >= argv.length) die(`${a} needs a value.`);
        flags[a.slice(2)] = argv[i + 1];
        i += 2;
      } else if (a === '--no-git') { flags.noGit = true; i++; } else break;
    }
  };
  takeFlags();
  if (i < argv.length) { sub = argv[i++]; takeFlags(); }
  while (i < argv.length) rest.push(argv[i++]);
  return { flags, sub, line: rest.join(' ').trim() };
}

// ------------------------------------------------------------ files

export function readJson(path) {
  let text;
  try { text = readFileSync(path, 'utf8'); } catch (e) {
    die(`cannot read "${path}": ${e.code === 'ENOENT' ? 'file not found' : e.message}.`);
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  try { return JSON.parse(text); } catch (e) {
    throw new CliError(`cannot parse "${path}" as JSON (${e.message}).`);
  }
}

export function writeDataSafely(path, data, ctx, label = path) {
  const sorted = { ...data, entries: S.sortEntries(data.entries) };
  const v = S.validateData(sorted, ctx);
  if (!v.ok) {
    die('refusing to write invalid data:\n' + v.errors.map((e) => `${label} ${e.path}: ${e.message}`).join('\n'));
  }
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
  renameSync(tmp, path);
  return sorted;
}

export function gitCommitPush(paths, message, { noGit = false, cwd } = {}) {
  if (noGit) return { committed: false, pushed: false, skipped: true };
  const run = (args, timeout = 60000) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout });
  const msg = (e) => String(e.stderr || e.message || e).trim().split(/\r?\n/).filter(Boolean).slice(-1)[0] || 'unknown error';
  try {
    run(['add', ...paths]);
    run(['commit', '-m', message]);
  } catch (e) {
    die(`git commit failed (${msg(e)}). The data file was written; fix git and commit it manually.`);
  }
  try {
    run(['push'], 30000);
  } catch (e) {
    return { committed: true, pushed: false, warn: `WARN: committed locally but push failed (${msg(e)}). Run: git push` };
  }
  return { committed: true, pushed: true };
}

function reportGit(res, message) {
  if (res.skipped) out('Git skipped (--no-git).');
  else if (res.pushed) out(`Committed and pushed: ${message}`);
  else err(res.warn);
}

function loadContext(flags) {
  const configPath = flags.config || DEFAULT_CONFIG_PATH;
  const config = readJson(configPath);
  const cerrs = S.validateConfig(config);
  if (cerrs.length) die(`config is invalid:\n` + cerrs.map((e) => `${configPath} ${e.path}: ${e.message}`).join('\n'));
  let now;
  if (flags.now) {
    now = S.parseNowOverride(flags.now);
    if (!now) die(`invalid --now "${flags.now}". Use YYYY-MM-DDTHH:mm:ss+07:00.`);
  } else now = S.jakartaNow();
  const dataPath = flags.data || DEFAULT_DATA;
  return { config, now, dataPath, ctx: { config, today: now.date } };
}

function loadData(dataPath) {
  const data = readJson(dataPath);
  if (!data || data.version !== 1 || !Array.isArray(data.entries)) {
    die(`"${dataPath}" is not a progress file: expected {"version":1,"entries":[...]}.`);
  }
  return data;
}

// ------------------------------------------------------------ formatting

const wd = (iso) => S.WEEKDAY_NAMES[S.weekdayIndex(iso)];
const urlSuffix = (e) => (e.output ? ` <${e.output}>` : '');

export function describeEntry(e) {
  if (e.category === 'study') return `${e.subject}${e.topic ? ` - ${e.topic}` : ''}${e.notes ? ` | ${e.notes}` : ''}`;
  if (e.category === 'exercise') return `${e.type}${e.intensity ? ` (${e.intensity})` : ''}${e.notes ? ` | ${e.notes}` : ''}`;
  return `${e.activity}${e.notes ? ` - ${e.notes}` : ''}${urlSuffix(e)}`;
}

const labelOf = (e) => e.subject ?? e.type ?? e.activity;
const pctOf = (v, target) => S.roundHalfUp((100 * v) / target);

export function formatToday(report) {
  const { date, isToday, totals, targets, plan, entries } = report;
  const L = [`${isToday ? 'Today' : 'Day'}  ${wd(date)} ${date}`];
  for (const c of S.CATEGORIES) {
    const pct = pctOf(totals[c], targets[c]);
    const bar = '#'.repeat(Math.min(20, Math.round((pct / 100) * 20)));
    L.push(`${c.padEnd(10)}[${bar.padEnd(20, '.')}] ${String(totals[c]).padStart(3)}/${String(targets[c]).padEnd(3)} min ${String(pct).padStart(3)}%`);
  }
  L.push(`Total: ${totals.total} min`, '');
  const key = S.weekdayKey(date);
  if (!plan.length) L.push(`Plan (${key}): none.`);
  else {
    L.push(`Plan (${key}):`);
    for (const p of plan) {
      L.push(`${p.done ? '[x]' : '[ ]'} ${p.item.category.padEnd(9)} ${(p.item.subject || 'any').padEnd(24)} ${String(p.logged).padStart(3)}/${String(p.item.minutes).padEnd(3)} min`);
    }
    L.push(`Plan: ${plan.filter((p) => p.done).length}/${plan.length} done`);
  }
  L.push('');
  if (!entries.length) L.push('Entries: none yet.');
  else {
    L.push(`Entries (${entries.length}):`);
    for (const e of entries) L.push(`  ${e.createdAt.slice(11, 16)} ${e.category.padEnd(9)}${String(e.minutes).padStart(4)}m  ${describeEntry(e)}`);
  }
  return L.join('\n');
}

export function formatWeek(r) {
  const row = (label, a, b, c, d) => `${label.padEnd(10)}${String(a).padStart(6)}${String(b).padStart(9)}${String(c).padStart(7)}${String(d).padStart(7)}`;
  const L = [`Week ${r.start} .. ${r.end} (Mon-Sun)`, row('', 'study', 'exercise', 'career', 'total')];
  for (const d of r.days) {
    const label = `${wd(d.date)} ${d.date.slice(5)}`;
    if (d.future) L.push(row(label, '-', '-', '-', '-'));
    else L.push(row(label, d.totals.study, d.totals.exercise, d.totals.career, d.totals.total));
  }
  const t = r.totals;
  const g = r.targets;
  L.push(row('Total', t.study, t.exercise, t.career, t.total));
  L.push(row('Target', g.study, g.exercise, g.career, g.total));
  L.push(row('% of tgt', `${r.pct.study}%`, `${r.pct.exercise}%`, `${r.pct.career}%`, `${r.pct.total}%`));
  const c = r.compare;
  const pctText = c.pctText === 'new' ? '(new)' : `(${c.pctText})`;
  const head = c.kind === 'sameDays' ? 'vs last week, same days' : 'vs previous week';
  L.push(`${head} (${c.lastFrom} .. ${c.lastTo}): ${c.lastMinutes} min, ${c.delta >= 0 ? '+' : ''}${c.delta} ${pctText}`);
  L.push(r.topSubject
    ? `Most-studied subject: ${r.topSubject.name} ${r.topSubject.minutes} min (${r.topSubject.pct}% of study)`
    : 'Most-studied subject: none');
  L.push(r.missed.length
    ? `Days missed (nothing logged, Mon..yesterday): ${r.missed.length} (${r.missed.map((d) => `${wd(d)} ${d.slice(5)}`).join(', ')})`
    : 'Days missed: 0');
  return L.join('\n');
}

export function formatStreaks(s, today, which = ['study', 'exercise', 'career', 'all']) {
  const L = [`Streaks as of ${today}`];
  for (const k of which) {
    const x = s[k];
    const note = x.current > 0 && !x.todayLogged ? '  (today not logged yet)' : '';
    L.push(`${k.padEnd(9)} current ${String(x.current).padEnd(3)} longest ${x.longest}${note}`);
  }
  return L.join('\n');
}

function dayReport(entries, date, today, config) {
  const dayEntries = S.sortEntries(entries.filter((e) => e.date === date));
  return {
    date, isToday: date === today, totals: S.dayTotals(entries, date), targets: config.targets,
    plan: S.planStatus(entries, date, config), entries: dayEntries,
  };
}

// ------------------------------------------------------------ commands

function cmdLog(g, { config, now, dataPath, ctx }) {
  const data = loadData(dataPath);
  const res = S.parseLogLine(g.line, config, now);
  if (!res.ok) die(res.error);
  const entry = res.value.entry;
  const ids = new Set(data.entries.map((e) => e.id));
  while (ids.has(entry.id)) entry.id = S.makeId(now.iso);
  const next = writeDataSafely(dataPath, { ...data, entries: [...data.entries, entry] }, ctx);
  const total = S.dayTotals(next.entries, entry.date)[entry.category];
  const target = config.targets[entry.category];
  const day = entry.date === now.date ? 'Today' : entry.date;
  out(`Logged ${entry.category} ${entry.minutes}m: ${describeEntry(entry)} (${entry.date})`);
  out(`  id ${entry.id}`);
  out(`  ${day} ${entry.category}: ${total}/${target} min (${pctOf(total, target)}%)`);
  const message = `log: ${entry.category} ${entry.minutes}m ${labelOf(entry)} ${entry.date}`;
  reportGit(gitCommitPush([basename(dataPath)], message, { noGit: g.flags.noGit, cwd: dirname(resolve(dataPath)) }), message);
}

function cmdToday(g, { config, now, dataPath }) {
  const data = loadData(dataPath);
  const tokens = g.line;
  const opts = S.parseDateOptions(tokens, now.date);
  if (!opts.ok) die(opts.error);
  if (opts.value.rest) die('usage: /today [--yesterday | kemarin | --date YYYY-MM-DD]');
  out(formatToday(dayReport(data.entries, opts.value.date, now.date, config)));
}

function cmdWeek(g, { config, now, dataPath }) {
  const data = loadData(dataPath);
  const arg = g.line.trim();
  let anchor;
  if (arg === '') anchor = now.date;
  else if (arg.toLowerCase() === 'last') anchor = S.addDays(S.weekStart(now.date), -7);
  else if (S.isValidISODate(arg)) anchor = arg;
  else if (/^\S+$/.test(arg) && /^\d{4}-\d{2}-\d{2}$/.test(arg)) die(`invalid date "${arg}". Use a real calendar date as YYYY-MM-DD.`);
  else die('usage: /week [last | YYYY-MM-DD]');
  if (S.weekStart(anchor) > now.date) die(`week of ${anchor} has not started (today is ${now.date}).`);
  out(formatWeek(S.weekReport(data.entries, anchor, now.date, config)));
}

function cmdStreak(g, { now, dataPath }) {
  const data = loadData(dataPath);
  const arg = g.line.trim().toLowerCase();
  const all = ['study', 'exercise', 'career', 'all'];
  if (arg !== '' && !all.includes(arg)) die(`unknown streak "${g.line.trim()}". Use study, exercise, career or all.`);
  out(formatStreaks(S.streaks(data.entries, now.date), now.date, arg === '' ? all : [arg]));
}

function cmdUndo(g, { now, dataPath, ctx }) {
  if (g.line) die('/undo takes no arguments.');
  const data = loadData(dataPath);
  const { data: next, removed } = S.removeLast(data);
  if (!removed) { out('Nothing to undo: the log is empty.'); return; }
  writeDataSafely(dataPath, next, ctx);
  out(`Removed: ${removed.id}  ${removed.date} ${removed.category} ${removed.minutes}m  ${describeEntry(removed)}`);
  const message = `undo: remove ${removed.id}`;
  reportGit(gitCommitPush([basename(dataPath)], message, { noGit: g.flags.noGit, cwd: dirname(resolve(dataPath)) }), message);
}

export async function loadSheetJs() {
  const verify = (buf) => `sha512-${createHash('sha512').update(buf).digest('base64')}` === XLSX_SHA512;
  if (!(existsSync(XLSX_CACHE) && verify(readFileSync(XLSX_CACHE)))) {
    out(`Downloading SheetJS ${XLSX_VERSION} from cdnjs...`);
    let buf;
    try {
      const res = await fetch(XLSX_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buf = Buffer.from(await res.arrayBuffer());
    } catch (e) {
      throw new CliError(`cannot download SheetJS from cdnjs (${e.cause?.code || e.message}).`);
    }
    if (!verify(buf)) throw new CliError('cannot download SheetJS from cdnjs (integrity check failed).');
    mkdirSync(dirname(XLSX_CACHE), { recursive: true });
    writeFileSync(XLSX_CACHE, buf);
  }
  return createRequire(import.meta.url)(XLSX_CACHE);
}

async function cmdExport(g, { config, now, dataPath }) {
  const data = loadData(dataPath);
  const tokens = g.line.split(/\s+/).filter(Boolean);
  let format = 'both';
  let from = null;
  let to = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '--from' || t === '--to') {
      const v = tokens[++i];
      if (!v || v.startsWith('--')) die(`${t} needs a value (YYYY-MM-DD).`);
      if (!S.isValidISODate(v)) die(`invalid date "${v}". Use a real calendar date as YYYY-MM-DD.`);
      if (t === '--from') from = v; else to = v;
    } else if (i === 0 && !t.startsWith('--')) {
      format = t.toLowerCase();
      if (format !== 'xlsx' && format !== 'csv') die(`unknown export format "${t}". Use xlsx or csv.`);
    } else die('usage: /export [xlsx | csv] [--from YYYY-MM-DD] [--to YYYY-MM-DD]');
  }
  const entries = data.entries.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
  if (!entries.length) die('no entries in range.');
  const outDir = g.flags.out || 'exports';
  const absDir = resolve(g.flags.out ? process.cwd() : ROOT, outDir);
  mkdirSync(absDir, { recursive: true });
  const stamp = `${now.date.replace(/-/g, '')}-${now.time.replace(/:/g, '')}`;
  const rel = (ext) => `${outDir.replace(/[\\/]+$/, '')}/progress-${stamp}.${ext}`;
  const abs = (ext) => join(absDir, `progress-${stamp}.${ext}`);
  const lines = {};
  if (format === 'csv' || format === 'both') {
    writeFileSync(abs('csv'), S.toCsv(S.entriesToRows(entries)), 'utf8');
    lines.csv = `Wrote ${rel('csv')} (${entries.length} entries)`;
  }
  if (format === 'xlsx' || format === 'both') {
    let XLSX;
    try { XLSX = await loadSheetJs(); } catch (e) {
      if (lines.csv) out(lines.csv);
      die(`${e.message}${lines.csv ? ' CSV written; XLSX skipped.' : ''}`);
    }
    const log = S.entriesToRows(entries);
    const daily = S.dailyRows(entries, config.targets);
    const weekly = S.weeklyRows(entries);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(log, { header: S.ENTRY_COLUMNS }), 'Log');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(daily), 'Daily Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(weekly), 'Weekly Summary');
    writeFileSync(abs('xlsx'), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    lines.xlsx = `Wrote ${rel('xlsx')} (${entries.length} entries; sheets: Log ${log.length} rows, Daily Summary ${daily.length} rows, Weekly Summary ${weekly.length} rows)`;
  }
  if (lines.xlsx) out(lines.xlsx);
  if (lines.csv) out(lines.csv);
}

function newestPending() {
  const dir = join(homedir(), 'Downloads');
  let best = null;
  try {
    for (const f of readdirSync(dir)) {
      if (!/^pending-.*\.json$/.test(f)) continue;
      const m = statSync(join(dir, f)).mtimeMs;
      if (!best || m > best.m) best = { path: join(dir, f), m };
    }
  } catch { /* no Downloads folder */ }
  return { dir, path: best && best.path };
}

function cmdSync(g, { now, dataPath, ctx }) {
  let path = g.line.trim().replace(/^(["'])(.*)\1$/, '$2');
  if (!path) {
    const found = newestPending();
    if (!found.path) die(`no pending file given and none found in ${found.dir}. Usage: /sync <path>`);
    path = found.path;
  }
  const nothing = ' Nothing was changed.';
  let pending;
  try { pending = readJson(path); } catch (e) {
    die(e.message.includes('as JSON') ? e.message + nothing : e.message);
  }
  if (!pending || typeof pending !== 'object' || pending.version !== 1 || !Array.isArray(pending.entries)) {
    die(`"${path}" is not a pending file: expected {"version":1,"entries":[...]}.${nothing}`);
  }
  const bad = [];
  const badIdx = new Set();
  pending.entries.forEach((e, i) => {
    for (const x of S.validateEntry(e, ctx)) { bad.push(`  entries[${i}]${x.path ? '.' + x.path : ''}: ${x.message}`); badIdx.add(i); }
  });
  if (bad.length) die(`${path} has ${badIdx.size} invalid entries; nothing was changed:\n${bad.join('\n')}`);
  const data = loadData(dataPath);
  const merged = S.mergeEntries(data, pending.entries);
  const name = basename(path);
  out(`Sync: ${pending.entries.length} entries read from ${name}`);
  const byId = new Map(merged.added.map((e) => [e.id, e]));
  let dups = 0;
  let probable = 0;
  const skipMap = new Map(merged.skipped.map((s) => [s.entry, s]));
  for (const e of pending.entries) {
    const text = `${e.date} ${e.category} ${e.minutes}m ${labelOf(e)}`;
    const s = skipMap.get(e);
    if (s && s.reason === 'duplicate') { dups++; out(`  duplicate  ${e.id}  (same id)`); } else if (s) { probable++; out(`  probable   ${e.id}  ${text} (same as ${s.of})`); } else if (byId.has(e.id)) out(`  added      ${e.id}  ${text}`);
  }
  out(`Added ${merged.added.length}, skipped ${dups + probable} (${dups} duplicate id, ${probable} probable duplicate).`);
  if (!merged.added.length) { out('Nothing new to add.'); return; }
  writeDataSafely(dataPath, merged.data, ctx);
  const message = `sync: +${merged.added.length} entries from ${name}`;
  reportGit(gitCommitPush([basename(dataPath)], message, { noGit: g.flags.noGit, cwd: dirname(resolve(dataPath)) }), message);
}

function cmdValidate(g) {
  const flags = g.flags;
  const dataPath = flags.data || DEFAULT_DATA;
  const configPath = flags.config || DEFAULT_CONFIG_PATH;
  const showData = flags.data || 'data/progress.json';
  const showConfig = flags.config || 'data/config.json';
  const now = flags.now ? S.parseNowOverride(flags.now) : S.jakartaNow();
  if (!now) die(`invalid --now "${flags.now}". Use YYYY-MM-DDTHH:mm:ss+07:00.`);
  const config = readJson(configPath);
  const data = readJson(dataPath);
  const lines = S.validateConfig(config).map((e) => `${showConfig} ${e.path}: ${e.message}`);
  const cfgOk = lines.length === 0;
  const v = S.validateData(data, { config: cfgOk ? config : S.DEFAULT_CONFIG, today: now.date });
  for (const e of v.errors) lines.push(`${showData} ${e.path}: ${e.message}`);
  if (lines.length) {
    for (const l of lines) out(l);
    out(`FAILED: ${lines.length} errors.`);
    return 1;
  }
  const dates = new Set(data.entries.map((e) => e.date));
  out(`OK: ${data.entries.length} entries, ${dates.size} dates, config valid.`);
  const samples = data.entries.filter((e) => e.sample === true).length;
  if (samples) err(`WARN: ${samples} sample entries present`);
  return 0;
}

const COMMANDS = { log: cmdLog, today: cmdToday, week: cmdWeek, streak: cmdStreak, undo: cmdUndo, export: cmdExport, sync: cmdSync };

export async function main(argv) {
  try {
    const g = parseGlobals(argv);
    if (g.sub === 'validate') return cmdValidate(g);
    if (!g.sub || !COMMANDS[g.sub]) {
      die(`unknown subcommand "${g.sub ?? ''}". Use log, today, week, streak, undo, export, sync or validate.`);
    }
    await COMMANDS[g.sub](g, loadContext(g.flags));
    return 0;
  } catch (e) {
    if (e instanceof CliError) { err(`ERROR: ${e.message}`); return 1; }
    throw e;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
}

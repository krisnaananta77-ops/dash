// Test runner: node:assert only, no frameworks. Run with `node tests/run.js`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync, readdirSync, statSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as S from '../js/store.js';
import { createCloud } from '../js/cloud.js';
import { loadSheetJs } from '../scripts/cli.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'scripts', 'cli.js');
const VALIDATE = join(ROOT, 'scripts', 'validate.js');
const FIXTURE = join(ROOT, 'tests', 'fixtures', 'sample-progress.json');
const NOW = '2026-12-05T12:00:00+07:00';
const TMP = mkdtempSync(join(tmpdir(), 'dp-test-'));

let counter = 0;
const tests = [];
const t = (name, fn) => tests.push({ name, fn });

const fixtureData = () => JSON.parse(readFileSync(FIXTURE, 'utf8'));
function tmpFile(content) {
  const p = join(TMP, `d${++counter}.json`);
  writeFileSync(p, typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n');
  return p;
}
const freshFixture = () => { const p = join(TMP, `f${++counter}.json`); copyFileSync(FIXTURE, p); return p; };
const emptyData = () => tmpFile('{"version":1,"entries":[]}\n');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

function cli(args, opts = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', cwd: opts.cwd || ROOT, env: opts.env || process.env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** Run a subcommand against a data file with a fixed clock and no git. */
const run = (sub, line, { data, now = NOW, extra = [] } = {}) => cli(['--data', data, '--now', now, '--no-git', ...extra, sub, line]);

function seeded(seed = 1) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}
const CONFIG = S.DEFAULT_CONFIG;
const CLOCK = { date: '2026-12-05', time: '08:45:00', iso: '2026-12-05T08:45:00+07:00' };

// ================================================================ unit: duration

const DURATIONS = [['90', 90], ['90m', 90], ['1h30', 90], ['1.5h', 90], ['2j', 120], ['1j30', 90], ['1h', 60], ['0.5h', 30], ['1,5j', 90], ['24h', 1440], ['45min', 45], ['0.75h', 45], ['1H30', 90]];
for (const [input, mins] of DURATIONS) {
  t(`parseDuration("${input}") = ${mins}`, () => assert.deepEqual(S.parseDuration(input), { ok: true, value: mins }));
}
for (const [input, got] of [['0', 0], ['0m', 0], ['0h', 0], ['1441', 1441], ['25h', 1500]]) {
  t(`parseDuration("${input}") range error`, () => assert.equal(S.parseDuration(input).error, `duration must be 1-1440 minutes (got ${got}).`));
}
for (const input of ['1h60', '1j75', 'abc', '-5', '1.5.2h', '90x', '']) {
  t(`parseDuration("${input}") unreadable`, () => {
    const r = S.parseDuration(input);
    assert.equal(r.ok, false);
    assert.equal(r.error, `cannot read duration "${input}". Use 90, 90m, 1h30, 1.5h, 2j or 1j30.`);
  });
}

// ================================================================ unit: dates

t('dayNumber of 2026-12-05 is 20792', () => assert.equal(S.dayNumber('2026-12-05'), 20792));
t('fromDayNumber inverts dayNumber over 1900..2100', () => {
  for (let n = S.dayNumber('1900-01-01'); n <= S.dayNumber('2100-12-31'); n += 7) assert.equal(S.dayNumber(S.fromDayNumber(n)), n);
});
t('weekdayIndex and weekdayKey for 2026-12-05', () => { assert.equal(S.weekdayIndex('2026-12-05'), 5); assert.equal(S.weekdayKey('2026-12-05'), 'sat'); });
t('weekday of 1970-01-01 is Thursday and 2026-11-30 is Monday', () => { assert.equal(S.weekdayKey('1970-01-01'), 'thu'); assert.equal(S.weekdayKey('2026-11-30'), 'mon'); });
t('addDays across year, leap day and month boundaries', () => {
  assert.equal(S.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(S.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(S.addDays('2026-03-01', -1), '2026-02-28');
});
t('weekStart of Sunday 2026-12-06 is 2026-11-30', () => assert.equal(S.weekStart('2026-12-06'), '2026-11-30'));
t('diffDays and dateRange', () => {
  assert.equal(S.diffDays('2026-12-05', '2026-11-28'), 7);
  assert.deepEqual(S.dateRange('2026-02-27', '2026-03-02'), ['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
});
t('jakartaNow after UTC midnight gives the next Jakarta day (E2 core)', () => {
  const n = S.jakartaNow(new Date('2026-12-05T17:30:00Z'));
  assert.equal(n.date, '2026-12-06'); assert.equal(n.time, '00:30:00'); assert.equal(n.iso, '2026-12-06T00:30:00+07:00');
});
t('jakartaNow at 23:59:30 Jakarta stays on the same day (E1 core)', () => {
  const n = S.jakartaNow(new Date('2026-12-05T16:59:30Z'));
  assert.equal(n.date, '2026-12-05'); assert.equal(n.time, '23:59:30');
});
t('jakartaNow exactly at Jakarta midnight uses 00, not 24', () => assert.equal(S.jakartaNow(new Date('2026-12-05T17:00:00Z')).time, '00:00:00'));
t('isValidISODate rejects bad dates', () => {
  for (const s of ['2026-02-30', '2026-13-01', '2026-1-5', '2026-12-32', '', 'x']) assert.equal(S.isValidISODate(s), false, s);
  for (const s of ['2026-12-05', '2028-02-29']) assert.equal(S.isValidISODate(s), true, s);
  assert.equal(S.isValidISODate('2027-02-29'), false);
});
t('parseNowOverride accepts +07:00 strings only', () => {
  assert.deepEqual(S.parseNowOverride('2026-12-05T08:45:00+07:00'), CLOCK);
  assert.equal(S.parseNowOverride('2026-12-05T08:45:00Z'), null);
  assert.equal(S.parseNowOverride('2026-02-30T08:45:00+07:00'), null);
});
t('makeId has the right shape and is deterministic with a seeded rng', () => {
  assert.match(S.makeId(CLOCK.iso), /^\d{8}-\d{6}-[0-9a-z]{4}$/);
  assert.equal(S.makeId(CLOCK.iso, seeded(7)), S.makeId(CLOCK.iso, seeded(7)));
  assert.ok(S.makeId(CLOCK.iso, seeded(7)).startsWith('20261205-084500-'));
});

// ================================================================ unit: matching and parsing

t('closestMatch examples from the spec', () => {
  assert.equal(S.closestMatch('lossmodel', CONFIG.subjects), 'Loss Models');
  assert.equal(S.closestMatch('netwrking', CONFIG.careerActivities), 'networking');
  assert.equal(S.closestMatch('xyz', CONFIG.subjects), null);
  assert.equal(S.closestMatch('xyz', CONFIG.careerActivities), null);
});
t('levenshtein', () => { assert.equal(S.levenshtein('kitten', 'sitting'), 3); assert.equal(S.levenshtein('', 'abc'), 3); });
t('resolveAlias is case-insensitive over names and aliases', () => {
  assert.equal(S.resolveAlias('LM', CONFIG.subjects, 'name'), 'Loss Models');
  assert.equal(S.resolveAlias('loss models', CONFIG.subjects, 'name'), 'Loss Models');
  assert.equal(S.resolveAlias('intern', CONFIG.careerActivities, 'id'), 'internship-application');
  assert.equal(S.resolveAlias('nope', CONFIG.subjects, 'name'), null);
});
t('normalizeNotes turns newlines into one space', () => assert.equal(S.normalizeNotes('  a\r\n\n b  '), 'a b'));

const parse = (line) => S.parseLogLine(line, CONFIG, CLOCK, seeded(3));
const fields = (e) => { const { id, createdAt, source, ...rest } = e; return rest; };
const LOG_EXAMPLES = [
  ['study 60 lm - Deductibles', { date: '2026-12-05', category: 'study', minutes: 60, subject: 'Loss Models', topic: 'Deductibles' }],
  ['belajar 1j30 de - Laplace transforms | exam prep', { date: '2026-12-05', category: 'study', minutes: 90, subject: 'Differential Equations', topic: 'Laplace transforms', notes: 'exam prep' }],
  ['e 45 gym high', { date: '2026-12-05', category: 'exercise', minutes: 45, type: 'gym', intensity: 'high' }],
  ['olahraga 30 lari ringan | pagi', { date: '2026-12-05', category: 'exercise', minutes: 30, type: 'run', intensity: 'low', notes: 'pagi' }],
  ['c 1.5h intern - tailored CV https://example.com/job/1', { date: '2026-12-05', category: 'career', minutes: 90, activity: 'internship-application', output: 'https://example.com/job/1', notes: 'tailored CV' }],
  ['karir 20 cv https://example.com/cv.pdf', { date: '2026-12-05', category: 'career', minutes: 20, activity: 'cv', output: 'https://example.com/cv.pdf' }],
  ['s 2j ms --yesterday', { date: '2026-12-04', category: 'study', minutes: 120, subject: 'Mathematical Statistics' }],
  ['c 45 kemarin networking - alumni call', { date: '2026-12-04', category: 'career', minutes: 45, activity: 'networking', notes: 'alumni call' }],
  ['study 60 li - Premiums --date 2026-12-03', { date: '2026-12-03', category: 'study', minutes: 60, subject: 'Life Insurance', topic: 'Premiums' }],
];
LOG_EXAMPLES.forEach(([line, want], i) => {
  t(`parseLogLine example ${i + 1}: /log ${line}`, () => {
    const r = parse(line);
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(fields(r.value.entry), want);
    assert.equal(r.value.entry.source, 'cli');
    assert.equal(r.value.entry.createdAt, CLOCK.iso);
    assert.ok(r.value.entry.id.startsWith('20261205-084500-'));
  });
});
t('parseLogLine: URLs stay in notes for study and exercise', () => {
  assert.equal(parse('s 30 lm | see https://example.com/x').value.entry.notes, 'see https://example.com/x');
  assert.equal(parse('e 30 run | https://example.com/x').value.entry.notes, 'https://example.com/x');
});
t('parseLogLine: career extra URLs stay in notes, "|" is plain text', () => {
  const e = parse('c 30 networking - a https://a.example/1, b https://b.example/2 | x').value.entry;
  assert.equal(e.output, 'https://a.example/1');
  assert.equal(e.notes, 'a b https://b.example/2 | x');
});
t('parseLogLine: hyphenated activity id is not split by SEP', () => assert.equal(parse('c 30 internship-application').value.entry.activity, 'internship-application'));
t('parseLogLine: unknown exercise type is the first word, rest become notes', () => {
  const e = parse('e 40 Badminton doubles').value.entry;
  assert.equal(e.type, 'badminton'); assert.equal(e.notes, 'doubles');
});
t('parseLogLine: same intensity twice is fine', () => assert.equal(parse('e 30 run high high').value.entry.intensity, 'high'));

const LOG_ERRORS = [
  ['', 'usage: /log <category> <duration> <details> [--yesterday | --date YYYY-MM-DD]'],
  ['study', null],
  ['xyz 30 lm', 'unknown category "xyz". Use study (s, belajar), exercise (e, olahraga) or career (c, karir).'],
  ['s abc lm', 'cannot read duration "abc". Use 90, 90m, 1h30, 1.5h, 2j or 1j30.'],
  ['s 0 lm', 'duration must be 1-1440 minutes (got 0).'],
  ['s 25h lm', 'duration must be 1-1440 minutes (got 1500).'],
  ['s 30 lm --date 2026-12-06', 'date 2026-12-06 is in the future (today is 2026-12-05).'],
  ['s 30 lm --date 2026-02-30', 'invalid date "2026-02-30". Use a real calendar date as YYYY-MM-DD.'],
  ['s 30 lm --date x', 'invalid date "x". Use a real calendar date as YYYY-MM-DD.'],
  ['s 30 lm --date', '--date needs a value (YYYY-MM-DD).'],
  ['s 30 lm --yesterday --date 2026-12-01', 'conflicting date options; use only one of --date, --yesterday, kemarin.'],
  ['s 30 kemarin lm --yesterday', 'conflicting date options; use only one of --date, --yesterday, kemarin.'],
  ['s 30 lossmodel', 'unknown subject "lossmodel". Did you mean "Loss Models"? Valid: Loss Models, Life Insurance, Differential Equations, Mathematical Statistics.'],
  ['s 30 xyz', 'unknown subject "xyz". Valid: Loss Models, Life Insurance, Differential Equations, Mathematical Statistics.'],
  ['s 30 | just notes', 'study needs a subject. Valid: Loss Models, Life Insurance, Differential Equations, Mathematical Statistics.'],
  ['c 30 netwrking', 'unknown career activity "netwrking". Did you mean "networking"? Valid: internship-application, case-competition, equity-research, cv, networking.'],
  ['e 30 high', 'exercise needs a type (for example gym or run).'],
  ['e 30 run high low', 'more than one intensity given (low, high). Use one of low, med, high, ringan, sedang, berat.'],
  ['s 30 lm | ' + 'x'.repeat(300), 'notes are 300 characters; the maximum is 280.'],
  ['s 30 lm - ' + 'x'.repeat(81), 'topic is 81 characters; the maximum is 80.'],
  ['e 30 ' + 'x'.repeat(41), 'type is 41 characters; the maximum is 40.'],
];
for (const [line, msg] of LOG_ERRORS) {
  t(`parseLogLine error: "${line.slice(0, 40)}"`, () => {
    const r = parse(line);
    assert.equal(r.ok, false);
    if (msg) assert.equal(r.error, msg);
    else assert.match(r.error, /^usage: \/log/);
  });
}

// ================================================================ revision 1 parsing

const P = (line) => { const r = parse(line); assert.equal(r.ok, true, r.error); return fields(r.value.entry); };
for (const [line, want] of [
  ['career 60 case competition - market sizing practice', { activity: 'case-competition', notes: 'market sizing practice' }],
  ['c 60 equity research - notes', { activity: 'equity-research', notes: 'notes' }],
  ['c 60 internship application - CV', { activity: 'internship-application', notes: 'CV' }],
  ['c 60 Case-Competition', { activity: 'case-competition' }],
  ['c 60 casecompetition', { activity: 'case-competition' }],
  ['c 60 case_competition', { activity: 'case-competition' }],
  ['s 30 loss models - ch1', { subject: 'Loss Models', topic: 'ch1' }],
  ['s 30 lossmodels', { subject: 'Loss Models' }],
  ['s 30 Loss-Models', { subject: 'Loss Models' }],
  ['s 60 lm aggregate loss ch.9', { subject: 'Loss Models', topic: 'aggregate loss ch.9' }],
  ['s 45 loss models', { subject: 'Loss Models' }],
  ['s 45 loss models ch 2 | hard', { subject: 'Loss Models', topic: 'ch 2', notes: 'hard' }],
  ['c 60 case competition market sizing', { activity: 'case-competition', notes: 'market sizing' }],
  ['c 60 networking alumni https://example.com/a', { activity: 'networking', notes: 'alumni', output: 'https://example.com/a' }],
  ['e 45 gym push day', { type: 'gym', notes: 'push day' }],
  ['e 30 lari ringan pagi', { type: 'run', intensity: 'low', notes: 'pagi' }],
  ['e 30 lari ringan pagi | capek', { type: 'run', intensity: 'low', notes: 'pagi | capek' }],
  ['e 40 badminton doubles', { type: 'badminton', notes: 'doubles' }],
  ['e 40 Badminton', { type: 'badminton' }],
  ['s 2 jam lm', { subject: 'Loss Models', minutes: 120 }],
  ['e 30 menit lari', { type: 'run', minutes: 30 }],
  ['s 1.5 jam lm', { minutes: 90 }],
  ['s 1,5 hours lm', { minutes: 90 }],
  ['s 30 min lm', { minutes: 30 }],
  ['s 90 mins lm', { minutes: 90 }],
  ['s 2 hours lm', { minutes: 120 }],
  ['s 1 hour lm', { minutes: 60 }],
  ['s 45 minutes lm', { minutes: 45 }],
  ['s 3 h lm', { minutes: 180 }],
]) {
  t(`rev1 parse: /log ${line}`, () => {
    const got = P(line);
    for (const [k, v] of Object.entries(want)) assert.equal(got[k], v, k);
    for (const k of ['notes', 'topic', 'output', 'intensity']) if (!(k in want)) assert.equal(k in got, false, `unexpected ${k}`);
  });
}
t('rev1 parse: lm-ch9 and unknown leading words still error with a suggestion', () => {
  assert.match(parse('s 30 lm-ch9').error, /^unknown subject "lm-ch9"\./);
  assert.match(parse('s 30 lossmodel ch1').error, /^unknown subject "lossmodel ch1"\. Did you mean "Loss Models"\?/);
  assert.match(parse('c 30 netwrking call').error, /Did you mean "networking"\?/);
  assert.match(parse('s 30 xyz foo').error, /^unknown subject "xyz foo"\. Valid:/);
});
t('removeLast: equal createdAt removes the entry latest in file order, regardless of id', () => {
  const base = fixtureData().entries[0];
  const hi = { ...base, id: '20261128-193000-zzzz' };
  const lo = { ...base, id: '20261128-193000-aaaa' };
  assert.equal(S.removeLast({ version: 1, entries: [hi, lo] }).removed.id, lo.id);
  assert.equal(S.removeLast({ version: 1, entries: [lo, hi] }).removed.id, hi.id);
});
t('CLI: two logs in the same second undo in reverse order of appending (ids sort the other way)', () => {
  const data = tmpFile({ version: 1, entries: [{ id: '20261205-090000-zzzz', date: '2026-12-05', category: 'study', minutes: 10, subject: 'Loss Models', source: 'cli', createdAt: '2026-12-05T09:00:00+07:00' }] });
  const r = run('log', 's 20 lm', { data, now: '2026-12-05T09:00:00+07:00' });
  assert.equal(r.code, 0, r.err);
  assert.match(run('undo', '', { data }).out, /^Removed: 20261205-090000-[0-9a-z]{4} {2}2026-12-05 study 20m/);
  assert.match(run('undo', '', { data }).out, /^Removed: 20261205-090000-zzzz /);
});

// ================================================================ unit: validation, data ops, aggregation

const ctx = { config: CONFIG, today: '2026-12-05' };
t('fixture passes validateData with no errors', () => assert.deepEqual(S.validateData(fixtureData(), ctx), { ok: true, errors: [] }));
t('data/config.json equals DEFAULT_CONFIG and is valid', () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'data', 'config.json'), 'utf8'));
  assert.deepEqual(cfg, S.DEFAULT_CONFIG);
  assert.deepEqual(S.validateConfig(cfg), []);
});
t('real data/progress.json is empty and valid; sample data is only in fixtures', () => {
  assert.deepEqual(read(join(ROOT, 'data', 'progress.json')), { version: 1, entries: [] });
  assert.equal(readFileSync(join(ROOT, 'data', 'progress.json'), 'utf8'), '{"version":1,"entries":[]}\n');
});
const bad = (patch, today = '2026-12-05') => {
  const e = { ...fixtureData().entries[2], ...patch };
  return S.validateEntry(e, { config: CONFIG, today });
};
t('validateEntry: minutes 0, 1.5, "30", 1441', () => {
  assert.equal(bad({ minutes: 0 })[0].message, 'must be an integer 1-1440 (got 0)');
  assert.equal(bad({ minutes: 1.5 })[0].path, 'minutes');
  assert.equal(bad({ minutes: '30' })[0].path, 'minutes');
  assert.equal(bad({ minutes: 1441 })[0].path, 'minutes');
});
t('validateEntry: future date message', () => assert.equal(bad({ date: '2026-12-06' })[0].message, '2026-12-06 is in the future (today is 2026-12-05)'));
t('validateEntry: unreal date, bad category, bad source', () => {
  assert.equal(bad({ date: '2026-02-30' })[0].path, 'date');
  assert.equal(bad({ category: 'sleep' }).some((e) => e.path === 'category'), true);
  assert.equal(bad({ source: 'web' })[0].path, 'source');
});
t('validateEntry: unknown field and field from the wrong category', () => {
  assert.deepEqual(bad({ extra: 1 }).map((e) => e.path), ['extra']);
  assert.deepEqual(bad({ type: 'run' }).map((e) => e.path), ['type']);
});
t('validateEntry: required fields per category', () => {
  const study = { ...fixtureData().entries[2] }; delete study.subject;
  assert.equal(S.validateEntry(study, ctx)[0].path, 'subject');
  const ex = { ...fixtureData().entries[3] }; delete ex.type;
  assert.equal(S.validateEntry(ex, ctx)[0].path, 'type');
  const car = { ...fixtureData().entries[5] }; delete car.activity;
  assert.equal(S.validateEntry(car, ctx)[0].path, 'activity');
});
t('validateEntry: unknown subject, uppercase type, bad intensity, bad url, empty notes', () => {
  assert.equal(bad({ subject: 'Physics' })[0].path, 'subject');
  assert.equal(S.validateEntry({ ...fixtureData().entries[3], type: 'Gym' }, ctx)[0].path, 'type');
  assert.equal(S.validateEntry({ ...fixtureData().entries[3], intensity: 'max' }, ctx)[0].path, 'intensity');
  assert.equal(S.validateEntry({ ...fixtureData().entries[9], output: 'ftp://x' }, ctx)[0].path, 'output');
  assert.equal(bad({ notes: '' })[0].path, 'notes');
});
t('validateEntry: id must match createdAt and be well formed', () => {
  assert.equal(bad({ id: '20261202-080001-e5f6' })[0].path, 'id');
  assert.equal(bad({ id: 'nonsense' })[0].path, 'id');
  assert.equal(bad({ id: '20261302-080000-e5f6', createdAt: '2026-13-02T08:00:00+07:00' }).length > 0, true);
});
t('validateData: duplicate id, top-level keys, version', () => {
  const d = fixtureData(); d.entries.push({ ...d.entries[2] });
  const r = S.validateData(d, ctx);
  assert.equal(r.errors[0].path, 'entries[10].id');
  assert.equal(r.errors[0].message, 'duplicate id 20261202-080000-e5f6 (also entries[2])');
  assert.equal(S.validateData({ version: 2, entries: [], x: 1 }, ctx).errors.length, 2);
  assert.equal(S.validateData({ version: 1 }, ctx).ok, false);
  assert.equal(S.validateData({ version: 1, entries: [{ ...fixtureData().entries[0], sample: false }] }, ctx).ok, true);
});
t('validateConfig: catches the documented problems', () => {
  const c = () => JSON.parse(JSON.stringify(CONFIG));
  const paths = (cfg) => S.validateConfig(cfg).map((e) => e.path);
  let x = c(); x.timezone = 'UTC'; assert.deepEqual(paths(x), ['timezone']);
  x = c(); x.targets.study = 0; assert.deepEqual(paths(x), ['targets.study']);
  x = c(); x.subjects[1].aliases.push('lm'); assert.equal(paths(x).length, 1);
  x = c(); x.subjects[0].aliases = ['Bad Alias']; assert.ok(paths(x).length >= 1);
  x = c(); x.careerActivities[0].id = 'Bad_Id'; assert.ok(paths(x).includes('careerActivities[0].id'));
  x = c(); x.plan.mon[0].subject = 'Nope'; assert.deepEqual(paths(x), ['plan.mon[0].subject']);
  x = c(); x.plan.mon[1].subject = 'Loss Models'; assert.deepEqual(paths(x), ['plan.mon[1].subject']);
  x = c(); delete x.plan.sun; assert.deepEqual(paths(x), ['plan.sun']);
  x = c(); x.subjects.push({ name: 'loss models', aliases: [] }); assert.equal(paths(x).length, 1);
});
t('sortEntries, fingerprint', () => {
  const e = fixtureData().entries;
  assert.deepEqual(S.sortEntries([...e].reverse()).map((x) => x.id), S.sortEntries(e).map((x) => x.id));
  assert.equal(S.fingerprint(e[7]), '2026-12-05|study|60|Loss Models|');
  assert.equal(S.fingerprint(e[9]), '2026-12-05|career|45|networking|Coffee chat');
});
t('removeLast removes greatest createdAt, ties by id, and handles empty', () => {
  const d = fixtureData();
  assert.equal(S.removeLast(d).removed.id, '20261205-101000-s9t0');
  assert.equal(S.removeLast(d).data.entries.length, 9);
  assert.equal(d.entries.length, 10);
  const tie = { version: 1, entries: [{ ...d.entries[0], id: '20261128-193000-aaaa' }, { ...d.entries[0], id: '20261128-193000-bbbb' }] };
  assert.equal(S.removeLast(tie).removed.id, '20261128-193000-bbbb');
  assert.equal(S.removeLast({ version: 1, entries: [] }).removed, null);
});
t('mergeEntries: new, duplicate id, probable duplicate, within-batch dedupe', () => {
  const d = fixtureData();
  const fresh = { ...d.entries[0], id: '20261206-000000-zzzz', createdAt: '2026-12-06T00:00:00+07:00', date: '2026-12-05', minutes: 33 };
  const copy8 = { ...d.entries[7], id: '20261205-130000-c3d4', createdAt: '2026-12-05T13:00:00+07:00' };
  const r = S.mergeEntries(d, [fresh, d.entries[7], copy8, { ...fresh, id: '20261206-000001-yyyy' }]);
  assert.deepEqual(r.added.map((e) => e.id), ['20261206-000000-zzzz']);
  assert.deepEqual(r.skipped.map((s) => [s.reason, s.of]), [['duplicate', '20261205-084500-o5p6'], ['probable', '20261205-084500-o5p6'], ['probable', '20261206-000000-zzzz']]);
  assert.equal(r.data.entries.length, 11);
});
t('combine: union by id, committed copy wins', () => {
  const d = fixtureData();
  const dup = { ...d.entries[0], notes: 'pending copy' };
  const extra = { ...d.entries[0], id: '20261205-230000-aaaa', createdAt: '2026-12-05T23:00:00+07:00' };
  const r = S.combine(d.entries, [dup, extra]);
  assert.equal(r.length, 11);
  assert.equal(r.find((e) => e.id === dup.id).notes, undefined);
});
t('dayTotals and totalsByDate match section 7.1', () => {
  const e = fixtureData().entries;
  assert.deepEqual(S.dayTotals(e, '2026-12-05'), { study: 60, exercise: 30, career: 45, total: 135 });
  assert.deepEqual(S.dayTotals(e, '2026-12-01'), { study: 0, exercise: 0, career: 0, total: 0 });
  assert.equal([...S.totalsByDate(e).values()].reduce((s, x) => s + x.total, 0), 575);
  assert.equal(S.totalsByDate(e).size, 6);
});
t('planStatus ticks from logged minutes', () => {
  const p = S.planStatus(fixtureData().entries, '2026-12-05', CONFIG);
  assert.deepEqual(p.map((x) => [x.done, x.logged]), [[true, 60], [false, 30], [true, 45]]);
});
t('weekReport: current week figures from section 7.1', () => {
  const r = S.weekReport(fixtureData().entries, '2026-12-05', '2026-12-05', CONFIG);
  assert.deepEqual(r.totals, { study: 345, exercise: 75, career: 75, total: 495 });
  assert.deepEqual(r.pct, { study: 41, exercise: 24, career: 18, total: 31 });
  assert.equal(r.compare.lastMinutes, 50); assert.equal(r.compare.delta, 445); assert.equal(r.compare.pctText, '+890%');
  assert.deepEqual(r.topSubject, { name: 'Loss Models', minutes: 180, pct: 52 });
  assert.deepEqual(r.missed, ['2026-11-30', '2026-12-01']);
  assert.equal(r.days[6].future, true);
});
t('weekReport: delta pct for decreases, zero-zero, and today = Monday', () => {
  const e = fixtureData().entries;
  assert.equal(S.weekReport(e, '2026-12-05', '2026-12-05', CONFIG).days.length, 7);
  const r = S.weekReport(e, '2026-11-30', '2026-12-05', CONFIG);
  assert.equal(r.compare.kind, 'sameDays');
  const monday = S.weekReport(e, '2026-11-30', '2026-11-30', CONFIG);
  assert.deepEqual(monday.missed, []);
  const empty = S.weekReport([], '2026-12-05', '2026-12-05', CONFIG);
  assert.equal(empty.compare.pctText, '0%'); assert.equal(empty.topSubject, null);
  const down = S.weekReport(e, '2026-11-23', '2026-12-05', CONFIG);
  assert.equal(down.compare.pctText, 'new');
});
t('streaks match section 7.1, and the variant without today', () => {
  const e = fixtureData().entries;
  const s = S.streaks(e, '2026-12-05');
  assert.deepEqual([s.study.current, s.study.longest, s.exercise.current, s.career.current, s.all.current, s.all.longest], [4, 4, 1, 1, 1, 1]);
  const s2 = S.streaks(e.slice(0, 7), '2026-12-05');
  assert.deepEqual([s2.study.current, s2.study.todayLogged, s2.exercise.current, s2.exercise.longest, s2.all.longest], [3, false, 0, 1, 0]);
});
t('timeByItem: sums per subject/activity in range, most first', () => {
  const E = (date, category, minutes, k, v) => ({ id: date + v + minutes, date, category, minutes, [k]: v });
  const es = [E('2026-12-01', 'study', 60, 'subject', 'Loss Models'), E('2026-12-03', 'study', 30, 'subject', 'Loss Models'),
    E('2026-12-02', 'career', 120, 'activity', 'cv'), E('2026-11-30', 'study', 500, 'subject', 'DCF')];
  assert.deepEqual(S.timeByItem(es, '2026-12-01', '2026-12-05'), [
    { category: 'career', name: 'cv', minutes: 120 }, { category: 'study', name: 'Loss Models', minutes: 90 }]);
});
t('weeklyReview: same days as last week, per category, top movers, active days', () => {
  // today Sat 2026-12-05: this week Mon 30 Nov..Sat 5 Dec, last week Mon 23..Sat 28 Nov
  const r = S.weeklyReview(fixtureData().entries, '2026-12-05');
  assert.equal(r.from, '2026-11-30'); assert.equal(r.lastFrom, '2026-11-23'); assert.equal(r.lastTo, '2026-11-28'); assert.equal(r.days, 6);
  assert.deepEqual(r.rows, [{ category: 'study', now: 345, last: 50, delta: 295 }, { category: 'career', now: 75, last: 0, delta: 75 }]);
  assert.deepEqual(r.total, { now: 420, last: 50, delta: 370 });
  // exercise is left out; Sun 29 Nov (exercise) is outside last week's same days anyway
  assert.deepEqual(r.activeDays, { now: 4, last: 1 });
  assert.deepEqual(r.moved.map((m) => [m.name, m.delta]), [['Loss Models', 180], ['Life Insurance', 90], ['Differential Equations', 75]]);
});

t('weeklyReview: drops, ties by name, Monday window, empty data', () => {
  const E = (date, minutes, subject, category = 'study') => ({ id: date + minutes + subject, date, category, minutes, ...(category === 'career' ? { activity: subject } : { subject }) });
  const es = [E('2026-11-23', 90, 'B'), E('2026-11-23', 30, 'A'), E('2026-11-30', 30, 'B'), E('2026-11-24', 60, 'cv', 'career'), E('2026-12-01', 60, 'cv', 'career')];
  const mon = S.weeklyReview(es, '2026-11-30');
  assert.equal(mon.days, 1); assert.equal(mon.lastTo, '2026-11-23');
  assert.deepEqual(mon.total, { now: 30, last: 120, delta: -90 });
  assert.deepEqual(mon.moved.map((m) => [m.name, m.delta]), [['B', -60], ['A', -30]]);
  // Tuesday: cv is 60 both weeks, so it did not move and is not listed
  const tue = S.weeklyReview(es, '2026-12-01');
  assert.deepEqual(tue.rows[1], { category: 'career', now: 60, last: 60, delta: 0 });
  assert.ok(!tue.moved.some((m) => m.name === 'cv'));
  const tie = S.weeklyReview([E('2026-11-30', 30, 'Zeta'), E('2026-11-30', 30, 'Alpha')], '2026-11-30');
  assert.deepEqual(tie.moved.map((m) => m.name), ['Alpha', 'Zeta']);
  const none = S.weeklyReview([], '2026-12-05');
  assert.deepEqual(none.total, { now: 0, last: 0, delta: 0 }); assert.deepEqual(none.moved, []); assert.deepEqual(none.activeDays, { now: 0, last: 0 });
});

t('progressSummary: week vs same days last week, best day, 30-day average', () => {
  const E = (date, minutes) => ({ id: date + minutes, date, category: 'study', minutes, subject: 'X' });
  // today Sat 2026-12-05; week starts Mon 2026-11-30
  const es = [E('2026-11-30', 60), E('2026-12-05', 30), E('2026-11-23', 45), E('2026-11-29', 300), E('2026-12-06', 999)];
  const r = S.progressSummary(es, '2026-12-05');
  assert.deepEqual(r.week, { minutes: 90, lastMinutes: 45, delta: 45 });
  assert.deepEqual(r.best, { date: '2026-11-29', minutes: 300 });
  assert.deepEqual(r.avg, { minutes: Math.round(435 / 30), activeDays: 4 });
  assert.equal(r.monthFrom, '2026-12-01');
});
t('heatLevel: hour bands', () => {
  // Fixed hour bands: 0 | under 2h | 2-4h | 4-6h | 6-8h | 8h+
  const levels = [[0, 0], [1, 1], [119, 1], [120, 2], [239, 2], [240, 3], [359, 3], [360, 4], [479, 4], [480, 5], [900, 5]];
  for (const [min, lvl] of levels) assert.equal(S.heatLevel(min), lvl, `${min}`);
});
t('addMonths, monthEnd and monthCells: Monday start, bands, future days', () => {
  assert.equal(S.addMonths('2026-12', 1), '2027-01');
  assert.equal(S.addMonths('2026-01', -1), '2025-12');
  assert.equal(S.monthEnd('2024-02'), '2024-02-29');
  const m = S.monthCells(fixtureData().entries, '2026-12', '2026-12-05');
  assert.equal(m.lead, 1); // 1 Dec 2026 is a Tuesday
  assert.equal(m.days.length, 31);
  assert.equal(m.days[4].level, 2);
  assert.deepEqual([m.days[4].future, m.days[5].future], [false, true]);
});
t('periodReport: day, Monday week and month around one date', () => {
  const mk = (date, minutes, subject) => ({ date, minutes, category: 'study', subject });
  const es = [mk('2026-11-30', 60, 'A'), mk('2026-12-02', 30, 'B'), mk('2026-12-02', 15, 'A'), mk('2026-12-20', 200, 'A')];
  const d = S.periodReport(es, '2026-12-02', 'day', '2026-12-05');
  assert.deepEqual([d.from, d.to, d.total, d.active, d.days, d.items.map((i) => i.name)], ['2026-12-02', '2026-12-02', 45, 1, 1, ['B', 'A']]);
  const w = S.periodReport(es, '2026-12-02', 'week', '2026-12-05');
  assert.deepEqual([w.from, w.to, w.total, w.active, w.days], ['2026-11-30', '2026-12-06', 105, 2, 6]);
  const m = S.periodReport(es, '2026-12-02', 'month', '2026-12-31');
  assert.deepEqual([m.from, m.to, m.total, m.active, m.days], ['2026-12-01', '2026-12-31', 245, 2, 31]);
});

// ---------------------------------------------------------------- focus timer
const LM = { category: 'study', detail: 'Loss Models' };
const CVT = { category: 'career', detail: 'cv' };
const TD = '2026-12-05';
const at = (time, date = TD) => S.toSecs({ date, time });
const started = (time, target = LM) => S.startTimer(S.emptyTimer(TD), target, at(time)).state;
const brief = (r) => r.entries.map((e) => [e.id, e.date, e.minutes]);
const allValid = (r, today) => r.entries.forEach((e) => assert.deepEqual(S.validateEntry(e, { today }), []));
t('timer clock: toSecs and fromSecs round-trip over midnight and new year', () => {
  for (const [date, time] of [[TD, '23:59:59'], ['2027-01-01', '00:00:00'], ['2024-02-29', '12:34:56']]) {
    assert.deepEqual(S.fromSecs(S.toSecs({ date, time })), { date, time, iso: `${date}T${time}+07:00` });
  }
});
t('timer: stop saves whole minutes and keeps the seconds; the row does not jump', () => {
  const st = started('10:00:00');
  const now = at('10:45:42');
  const r = S.stopTimer(st, now);
  assert.deepEqual(brief(r), [['20261205-100000-f07q', TD, 45]]);
  assert.deepEqual(r.state.carry, { 'study:Loss Models': 42 });
  assert.equal(r.entries[0].deep, true);
  allValid(r, TD);
  assert.deepEqual(S.timerRows(st, [], now), S.timerRows(r.state, r.entries, now));
  assert.deepEqual(S.stopTimer(r.state, now + 5).entries, []);
});
t('timer: runs under a minute add up and never make an entry on their own', () => {
  let r = S.stopTimer(started('10:00:00'), at('10:00:40'));
  assert.deepEqual([r.entries.length, r.state.carry], [0, { 'study:Loss Models': 40 }]);
  r = S.stopTimer(S.startTimer(r.state, LM, at('11:00:00')).state, at('11:00:50'));
  assert.deepEqual([brief(r)[0][2], r.state.carry], [1, { 'study:Loss Models': 30 }]);
});
t('timer: tapping another subject saves the first and starts the second', () => {
  const r = S.startTimer(started('10:00:00'), CVT, at('10:30:10'));
  assert.deepEqual(brief(r).map((x) => x[2]), [30]);
  assert.deepEqual([r.state.since, r.state.target, r.state.carry], [at('10:30:10'), CVT, { 'study:Loss Models': 10 }]);
});
t('timer: a session over midnight is split on the days it happened; a forgotten one stops at 12 h', () => {
  const st = started('23:30:20');
  const r = S.stopTimer(st, at('00:20:30', '2026-12-06'));
  assert.deepEqual(brief(r).map((x) => x.slice(1)), [[TD, 29], ['2026-12-06', 21]]);
  assert.equal(r.entries[1].id, '20261206-000000-f07q');
  assert.deepEqual(r.state.carry, { 'study:Loss Models': 10 });
  allValid(r, '2026-12-06');
  assert.deepEqual(S.timerRows(st, [], at('00:20:30', '2026-12-06')), { 'study:Loss Models': 1230 });
  const late = S.stopTimer(st, at('08:00:00', '2026-12-09'));
  assert.equal(late.entries.reduce((n, e) => n + e.minutes, 0), 720);
  assert.deepEqual(late.state.carry, {});
});
t('timer: old state is read without losing time, and only once', () => {
  const r = S.readTimer({ date: TD, secs: 2742, since: null, target: LM }, LM, at('12:00:00'));
  assert.deepEqual(brief(r), [['20261205-000001-f07q', TD, 45]]);
  allValid(r, TD);
  assert.deepEqual(S.readTimer(r.state, LM, at('12:00:00')).entries, []);
  assert.equal(S.readTimer({ date: TD, secs: 600, since: at('11:00:00') }, LM, at('12:00:00')).state.since, at('10:50:00'));
  for (const bad of [null, 'x', { date: 'nope', secs: 0 }, { date: TD }]) assert.equal(S.readTimer(bad, LM, at('12:00:00')).state.since, null);
});
t('timer: a second start in the same second gets its own id', () => {
  let st = S.stopTimer(started('10:00:00'), at('10:00:00')).state;
  st = S.startTimer(st, LM, at('10:00:00')).state;
  assert.equal(st.since, at('10:00:01'));
});
t('timer merge: a stop on another device ends it here, and an old running copy never revives it', () => {
  const run = started('10:00:00');
  const stopped = S.stopTimer(run, at('10:45:00')).state;
  let r = S.mergeTimer(run, stopped, LM, at('18:00:00'));
  assert.deepEqual([r.state.since, r.entries.length, r.push], [null, 0, false]);
  r = S.mergeTimer(stopped, run, LM, at('18:00:00'));
  assert.deepEqual([r.state.since, r.entries.length, r.push], [null, 0, true]);
});
t('timer merge: starting on the phone while the PC runs saves the PC session once', () => {
  const pc = started('10:00:00');
  const r = S.mergeTimer(started('12:00:00', CVT), pc, LM, at('12:00:00'));
  assert.deepEqual([brief(r).map((x) => x[2]), r.state.target, r.push], [[120], CVT, true]);
  // The database reorders keys: the comparison must not depend on key order.
  const shuffled = Object.fromEntries(Object.entries(r.state).reverse());
  const q = S.mergeTimer(pc, shuffled, LM, at('12:01:00'));
  assert.deepEqual([q.entries.length, q.state.target, q.push], [0, CVT, false]);
});
t('timer merge: a stop by the desktop circle is saved with the same id on every device', () => {
  const run = started('10:00:00');
  const circle = { ...run, since: null, parts: [[run.since, 1200]], done: [run.since], ended: run.since, at: at('10:20:00') };
  const r = S.mergeTimer(run, circle, LM, at('10:20:05'));
  assert.deepEqual([brief(r), r.state.since, r.state.parts, r.push], [[['20261205-100000-f07q', TD, 20]], null, undefined, true]);
  assert.equal(S.mergeTimer(r.state, circle, LM, at('10:20:06')).push, true, 'the account still holds the parts');
  assert.equal(S.mergeTimer(r.state, r.state, LM, at('10:20:06')).push, false);
  assert.equal(S.mergeTimer(null, circle, LM, at('10:21:00')).entries[0].id, r.entries[0].id);
  assert.equal(S.mergeTimer(run, null, LM, at('10:10:00')).push, true);
});
const stopAt = (st, t2) => S.stopTimer(st, at(t2)).state;
t('timer merge: a running session nobody closed goes on, whichever device was away', () => {
  const run = started('10:00:00');
  for (const other of [stopAt(started('10:15:00', CVT), '10:30:00'), stopAt(started('09:50:00', CVT), '10:10:00')]) {
    for (const [a, b] of [[run, other], [other, run]]) {
      const r = S.mergeTimer(a, b, LM, at('12:00:00'));
      assert.deepEqual([r.state.since, r.state.target, r.entries.length, r.push], [run.since, LM, 0, true]);
      assert.equal(S.mergeTimer(a, r.state, LM, at('12:01:00')).push, false, 'settled');
      assert.deepEqual(brief(S.stopTimer(r.state, at('12:00:00'))).map((x) => x[2]), [120]);
    }
  }
});
t('timer merge: a session closed on one device is not revived through a third', () => {
  const run = started('10:00:00');
  const laptop = stopAt(run, '11:00:00');
  const tablet = S.mergeTimer(stopAt(started('11:15:00', CVT), '11:30:00'), run, LM, at('11:40:00')).state;
  assert.equal(tablet.since, run.since);
  for (const [a, b] of [[laptop, tablet], [tablet, laptop]]) {
    const r = S.mergeTimer(a, b, LM, at('12:00:00'));
    assert.deepEqual([r.state.since, r.entries.length, r.push], [null, 0, true]);
  }
});
t('timer merge: two running sessions, the one started last goes on', () => {
  const early = { ...started('10:00:00'), at: at('10:45:00') }; // kept going by a merge, so its last action is newer
  const late = started('10:30:00', CVT);
  for (const [a, b] of [[early, late], [late, early]]) {
    const r = S.mergeTimer(a, b, LM, at('11:00:00'));
    assert.deepEqual([r.state.since, r.state.target, brief(r).map((x) => x[2])], [late.since, CVT, [30]]);
  }
});
t('timer merge: many sessions later an old running copy still does not come back', () => {
  let st = started('08:00:00');
  const old = st;
  for (let i = 10; i < 40; i++) { st = stopAt(st, `08:${i}:00`); st = S.startTimer(st, LM, at(`08:${i}:30`)).state; }
  st = stopAt(st, '08:50:00');
  assert.equal(st.done.length, 20);
  assert.equal(S.mergeTimer(old, st, LM, at('09:00:00')).state.since, null);
});
t('timer merge: the circle stopping and going on counts every minute once, however late it hears back', () => {
  const run = started('10:00:00');
  const pause = { ...run, since: null, parts: [[run.since, 1800]], done: [run.since], ended: run.since, at: at('10:30:00') };
  const goOn = { ...pause, since: at('10:35:00'), at: at('10:35:00') };
  const stop2 = { ...goOn, since: null, parts: [...pause.parts, [goOn.since, 600]], done: [run.since, goOn.since], ended: goOn.since, at: at('10:45:00') };
  const store = new Map();
  let st = run;
  for (const remote of [pause, goOn, stop2, stop2]) {
    const r = S.mergeTimer(st, remote, LM, at('10:50:00'));
    st = r.state;
    r.entries.forEach((e) => store.set(e.id, e.minutes));
  }
  assert.deepEqual([[...store.values()], st.since], [[30, 10], null]);
  // The phone slept through all of it: its old copy does not come back.
  const r = S.mergeTimer(run, stop2, LM, at('11:00:00'));
  assert.deepEqual([brief(r).map((x) => x[2]), r.state.since], [[30, 10], null]);
});
t('timer merge: a circle from before v55 leaves the start in `at`; its stop is still a stop', () => {
  const run = started('10:00:00');
  const r = S.mergeTimer(run, { ...run, secs: 1200, since: null }, LM, at('10:20:05'));
  assert.deepEqual([brief(r), r.state.since], [[['20261205-100000-f07q', TD, 20]], null]);
});
// ---------------------------------------------------------------- sync (fake server, no network)

/** A tiny user_state + entries server with the two upsert modes the app uses. */
function fakeServer() {
  const srv = { entries: new Map(), state: null, posts: [], n: 0 };
  const stamp = () => `t${String(++srv.n).padStart(6, '0')}`;
  srv.fetch = async (url, { method, body, headers }) => {
    const data = body ? JSON.parse(body) : null;
    const json = (v) => ({ ok: true, status: 200, text: async () => JSON.stringify(v) });
    if (url.includes('/user_state')) {
      if (method === 'POST') { srv.posts.push(['state', data]); srv.state = { planner: null, deep: null, ...srv.state, ...data, updated_at: stamp() }; }
      return json(srv.state ? [srv.state] : []);
    }
    if (method === 'POST') {
      assert.equal(new Set(data.map((x) => x.id)).size, data.length, 'no id twice in one upsert');
      const ignore = headers.Prefer.includes('ignore-duplicates');
      const added = data.filter((x) => !(ignore && srv.entries.has(x.id)));
      for (const x of added) srv.entries.set(x.id, { ...x, updated_at: stamp() });
      return json(added.map((x) => ({ id: x.id })));
    }
    if (method === 'PATCH') { for (const [id, x] of srv.entries) if (decodeURIComponent(url).includes(id)) Object.assign(x, data, { updated_at: stamp() }); return json(null); }
    const since = /updated_at=gt\.([^&]+)/.exec(url)?.[1] || '';
    return json([...srv.entries.values()].filter((x) => x.updated_at > since && !(url.includes('deleted=is.false') && x.deleted)));
  };
  return srv;
}
function device(deep = null, m = new Map()) {
  if (!m.size) m = new Map([['dp.auth.v1', JSON.stringify({ access_token: 'x', refresh_token: 'y', user: { id: 'u1', email: '' } })]]);
  const d = { deep, planner: { days: {} }, saved: [], m };
  d.cloud = createCloud({
    store: { get: (k) => m.get(k) ?? null, set: (k, v) => { if (d.full && String(v).length > (m.get(k) || '').length) return false; m.set(k, v); return true; }, del: (k) => m.delete(k) },
    validate: () => true, now: () => 0, onChange() {}, onStoreFail() { d.warned = true; },
    getState: () => ({ planner: d.planner, deep: d.deep }),
    setPlanner(p) { d.planner = p; },
    mergeDeep(remote) {
      const r = S.mergeTimer(d.deep, remote, LM, at('18:00:00'));
      d.deep = r.state; d.saved.push(...r.entries);
      r.entries.forEach((e) => d.cloud.put(e, { once: true }));
      return r.push;
    },
  });
  return d;
}
/** Supabase calls go to the fake server for the rest of the run: a late retry must never reach the real one. */
async function withServer(fn) {
  const srv = fakeServer();
  withServer.real ??= globalThis.fetch;
  globalThis.fetch = (url, opts) => (String(url).includes('supabase') ? srv.fetch(url, opts) : withServer.real(url, opts));
  await fn(srv);
}
const timed = (over = {}) => ({ ...S.stopTimer(started('10:00:00'), at('10:45:00')).entries[0], ...over });
t('sync: save, edit and remove before the first upload never jam the queue', () => withServer(async (srv) => {
  const a = device();
  a.cloud.put(timed(), { once: true });
  a.cloud.put(timed({ minutes: 30 }));
  a.cloud.put(timed({ minutes: 20 }));
  assert.deepEqual(a.cloud.entries().map((e) => e.minutes), [20]);
  await a.cloud.sync();
  assert.equal(a.cloud.status().waiting, 0);
  assert.equal(srv.entries.get(timed().id).data.minutes, 20);
  a.cloud.put(timed({ id: '20261205-120000-aaaa' }));
  a.cloud.put(timed({ id: '20261205-120000-aaaa', minutes: 9 }));
  a.cloud.remove('20261205-120000-aaaa');
  assert.equal(a.cloud.entries().length, 1);
}));
t('sync: the same session stopped later on a second device keeps the first, edited or removed', () => withServer(async (srv) => {
  const a = device(); const b = device();
  a.cloud.put(timed({ topic: 'ch. 9' }), { once: true });
  await a.cloud.sync();
  b.cloud.put(timed({ minutes: 400 }), { once: true });
  await b.cloud.sync();
  assert.deepEqual(b.cloud.entries().map((e) => [e.minutes, e.topic]), [[45, 'ch. 9']]);
  a.cloud.remove(timed().id);
  await a.cloud.sync();
  const c = device();
  c.cloud.put(timed(), { once: true });
  await c.cloud.sync();
  assert.equal(srv.entries.get(timed().id).deleted, true);
  assert.deepEqual(c.cloud.entries(), []);
}));
t('sync: a plan edit on a stale device leaves the running timer alone', () => withServer(async (srv) => {
  const pc = device(started('10:00:00'));
  await pc.cloud.sync();
  const phone = device(S.emptyTimer(TD));
  await phone.cloud.sync();
  assert.equal(phone.deep.since, at('10:00:00'));
  pc.deep = S.stopTimer(pc.deep, at('10:45:00')).state;
  pc.cloud.markStateDirty('deep');
  await pc.cloud.sync();
  phone.planner = { days: { x: 1 } };
  phone.cloud.markStateDirty('planner');
  await phone.cloud.sync();
  assert.deepEqual(Object.keys(srv.posts.at(-1)[1]), ['planner']);
  assert.equal(srv.state.deep.since, null);
  assert.equal(phone.deep.since, null);
}));
t('sync: starting on the phone while the PC runs saves the PC session and settles', () => withServer(async (srv) => {
  const pc = device(started('10:00:00'));
  await pc.cloud.sync();
  const phone = device(started('12:00:00', CVT));
  phone.cloud.markStateDirty('deep');
  await phone.cloud.sync();
  await phone.cloud.sync();
  assert.deepEqual([...srv.entries.values()].map((x) => x.data.minutes), [120]);
  assert.equal(srv.state.deep.target.detail, 'cv');
  await pc.cloud.sync();
  const posts = srv.posts.length;
  await pc.cloud.sync(); await phone.cloud.sync();
  assert.equal(srv.posts.length, posts, 'no device keeps pushing');
  assert.equal(srv.entries.size, 1);
}));
t('sync: a timer stopped while signed out reaches the account at the next sign-in', () => withServer(async (srv) => {
  const phone = device(started('10:00:00'));
  await phone.cloud.sync();
  const back = device(stopAt(phone.deep, '10:45:00'), phone.m); // same cache, nothing marked for upload
  await back.cloud.sync();
  assert.deepEqual([srv.state.deep.since, back.deep.since], [null, null]);
}));
t('sync: full storage keeps the time in memory, warns, and still uploads it', () => withServer(async (srv) => {
  const phone = device(S.emptyTimer(TD));
  await phone.cloud.sync();
  phone.full = true;
  phone.cloud.put(timed(), { once: true });
  assert.equal(phone.warned, true);
  await phone.cloud.sync();
  assert.equal(srv.entries.size, 1);
}));
t('timer rows: only today counts, hidden or unknown subjects included', () => {
  const st = { ...S.emptyTimer('2026-12-04'), carry: { 'study:Loss Models': 42 } };
  const es = [{ date: TD, category: 'study', subject: 'Old one', minutes: 5 }, { date: '2026-12-04', category: 'study', subject: 'X', minutes: 9 }, { date: TD, category: 'exercise', type: 'run', minutes: 30 }];
  assert.deepEqual(S.timerRows(st, es, at('09:00:00')), { 'study:Old one': 300 });
});
t('roundHalfUp', () => { assert.equal(S.roundHalfUp(62.5), 63); assert.equal(S.roundHalfUp(66.67), 67); });
t('entriesToRows / toCsv: BOM, CRLF, quoting, order', () => {
  const rows = S.entriesToRows(fixtureData().entries);
  assert.equal(rows.length, 10);
  assert.equal(rows[0].id, '20261128-193000-a1b2');
  assert.equal(rows[9].id, '20261205-101000-s9t0');
  assert.equal(typeof rows[0].minutes, 'number');
  const csv = S.toCsv([{ ...rows[0], notes: 'a, "b"\nc' }]);
  assert.ok(csv.startsWith('﻿' + S.ENTRY_COLUMNS.join(',') + '\r\n'));
  assert.ok(csv.includes('"a, ""b""\nc"'));
});
t('dailyRows and weeklyRows: gaps filled, totals right', () => {
  const e = fixtureData().entries;
  const d = S.dailyRows(e, CONFIG.targets);
  assert.equal(d.length, 8); assert.equal(d[0].date, '2026-11-28'); assert.equal(d[7].date, '2026-12-05');
  assert.equal(d[7].weekday, 'Sat'); assert.equal(d[7].study_target_met, false); assert.equal(d[2].total, 0);
  assert.equal(d[7].career_target_met, false);
  const w = S.weeklyRows(e);
  assert.deepEqual(w.map((r) => [r['week_start (Mon)'], r.week_end, r.total, r.days_logged, r.days_all_three]), [['2026-11-23', '2026-11-29', 80, 2, 0], ['2026-11-30', '2026-12-06', 495, 4, 1]]);
  assert.deepEqual(S.dailyRows([]), []);
});

// ================================================================ CLI: sections 4.2 to 4.4

const TODAY_OUT = `Today  Sat 2026-12-05
study     [##########..........]  60/120 min  50%
exercise  [#############.......]  30/45  min  67%
career    [###############.....]  45/60  min  75%
Total: 135 min

Plan (sat):
[x] study     Loss Models               60/60  min
[ ] exercise  any                       30/45  min
[x] career    any                       45/45  min
Plan: 2/3 done

Entries (3):
  06:15 exercise   30m  run (med)
  08:45 study      60m  Loss Models - Deductibles
  10:10 career     45m  networking - Coffee chat <https://example.com/alumni-event>
`;
const WEEK_OUT = `Week 2026-11-30 .. 2026-12-06 (Mon-Sun)
           study exercise career  total
Mon 11-30      0        0      0      0
Tue 12-01      0        0      0      0
Wed 12-02    120       45      0    165
Thu 12-03     90        0     30    120
Fri 12-04     75        0      0     75
Sat 12-05     60       30     45    135
Sun 12-06      -        -      -      -
Total        345       75     75    495
Target       840      315    420   1575
% of tgt     41%      24%    18%    31%
vs last week, same days (2026-11-23 .. 2026-11-28): 50 min, +445 (+890%)
Most-studied subject: Loss Models 180 min (52% of study)
Days missed (nothing logged, Mon..yesterday): 2 (Mon 11-30, Tue 12-01)
`;
const WEEK_LAST_OUT = `Week 2026-11-23 .. 2026-11-29 (Mon-Sun)
           study exercise career  total
Mon 11-23      0        0      0      0
Tue 11-24      0        0      0      0
Wed 11-25      0        0      0      0
Thu 11-26      0        0      0      0
Fri 11-27      0        0      0      0
Sat 11-28     50        0      0     50
Sun 11-29      0       30      0     30
Total         50       30      0     80
Target       840      315    420   1575
% of tgt      6%      10%     0%     5%
vs previous week (2026-11-16 .. 2026-11-22): 0 min, +80 (new)
Most-studied subject: Mathematical Statistics 50 min (100% of study)
Days missed (nothing logged, Mon..yesterday): 5 (Mon 11-23, Tue 11-24, Wed 11-25, Thu 11-26, Fri 11-27)
`;
const STREAK_OUT = `Streaks as of 2026-12-05
study     current 4   longest 4
exercise  current 1   longest 1
career    current 1   longest 1
all       current 1   longest 1
`;
const STREAK_VARIANT = `Streaks as of 2026-12-05
study     current 3   longest 3  (today not logged yet)
exercise  current 0   longest 1
career    current 0   longest 1
all       current 0   longest 0
`;
const YESTERDAY_OUT = `Day  Fri 2026-12-04
study     [#############.......]  75/120 min  63%
exercise  [....................]   0/45  min   0%
career    [....................]   0/60  min   0%
Total: 75 min

Plan (fri):
[ ] study     Loss Models                0/60  min
[ ] study     Life Insurance             0/60  min
[ ] exercise  any                        0/30  min
Plan: 0/3 done

Entries (1):
  10:00 study      75m  Differential Equations - Laplace transforms
`;

const fx = () => freshFixture();
const same = (r, expected) => { assert.equal(r.code, 0, r.err); assert.equal(r.out, expected); assert.equal(r.err, ''); };
t('CLI today matches SPEC 4.2 exactly', () => same(run('today', '', { data: fx() }), TODAY_OUT));
t('CLI today --yesterday matches SPEC 7.2', () => same(run('today', '--yesterday', { data: fx() }), YESTERDAY_OUT));
t('CLI today kemarin and --date give the same day', () => {
  same(run('today', 'kemarin', { data: fx() }), YESTERDAY_OUT);
  same(run('today', '--date 2026-12-04', { data: fx() }), YESTERDAY_OUT);
});
t('CLI today on an empty day prints Entries: none yet.', () => {
  const r = run('today', '--date 2026-12-01', { data: fx() });
  assert.match(r.out, /^Day {2}Tue 2026-12-01\n/);
  assert.match(r.out, /Total: 0 min\n/);
  assert.match(r.out, /Entries: none yet\.\n$/);
});
t('CLI today --date in the future errors', () => {
  const r = run('today', '--date 2026-12-09', { data: fx() });
  assert.equal(r.code, 1); assert.equal(r.err, 'ERROR: date 2026-12-09 is in the future (today is 2026-12-05).\n'); assert.equal(r.out, '');
});
t('CLI today with junk argument prints usage', () => assert.match(run('today', 'banana', { data: fx() }).err, /^ERROR: usage: \/today/));
t('CLI week matches SPEC 4.3 exactly', () => same(run('week', '', { data: fx() }), WEEK_OUT));
t('CLI week last matches SPEC 4.3 exactly', () => same(run('week', 'last', { data: fx() }), WEEK_LAST_OUT));
t('CLI week <date> in last week equals week last', () => same(run('week', '2026-11-24', { data: fx() }), WEEK_LAST_OUT));
t('CLI week in the future errors', () => {
  const r = run('week', '2026-12-30', { data: fx() });
  assert.equal(r.code, 1); assert.equal(r.err, 'ERROR: week of 2026-12-30 has not started (today is 2026-12-05).\n');
});
t('CLI streak matches SPEC 4.4 exactly', () => same(run('streak', '', { data: fx() }), STREAK_OUT));
t('CLI streak variant (entries 8-10 removed) matches SPEC 4.4', () => {
  const d = fixtureData(); d.entries = d.entries.slice(0, 7);
  same(run('streak', '', { data: tmpFile(d) }), STREAK_VARIANT);
});
t('CLI streak study / all print header plus one line', () => {
  same(run('streak', 'study', { data: fx() }), 'Streaks as of 2026-12-05\nstudy     current 4   longest 4\n');
  same(run('streak', 'all', { data: fx() }), 'Streaks as of 2026-12-05\nall       current 1   longest 1\n');
});
t('CLI streak sleep errors', () => {
  const r = run('streak', 'sleep', { data: fx() });
  assert.equal(r.code, 1); assert.equal(r.err, 'ERROR: unknown streak "sleep". Use study, exercise, career or all.\n');
});

// ================================================================ CLI: /log

const LOG_CLI = [
  ['study 60 lm - Deductibles', 'Logged study 60m: Loss Models - Deductibles (2026-12-05)', '  Today study: 60/120 min (50%)', 'log: study 60m Loss Models 2026-12-05'],
  ['belajar 1j30 de - Laplace transforms | exam prep', 'Logged study 90m: Differential Equations - Laplace transforms | exam prep (2026-12-05)', '  Today study: 90/120 min (75%)', null],
  ['e 45 gym high', 'Logged exercise 45m: gym (high) (2026-12-05)', '  Today exercise: 45/45 min (100%)', null],
  ['olahraga 30 lari ringan | pagi', 'Logged exercise 30m: run (low) | pagi (2026-12-05)', null, null],
  ['c 1.5h intern - tailored CV https://example.com/job/1', 'Logged career 90m: internship-application - tailored CV <https://example.com/job/1> (2026-12-05)', null, null],
  ['karir 20 cv https://example.com/cv.pdf', 'Logged career 20m: cv <https://example.com/cv.pdf> (2026-12-05)', null, null],
  ['s 2j ms --yesterday', 'Logged study 120m: Mathematical Statistics (2026-12-04)', '  2026-12-04 study: 120/120 min (100%)', null],
  ['c 45 kemarin networking - alumni call', 'Logged career 45m: networking - alumni call (2026-12-04)', null, null],
  ['study 60 li - Premiums --date 2026-12-03', 'Logged study 60m: Life Insurance - Premiums (2026-12-03)', null, null],
];
LOG_CLI.forEach(([line, l1, l3, commit], i) => {
  t(`CLI log example ${i + 1} on an empty log`, () => {
    const data = emptyData();
    const r = run('log', line, { data, now: CLOCK.iso });
    assert.equal(r.code, 0, r.err);
    const lines = r.out.trimEnd().split('\n');
    assert.equal(lines.length, 4);
    assert.equal(lines[0], l1);
    assert.match(lines[1], /^ {2}id 20261205-084500-[0-9a-z]{4}$/);
    if (l3) assert.equal(lines[2], l3); else assert.match(lines[2], /^ {2}(Today|\d{4}-\d{2}-\d{2}) (study|exercise|career): \d+\/\d+ min \(\d+%\)$/);
    assert.equal(lines[3], 'Git skipped (--no-git).');
    const saved = read(data);
    assert.equal(saved.entries.length, 1);
    assert.equal(saved.entries[0].source, 'cli');
    assert.deepEqual(S.validateData(saved, { config: CONFIG, today: '2026-12-05' }).errors, []);
    assert.equal(readFileSync(data, 'utf8'), JSON.stringify(saved, null, 2) + '\n');
    void commit;
  });
});
t('CLI log writes the entry fields from example 5', () => {
  const data = emptyData();
  run('log', 'c 1.5h intern - tailored CV https://example.com/job/1', { data, now: CLOCK.iso });
  assert.deepEqual(fields(read(data).entries[0]), LOG_EXAMPLES[4][1]);
});
t('CLI log accepts the line as separate argv words too', () => {
  const data = emptyData();
  const r = cli(['--data', data, '--now', CLOCK.iso, '--no-git', 'log', 's', '60', 'lm', '-', 'Deductibles']);
  assert.equal(r.code, 0, r.err); assert.equal(read(data).entries[0].topic, 'Deductibles');
});
t('CLI accepts global flags after the subcommand', () => {
  const data = emptyData();
  const r = cli(['log', '--data', data, '--now', CLOCK.iso, '--no-git', 's 30 lm']);
  assert.equal(r.code, 0, r.err); assert.equal(read(data).entries.length, 1);
});
const LOG_CLI_ERRORS = [
  ['E9 duration 0', 's 0 lm', 'ERROR: duration must be 1-1440 minutes (got 0).'],
  ['E9 duration 1441', 's 1441 lm', 'ERROR: duration must be 1-1440 minutes (got 1441).'],
  ['E9 duration abc', 's abc lm', 'ERROR: cannot read duration "abc". Use 90, 90m, 1h30, 1.5h, 2j or 1j30.'],
  ['E10 unknown subject', 's 30 lossmodel', 'ERROR: unknown subject "lossmodel". Did you mean "Loss Models"? Valid: Loss Models, Life Insurance, Differential Equations, Mathematical Statistics.'],
  ['E10 unknown activity', 'c 30 netwrking', 'ERROR: unknown career activity "netwrking". Did you mean "networking"? Valid: internship-application, case-competition, equity-research, cv, networking.'],
  ['E8 future date', 's 30 lm --date 2026-12-06', 'ERROR: date 2026-12-06 is in the future (today is 2026-12-05).'],
  ['E18 two intensities', 'e 30 run high low', 'ERROR: more than one intensity given (low, high). Use one of low, med, high, ringan, sedang, berat.'],
  ['E18 conflicting date flags', 's 30 lm --yesterday --date 2026-12-01', 'ERROR: conflicting date options; use only one of --date, --yesterday, kemarin.'],
  ['usage', 'study', 'ERROR: usage: /log <category> <duration> <details> [--yesterday | --date YYYY-MM-DD]'],
];
for (const [name, line, msg] of LOG_CLI_ERRORS) {
  t(`CLI log error, file untouched: ${name}`, () => {
    const data = fx();
    const before = readFileSync(data, 'utf8');
    const r = run('log', line, { data });
    assert.equal(r.code, 1); assert.equal(r.err, msg + '\n'); assert.equal(r.out, '');
    assert.equal(readFileSync(data, 'utf8'), before);
  });
}
t('E1: 23:59:30 WIB entry keeps the Jakarta date; next minute is the next day', () => {
  const data = fx();
  const r = run('log', 's 30 lm', { data, now: '2026-12-05T23:59:30+07:00' });
  assert.equal(r.code, 0, r.err);
  const e = read(data).entries.find((x) => x.id.startsWith('20261205-235930-'));
  assert.equal(e.date, '2026-12-05'); assert.equal(e.createdAt, '2026-12-05T23:59:30+07:00');
  const next = '2026-12-06T00:00:10+07:00';
  const today = run('today', '', { data, now: next });
  assert.match(today.out, /^Today {2}Sun 2026-12-06\n/);
  assert.match(today.out, /Total: 0 min\n/);
  assert.match(today.out, /Plan: 0\/2 done\n/);
  const st = run('streak', '', { data, now: next });
  assert.match(st.out, /^study {5}current 4 {3}longest 4 {2}\(today not logged yet\)$/m);
});
t('E2: entry at 00:30 WIB gets the new Jakarta date', () => {
  const data = fx();
  const r = run('log', 'e 20 run', { data, now: '2026-12-06T00:30:00+07:00' });
  assert.equal(r.code, 0, r.err);
  const e = read(data).entries.find((x) => x.id.startsWith('20261206-003000-'));
  assert.equal(e.date, '2026-12-06'); assert.equal(e.type, 'run');
});
t('E12: backdated entry reports the backdated day total', () => {
  const r = run('log', 's 20 li --date 2026-12-04', { data: fx() });
  assert.equal(r.out.split('\n')[2], '  2026-12-04 study: 95/120 min (79%)');
});
t('log commit message data: every entry stays sorted by createdAt after a backdated log', () => {
  const data = fx();
  run('log', 's 20 li --date 2026-12-04', { data });
  const ids = read(data).entries.map((e) => e.createdAt);
  assert.deepEqual(ids, [...ids].sort());
});
t('E13: shell metacharacters survive as literal text (argv path)', () => {
  const data = emptyData();
  const line = "s 30 lm - ratios | it's fine; $HOME `x` $(y) \"q\"";
  const r = run('log', line, { data, now: CLOCK.iso });
  assert.equal(r.code, 0, r.err);
  const e = read(data).entries[0];
  assert.equal(e.topic, 'ratios'); assert.equal(e.notes, "it's fine; $HOME `x` $(y) \"q\"");
});
t('E13: the slash-command quoting rule survives a real POSIX shell', () => {
  const sh = spawnSync('sh', ['-c', 'echo ok'], { encoding: 'utf8' });
  if (sh.status !== 0) { console.log('  (skipped: no sh on PATH)'); return; }
  const data = emptyData();
  const line = "s 30 lm - ratios | it's fine; $HOME | cat";
  const quoted = "'" + line.replace(/'/g, "'\\''") + "'";
  const cmd = `node "${CLI}" --data "${data.replace(/\\/g, '/')}" --now ${CLOCK.iso} --no-git log ${quoted}`;
  const r = spawnSync('sh', ['-c', cmd], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(data).entries[0].notes, "it's fine; $HOME | cat");
});
t('E7: duplicate id in the data file makes log refuse to write', () => {
  const d = fixtureData(); d.entries.push({ ...d.entries[2] });
  const data = tmpFile(d);
  const before = readFileSync(data, 'utf8');
  const r = run('log', 's 30 lm', { data });
  assert.equal(r.code, 1);
  assert.ok(r.err.startsWith('ERROR: refusing to write invalid data:\n'));
  assert.match(r.err, /duplicate id 20261202-080000-e5f6 \(also entries\[2\]\)/);
  assert.equal(readFileSync(data, 'utf8'), before);
});

// ================================================================ CLI: undo

t('undo removes the greatest createdAt (entry 10) and then the next one', () => {
  const data = fx();
  const r = run('undo', '', { data });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, 'Removed: 20261205-101000-s9t0  2026-12-05 career 45m  networking - Coffee chat <https://example.com/alumni-event>\nGit skipped (--no-git).\n');
  assert.equal(read(data).entries.length, 9);
  const r2 = run('undo', '', { data });
  assert.match(r2.out, /^Removed: 20261205-084500-o5p6 {2}2026-12-05 study 60m {2}Loss Models - Deductibles\n/);
});
t('undo removes by createdAt, not by date (backdated entry goes first)', () => {
  const data = fx();
  const lg = run('log', 's 20 li --date 2026-11-01', { data, now: '2026-12-05T13:00:00+07:00' });
  assert.equal(lg.code, 0, lg.err);
  assert.match(run('undo', '', { data }).out, /^Removed: 20261205-130000-[0-9a-z]{4} {2}2026-11-01 study 20m/);
});
t('E4: undo on an empty log exits 0 and changes nothing', () => {
  const data = emptyData();
  const before = readFileSync(data, 'utf8');
  const r = run('undo', '', { data });
  assert.equal(r.code, 0); assert.equal(r.out, 'Nothing to undo: the log is empty.\n'); assert.equal(r.err, '');
  assert.equal(readFileSync(data, 'utf8'), before);
});
t('undo with arguments errors', () => {
  const r = run('undo', 'x', { data: fx() });
  assert.equal(r.code, 1); assert.equal(r.err, 'ERROR: /undo takes no arguments.\n');
});
t('E11: plan ticking, and career flips to [ ] 0/45 after undo', () => {
  const data = fx();
  const before = run('today', '', { data }).out;
  assert.match(before, /\[x\] study {5}Loss Models {15}60\/60 {2}min/);
  assert.match(before, /\[ \] exercise {2}any {23}30\/45 {2}min/);
  assert.match(before, /\[x\] career {4}any {23}45\/45 {2}min/);
  run('undo', '', { data });
  const after = run('today', '', { data }).out;
  assert.match(after, /\[ \] career {4}any {24}0\/45 {2}min/);
  assert.match(run('streak', 'all', { data }).out, /all {7}current 0 {3}longest 0/);
  assert.ok(after.includes('career    [....................]   0/60  min   0%'));
});

// ================================================================ CLI: export

const exportTotals = (rows) => rows.map((r) => r.total);
async function readWorkbook(path) {
  const XLSX = await loadSheetJs();
  const wb = XLSX.read(readFileSync(path));
  return { XLSX, wb, sheet: (n) => XLSX.utils.sheet_to_json(wb.Sheets[n]) };
}
function exportTo(args, now = NOW) {
  const dir = join(TMP, `out${++counter}`);
  const data = fx();
  const r = cli(['--data', data, '--now', now, '--no-git', '--out', dir, 'export', args]);
  return { r, dir, data };
}
t('export csv: BOM, CRLF, header plus 10 rows, o5p6 row ends as specified', () => {
  const { r, dir } = exportTo('csv');
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, `Wrote ${dir.replace(/\\/g, '/')}/progress-20261205-120000.csv (10 entries)\n`.replace(dir.replace(/\\/g, '/'), dir));
  const buf = readFileSync(join(dir, 'progress-20261205-120000.csv'));
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = buf.toString('utf8').slice(1);
  assert.ok(!/(^|[^\r])\n/.test(text), 'only CRLF line endings');
  const lines = text.split('\r\n');
  assert.equal(lines.pop(), '');
  assert.equal(lines.length, 11);
  assert.equal(lines[0], 'id,date,category,minutes,subject,topic,type,intensity,activity,output,notes,source,createdAt,sample');
  const o5p6 = lines.find((l) => l.startsWith('20261205-084500-o5p6'));
  assert.ok(o5p6.endsWith(',cli,2026-12-05T08:45:00+07:00,true'));
});
t('export xlsx: sheets Log / Daily Summary / Weekly Summary with 10 / 8 / 2 rows', async () => {
  const { r, dir } = exportTo('xlsx');
  assert.equal(r.code, 0, r.err);
  const line = r.out.trimEnd().split('\n').pop();
  assert.ok(line.endsWith('(10 entries; sheets: Log 10 rows, Daily Summary 8 rows, Weekly Summary 2 rows)'), line);
  const { wb, sheet } = await readWorkbook(join(dir, 'progress-20261205-120000.xlsx'));
  assert.deepEqual(wb.SheetNames, ['Log', 'Daily Summary', 'Weekly Summary']);
  assert.equal(sheet('Log').length, 10);
  assert.equal(sheet('Daily Summary').length, 8);
  assert.equal(sheet('Weekly Summary').length, 2);
  assert.deepEqual(exportTotals(sheet('Weekly Summary')), [80, 495]);
  assert.deepEqual(sheet('Weekly Summary').map((x) => x['week_start (Mon)']), ['2026-11-23', '2026-11-30']);
  assert.equal(sheet('Daily Summary')[0].date, '2026-11-28');
  assert.equal(sheet('Daily Summary')[7].date, '2026-12-05');
  assert.equal(typeof sheet('Log')[0].minutes, 'number');
  assert.equal(typeof sheet('Daily Summary')[7].total, 'number');
  assert.equal(sheet('Log').find((x) => x.id === '20261205-084500-o5p6').sample, true);
});
t('export default writes both files to exports/ with the exact SPEC 4.6 text', () => {
  const dirExisted = existsSync(join(ROOT, 'exports'));
  const r = run('export', '', { data: fx() });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, 'Wrote exports/progress-20261205-120000.xlsx (10 entries; sheets: Log 10 rows, Daily Summary 8 rows, Weekly Summary 2 rows)\nWrote exports/progress-20261205-120000.csv (10 entries)\n');
  for (const f of ['xlsx', 'csv']) {
    assert.ok(existsSync(join(ROOT, 'exports', `progress-20261205-120000.${f}`)));
    rmSync(join(ROOT, 'exports', `progress-20261205-120000.${f}`));
  }
  if (!dirExisted) rmSync(join(ROOT, 'exports'), { recursive: true, force: true });
});
t('export --from filters entries and rebuilds the summaries from them', async () => {
  const { r, dir } = exportTo('xlsx --from 2026-12-01');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /\(8 entries; sheets: Log 8 rows, Daily Summary 4 rows, Weekly Summary 1 rows\)/);
  const { sheet } = await readWorkbook(join(dir, 'progress-20261205-120000.xlsx'));
  assert.deepEqual(exportTotals(sheet('Weekly Summary')), [495]);
});
t('export csv --to filters entries', () => {
  const { r } = exportTo('csv --to 2026-11-30');
  assert.match(r.out, /\(2 entries\)/);
});
t('export errors: unknown format, empty range, bad date', () => {
  assert.equal(exportTo('pdf').r.err, 'ERROR: unknown export format "pdf". Use xlsx or csv.\n');
  assert.equal(exportTo('csv --from 2027-01-01').r.err, 'ERROR: no entries in range.\n');
  assert.match(exportTo('csv --from nope').r.err, /^ERROR: invalid date "nope"/);
});
t('SheetJS cache matches the pinned SHA-512', async () => {
  await loadSheetJs();
  const { createHash } = await import('node:crypto');
  const h = 'sha512-' + createHash('sha512').update(readFileSync(join(ROOT, '.cache', 'xlsx.full.min.cjs'))).digest('base64');
  assert.equal(h, 'sha512-r22gChDnGvBylk90+2e/ycr3RVrDi8DIOkIGNhJlKfuyQM4tIRAI062MaV8sfjQKYVGjOBaZBOA87z+IhZE9DA==');
});

// ================================================================ CLI: sync

function pendingFile(name, entries) {
  const p = join(TMP, name);
  writeFileSync(p, JSON.stringify({ version: 1, exportedAt: '2026-12-05T12:00:00+07:00', entries }, null, 2));
  return p;
}
const newEntry = (over) => ({ id: '20261205-120500-a1b2', date: '2026-12-05', category: 'study', minutes: 30, subject: 'Loss Models', source: 'browser', createdAt: '2026-12-05T12:05:00+07:00', ...over });
const probableCopy = () => ({ ...fixtureData().entries[7], id: '20261205-130000-c3d4', createdAt: '2026-12-05T13:00:00+07:00', source: 'browser' });

t('E3: sync adds new, flags probable, and a second run adds nothing', () => {
  const data = fx();
  const p = pendingFile('pending-20261205-120000.json', [newEntry(), probableCopy()]);
  const r1 = run('sync', p, { data });
  assert.equal(r1.code, 0, r1.err);
  assert.equal(r1.out, [
    'Sync: 2 entries read from pending-20261205-120000.json',
    '  added      20261205-120500-a1b2  2026-12-05 study 30m Loss Models',
    '  probable   20261205-130000-c3d4  2026-12-05 study 60m Loss Models (same as 20261205-084500-o5p6)',
    'Added 1, skipped 1 (0 duplicate id, 1 probable duplicate).',
    'Git skipped (--no-git).', ''].join('\n'));
  const afterFirst = readFileSync(data, 'utf8');
  assert.equal(read(data).entries.length, 11);
  assert.equal(read(data).entries.find((e) => e.id === '20261205-120500-a1b2').source, 'browser');
  const r2 = run('sync', p, { data });
  assert.equal(r2.code, 0);
  assert.equal(r2.out, [
    'Sync: 2 entries read from pending-20261205-120000.json',
    '  duplicate  20261205-120500-a1b2  (same id)',
    '  probable   20261205-130000-c3d4  2026-12-05 study 60m Loss Models (same as 20261205-084500-o5p6)',
    'Added 0, skipped 2 (1 duplicate id, 1 probable duplicate).',
    'Nothing new to add.', ''].join('\n'));
  assert.equal(readFileSync(data, 'utf8'), afterFirst);
});
t('sortForTable: default date desc then createdAt desc; asc reverses; input not mutated', () => {
  const es = fixtureData().entries;
  const before = JSON.stringify(es);
  const d = S.sortForTable(es);
  for (let i = 1; i < d.length; i++) assert.ok(d[i - 1].date > d[i].date || (d[i - 1].date === d[i].date && d[i - 1].createdAt >= d[i].createdAt));
  assert.deepEqual(S.sortForTable(es, 'date', 'asc').map((e) => e.id), [...d].reverse().map((e) => e.id));
  assert.equal(JSON.stringify(es), before);
  assert.deepEqual(S.sortForTable(es, 'bogus', 'desc').map((e) => e.id), d.map((e) => e.id));
});
t('sortForTable: minutes, category and detail keys with newest-first tie-breaks', () => {
  const es = fixtureData().entries;
  const m = S.sortForTable(es, 'minutes', 'desc');
  for (let i = 1; i < m.length; i++) {
    assert.ok(m[i - 1].minutes >= m[i].minutes);
    if (m[i - 1].minutes === m[i].minutes) assert.ok(m[i - 1].date + m[i - 1].createdAt >= m[i].date + m[i].createdAt);
  }
  const ma = S.sortForTable(es, 'minutes', 'asc');
  for (let i = 1; i < ma.length; i++) assert.ok(ma[i - 1].minutes <= ma[i].minutes);
  const c = S.sortForTable(es, 'category', 'asc').map((e) => e.category);
  assert.deepEqual(c, [...c].sort());
  const dt = S.sortForTable(es, 'detail', 'asc').map((e) => (e.subject ?? e.type ?? e.activity).toLowerCase());
  assert.deepEqual(dt, [...dt].sort());
});
t('browser pending file (store.pendingFile) is accepted unchanged by sync', () => {
  const data = fx();
  const mk = (id, over) => S.makeEntry({ date: '2026-12-05', category: 'study', minutes: 25, subject: 'Loss Models', ...over }, { iso: id }, 'browser', () => 0.5);
  const entries = [mk('2026-12-05T12:10:00+07:00', {}), mk('2026-12-05T12:11:00+07:00', { category: 'exercise', subject: undefined, type: 'run', intensity: 'high', minutes: 33 })];
  const file = S.pendingFile(entries, { iso: NOW });
  assert.deepEqual(Object.keys(file), ['version', 'exportedAt', 'entries']);
  assert.equal(file.exportedAt, NOW);
  assert.equal(S.fileStamp({ iso: NOW }), '20261205-120000');
  const p = join(TMP, 'pending-20261205-120000.json');
  writeFileSync(p, JSON.stringify(file, null, 2));
  const r = run('sync', p, { data });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Added 2, skipped 0/);
  assert.equal(read(data).entries.length, 12);
  assert.equal(S.validateData(read(data), { config: CONFIG, today: '2026-12-05' }).ok, true);
});
t('sync: pure duplicates-only file prints the SPEC "3 duplicate id" summary', () => {
  const data = fx();
  const p = pendingFile('pending-dups.json', fixtureData().entries.slice(0, 3));
  const r = run('sync', p, { data });
  assert.match(r.out, /Added 0, skipped 3 \(3 duplicate id, 0 probable duplicate\)\.\nNothing new to add\.\n$/);
});
t('E5: invalid JSON pending file leaves progress.json byte-identical', () => {
  const data = fx();
  const before = readFileSync(data, 'utf8');
  const p = join(TMP, 'pending-broken.json');
  writeFileSync(p, '{"version":1,"entries":[}');
  const r = run('sync', p, { data });
  assert.equal(r.code, 1);
  assert.ok(r.err.startsWith(`ERROR: cannot parse "${p}" as JSON (`));
  assert.ok(r.err.trimEnd().endsWith('). Nothing was changed.'));
  assert.equal(readFileSync(data, 'utf8'), before);
});
t('E6: one bad entry among 3 aborts the whole sync', () => {
  const data = fx();
  const before = readFileSync(data, 'utf8');
  const good = (id) => newEntry({ id, createdAt: `2026-12-05T${id.slice(9, 11)}:${id.slice(11, 13)}:${id.slice(13, 15)}+07:00`, notes: id });
  const p = pendingFile('pending-bad.json', [good('20261205-120500-aaaa'), { ...good('20261205-120600-bbbb'), minutes: 0 }, good('20261205-120700-cccc')]);
  const r = run('sync', p, { data });
  assert.equal(r.code, 1);
  assert.equal(r.err, `ERROR: ${p} has 1 invalid entries; nothing was changed:\n  entries[1].minutes: must be an integer 1-1440 (got 0)\n`);
  assert.equal(readFileSync(data, 'utf8'), before);
});
t('sync: missing file, wrong shape, no file found', () => {
  const data = fx();
  const missing = join(TMP, 'nope.json');
  assert.equal(run('sync', missing, { data }).err, `ERROR: cannot read "${missing}": file not found.\n`);
  const shape = join(TMP, 'pending-shape.json'); writeFileSync(shape, '{"entries":[]}');
  assert.equal(run('sync', shape, { data }).err, `ERROR: "${shape}" is not a pending file: expected {"version":1,"entries":[...]}. Nothing was changed.\n`);
});
t('sync: a probable duplicate inside one file is skipped against the earlier entry', () => {
  const data = fx();
  const a = newEntry();
  const b = newEntry({ id: '20261205-120600-b2b2', createdAt: '2026-12-05T12:06:00+07:00' });
  const r = run('sync', pendingFile('pending-two.json', [a, b]), { data });
  assert.match(r.out, /probable {3}20261205-120600-b2b2 .*\(same as 20261205-120500-a1b2\)/);
  assert.equal(read(data).entries.length, 11);
});

// ================================================================ CLI: validate and misc

t('validate on real (empty) data and config passes', () => {
  const r = spawnSync(process.execPath, [VALIDATE], { encoding: 'utf8', cwd: ROOT });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout, 'OK: 0 entries, 0 dates, config valid.\n');
  assert.equal(r.stderr, '');
});
t('E16: validate on the fixture exits 0 with the sample WARN', () => {
  const r = spawnSync(process.execPath, [VALIDATE, '--data', FIXTURE, '--now', NOW], { encoding: 'utf8', cwd: ROOT });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, 'OK: 10 entries, 6 dates, config valid.\n');
  assert.equal(r.stderr, 'WARN: 10 sample entries present\n');
});
t('cli.js validate gives the same answer as validate.js', () => {
  const r = cli(['validate', '--data', FIXTURE, '--now', NOW]);
  assert.equal(r.code, 0); assert.equal(r.out, 'OK: 10 entries, 6 dates, config valid.\n');
});
t('E7: validate fails on a duplicate id', () => {
  const d = fixtureData(); d.entries.push({ ...d.entries[2] });
  const p = tmpFile(d);
  const r = spawnSync(process.execPath, [VALIDATE, '--data', p, '--now', NOW], { encoding: 'utf8', cwd: ROOT });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, `${p} entries[10].id: duplicate id 20261202-080000-e5f6 (also entries[2])\nFAILED: 1 errors.\n`);
});
t('E8: validate fails on a future-dated entry', () => {
  const d = fixtureData();
  d.entries.push({ ...d.entries[7], id: '20261205-140000-f1f1', createdAt: '2026-12-05T14:00:00+07:00', date: '2026-12-06' });
  const p = tmpFile(d);
  const r = spawnSync(process.execPath, [VALIDATE, '--data', p, '--now', NOW], { encoding: 'utf8', cwd: ROOT });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /entries\[10\]\.date: 2026-12-06 is in the future \(today is 2026-12-05\)\nFAILED: 1 errors\.\n$/);
});
t('validate reports several errors and a bad config', () => {
  const d = fixtureData(); d.entries[3].minutes = 0; d.entries[4].date = '2026-12-06';
  const p = tmpFile(d);
  const r = spawnSync(process.execPath, [VALIDATE, '--data', p, '--now', NOW], { encoding: 'utf8', cwd: ROOT });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /entries\[3\]\.minutes: must be an integer 1-1440 \(got 0\)\n/);
  assert.match(r.stdout, /FAILED: 2 errors\.\n$/);
  const cfg = JSON.parse(readFileSync(join(ROOT, 'data', 'config.json'), 'utf8')); cfg.timezone = 'UTC';
  const c = spawnSync(process.execPath, [VALIDATE, '--config', tmpFile(cfg)], { encoding: 'utf8', cwd: ROOT });
  assert.equal(c.status, 1); assert.match(c.stdout, /timezone: must be "Asia\/Jakarta"/);
});
t('unknown subcommand and bad --now exit 1', () => {
  assert.equal(cli(['bogus']).code, 1);
  const r = cli(['--now', 'yesterday', 'today']);
  assert.equal(r.code, 1); assert.match(r.err, /^ERROR: invalid --now/);
});
t('E17: push failure keeps the commit and exits 0 with a WARN (temp repo, unreachable remote)', () => {
  const repo = join(TMP, 'repo17'); mkdirSync(repo);
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...a) => spawnSync('git', a, { cwd: repo, env, encoding: 'utf8' });
  if (git('init', '-q').status !== 0) { console.log('  (skipped: git unavailable)'); return; }
  git('remote', 'add', 'origin', join(TMP, 'does-not-exist.git'));
  mkdirSync(join(repo, 'data'));
  const data = join(repo, 'data', 'progress.json');
  writeFileSync(data, '{"version":1,"entries":[]}\n');
  git('add', '.'); git('commit', '-q', '-m', 'init');
  const r = cli(['--data', data, '--now', CLOCK.iso, 'log', 's 30 lm'], { env });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /^WARN: committed locally but push failed \(.+\)\. Run: git push\n$/);
  assert.equal(git('log', '--format=%s', '-1').stdout.trim(), 'log: study 30m Loss Models 2026-12-05');
});
t('git success path with a local bare remote prints "Committed and pushed" (temp repos)', () => {
  const bare = join(TMP, 'bare.git'); const repo = join(TMP, 'repoOK'); mkdirSync(repo);
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (cwd, ...a) => spawnSync('git', a, { cwd, env, encoding: 'utf8' });
  if (git(TMP, 'init', '-q', '--bare', bare).status !== 0) { console.log('  (skipped: git unavailable)'); return; }
  git(repo, 'init', '-q'); git(repo, 'config', 'push.autoSetupRemote', 'true'); git(repo, 'remote', 'add', 'origin', bare);
  mkdirSync(join(repo, 'data'));
  const data = join(repo, 'data', 'progress.json');
  writeFileSync(data, '{"version":1,"entries":[]}\n');
  git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'init');
  const r = cli(['--data', data, '--now', CLOCK.iso, 'log', 's 30 lm'], { env });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.trimEnd().split('\n').pop(), 'Committed and pushed: log: study 30m Loss Models 2026-12-05');
  const u = cli(['--data', data, '--now', CLOCK.iso, 'undo', ''], { env });
  assert.match(u.out, /Committed and pushed: undo: remove 20261205-084500-/);
});

// ================================================================ lint and layout

function walk(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc); else if (/\.(js|mjs|cjs)$/.test(name)) acc.push(p);
  }
  return acc;
}
const sources = () => [...walk(join(ROOT, 'js')), ...walk(join(ROOT, 'scripts'))];
t('deep work: makeEntry keeps deep:true for study and career only; validateEntry accepts true, rejects other values', () => {
  const now = S.parseNowOverride(NOW);
  const study = S.makeEntry({ date: '2026-12-05', category: 'study', minutes: 50, subject: 'Loss Models', deep: true }, now, 'browser');
  assert.equal(study.deep, true);
  assert.deepEqual(S.validateEntry(study, { today: '2026-12-05' }), []);
  const ex = S.makeEntry({ date: '2026-12-05', category: 'exercise', minutes: 30, type: 'run', deep: true }, now, 'browser');
  assert.equal(ex.deep, undefined);
  assert.ok(S.validateEntry({ ...ex, deep: true }, { today: '2026-12-05' }).some((e) => e.path === 'deep'));
  assert.ok(S.validateEntry({ ...study, deep: false }, { today: '2026-12-05' }).some((e) => e.path === 'deep'));
});
t('activeStreak counts days with any entry, today optional', () => {
  const e = (date) => ({ date, minutes: 10 });
  assert.equal(S.activeStreak([], '2026-12-05'), 0);
  assert.equal(S.activeStreak([e('2026-12-03'), e('2026-12-04')], '2026-12-05'), 2);
  assert.equal(S.activeStreak([e('2026-12-03'), e('2026-12-04'), e('2026-12-05')], '2026-12-05'), 3);
  assert.equal(S.activeStreak([e('2026-12-02'), e('2026-12-04')], '2026-12-05'), 1);
});
t('lint: no toISOString, getTimezoneOffset, Date.parse or date-string new Date( in js/ and scripts/', () => {
  const files = sources();
  assert.ok(files.length >= 3);
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    assert.ok(!/toISOString|getTimezoneOffset|Date\.parse/.test(text), `${f}: forbidden date API`);
    assert.ok(!/new Date\(\s*['"`]/.test(text), `${f}: new Date(<string literal>)`);
    assert.ok(!/new Date\(\s*[A-Za-z_$][\w$.]*\s*\)/.test(text), `${f}: new Date(<variable>) (possible date-string parse)`);
  }
});
t('lint: new Date() with no argument appears only in jakartaNow', () => {
  const hits = [];
  for (const f of sources()) readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (/new Date\(\)|Date\.now\(/.test(l)) hits.push(`${f}:${i + 1}:${l.trim()}`); });
  assert.equal(hits.length, 1, hits.join('\n'));
  assert.match(hits[0], /store\.js:\d+:export function jakartaNow\(instant = new Date\(\)\)/);
});
t('lint: no local-time getters in js/ and scripts/', () => {
  for (const f of sources()) assert.ok(!/\.(getDate|getDay|getMonth|getFullYear|getHours|getMinutes)\(/.test(readFileSync(f, 'utf8')), f);
});
t('index.html pins Chart.js 4.4.1 and SheetJS 0.18.5 with SRI, and loads js/app.js as a module', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<script defer src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js" integrity="sha512-CQBWl4fJHWbryGE+Pc7UAxWMUMNMWzWxF4SQo9CgkJIN1kx6djDQZjh3Y8SZ1d+6I+1zze6Z7kHXO7q3UyZAWw==" crossorigin="anonymous"></script>'));
  assert.ok(html.includes('<script defer src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js" integrity="sha512-r22gChDnGvBylk90+2e/ycr3RVrDi8DIOkIGNhJlKfuyQM4tIRAI062MaV8sfjQKYVGjOBaZBOA87z+IhZE9DA==" crossorigin="anonymous"></script>'));
  assert.match(html, /<script type="module" src="js\/app\.js\?v=\d+"><\/script>/);
  for (const f of ['app', 'ui', 'charts', 'export']) assert.ok(existsSync(join(ROOT, 'js', `${f}.js`)), f);
});
t('store.js is pure: no Node APIs, no DOM', () => {
  const text = readFileSync(join(ROOT, 'js', 'store.js'), 'utf8');
  assert.ok(!/\bprocess\b|\brequire\s*\(|\bfrom\s+['"]node:|\bimport\s+.*fs\b|\bdocument\b|\bwindow\b|\blocalStorage\b/.test(text));
  assert.ok(!/^import /m.test(text));
});
t('slash command files exist with the required frontmatter', () => {
  for (const n of ['log', 'today', 'week', 'streak', 'undo', 'export', 'sync']) {
    const text = readFileSync(join(ROOT, '.claude', 'commands', `${n}.md`), 'utf8');
    assert.match(text, /^---\ndescription: .+\nargument-hint: .*\nallowed-tools: Bash\(node scripts\/cli\.js:\*\)\n---\n/, n);
    assert.ok(text.includes(`node scripts/cli.js ${n} 'ARGS'`), `${n}: run line`);
    assert.ok(text.includes(String.raw`'\''`), `${n}: has the correct escape`);
    assert.ok(!text.includes("'''"), `${n}: no triple quote`);
    assert.ok(!text.includes('<$ARGUMENTS>'), `${n}: no angle brackets`);
  }
  assert.match(readFileSync(join(ROOT, '.claude', 'commands', 'undo.md'), 'utf8'), /git history is the backup/i);
});
t('package.json, .gitattributes, .gitignore are as specified', () => {
  assert.deepEqual(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')), { name: 'daily-progress', private: true, type: 'module', scripts: { test: 'node tests/run.js', validate: 'node scripts/validate.js' } });
  assert.equal(readFileSync(join(ROOT, '.gitattributes'), 'utf8'), '* text=auto eol=lf\n');
  const ig = readFileSync(join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(ig.includes('exports/') && ig.includes('.cache/'));
});

// ================================================================ PWA and glass layer

t('manifest has the required fields, icons exist and shortcuts point at hashes', () => {
  const m = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.name, 'Dash');
  assert.equal(m.short_name, 'Dash');
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'standalone');
  assert.equal(m.orientation, 'portrait');
  assert.match(m.background_color, /^#[0-9a-f]{6}$/i);
  assert.match(m.theme_color, /^#[0-9a-f]{6}$/i);
  const has = (size, purpose) => m.icons.some((i) => i.sizes === size && i.purpose === purpose && i.type === 'image/png');
  assert.ok(has('192x192', 'any') && has('512x512', 'any') && has('512x512', 'maskable'));
  for (const i of m.icons) assert.ok(existsSync(join(ROOT, i.src)), i.src);
  assert.deepEqual(m.shortcuts.map((x) => [x.name, x.url]), [['Today', './#today']]);
  for (const v of [m.start_url, m.scope, ...m.icons.map((i) => i.src), ...m.shortcuts.map((x) => x.url)]) assert.ok(!v.startsWith('/') && !/^https?:/.test(v), `relative: ${v}`);
});
t('service worker: every precache path exists, data is network-first, no silent skipWaiting', () => {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const list = sw.match(/const SHELL = \[([\s\S]*?)\];/)[1];
  const paths = [...list.matchAll(/'([^']+)'/g)].map((x) => x[1]);
  assert.ok(paths.length >= 12);
  for (const p of paths) assert.ok(p === './' ? existsSync(join(ROOT, 'index.html')) : existsSync(join(ROOT, p)), `missing precache path ${p}`);
  for (const f of readdirSync(join(ROOT, 'js'))) assert.ok(paths.includes(`js/${f}`), `js/${f} not precached`);
  assert.match(sw, /const CACHE = 'dp-v\d+'/);
  assert.match(sw, /data\/.*\.json/);
  assert.match(sw, /networkFirst\(request, keyFor\(url\), \{ flagOffline: true \}\)/);
  assert.match(sw, /SKIP_WAITING/);
  const before = sw.split("addEventListener('message'")[0];
  assert.ok(!/skipWaiting\(\)/.test(before), 'skipWaiting only inside the message handler');
});
t('asset URLs carry the service-worker version, so a deploy never mixes new and old files', () => {
  const v = readFileSync(join(ROOT, 'sw.js'), 'utf8').match(/const CACHE = 'dp-v(\d+)'/)[1];
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes(`href="css/style.css?v=${v}"`), 'css ?v matches sw.js');
  assert.ok(html.includes(`src="js/app.js?v=${v}"`), 'app.js ?v matches sw.js');
  const map = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports;
  for (const f of readdirSync(join(ROOT, 'js'))) assert.equal(map[`./js/${f}`], `./js/${f}?v=${v}`, `import map for js/${f}`);
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"'), 'import map before the module script');
});
t('index.html wires manifest, theme colours, icons, viewport-fit and the app registers the worker', () => {
  const h = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(h.includes('rel="manifest" href="manifest.webmanifest"'));
  assert.ok(h.includes('viewport-fit=cover'));
  assert.match(h, /name="theme-color"[^>]*media="\(prefers-color-scheme: light\)"/);
  assert.match(h, /name="theme-color"[^>]*media="\(prefers-color-scheme: dark\)"/);
  assert.ok(h.includes('href="icons/apple-touch-icon.png"') && h.includes('href="icons/favicon.svg"'));
  assert.ok(!/(?:href|src)="\//.test(h), 'no root-absolute URLs');
  assert.ok(readFileSync(join(ROOT, 'js', 'app.js'), 'utf8').includes("navigator.serviceWorker.register('./sw.js')"));
});
t('css: reduced motion block disables transitions, animations; fallback and safe areas exist', () => {
  const css = readFileSync(join(ROOT, 'css', 'style.css'), 'utf8');
  const i = css.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(i > 0, 'reduce block');
  const block = css.slice(i);
  assert.match(block, /transition:\s*none\s*!important/);
  assert.match(block, /animation:\s*none\s*!important/);
  assert.ok(css.includes('@supports not'));
  assert.ok(css.includes('-webkit-backdrop-filter: blur(20px) saturate(160%)'));
  assert.ok(css.includes('env(safe-area-inset-bottom)'));
  assert.equal((css.match(/backdrop-filter:/g) || []).length <= 12 * 2, true);
});

// ================================================================ run

let passed = 0;
const failures = [];
// ---------------------------------------------------------------- personal subjects and activities
t('terms: add a subject, it validates, re-adding a hidden one shows it again', () => {
  const base = S.DEFAULT_CONFIG;
  const r = S.addTerm(null, base, 'study', '  DCF  ');
  assert.equal(r.value, 'DCF');
  const cfg = S.mergeTerms(base, r.terms);
  assert.ok(cfg.subjects.some((s) => s.name === 'DCF' && s.custom && !s.hidden));
  const e = S.makeEntry({ category: 'study', subject: 'DCF', minutes: 30, date: '2026-12-05' }, S.parseNowOverride(NOW), 'browser');
  assert.deepEqual(S.validateEntry(e, { config: cfg, today: '2026-12-05' }), []);
  assert.equal(S.addTerm(r.terms, cfg, 'study', 'dcf').value, 'DCF', 'case-insensitive duplicate maps to the existing name');
  const h = S.hideTerm(r.terms, cfg, 'study', 'DCF');
  const hidden = S.mergeTerms(base, h.terms);
  assert.ok(!S.shownTerms(hidden.subjects).some((s) => s.name === 'DCF'), 'hidden from pickers');
  assert.deepEqual(S.validateEntry(e, { config: hidden, today: '2026-12-05' }), [], 'still valid once hidden');
  const back = S.addTerm(h.terms, hidden, 'study', 'DCF');
  assert.ok(!S.mergeTerms(base, back.terms).subjects.find((s) => s.name === 'DCF').hidden);
});
t('terms: career activities become slugs; empty or last-visible removals are refused', () => {
  const base = S.DEFAULT_CONFIG;
  const r = S.addTerm(null, base, 'career', 'Financial Modelling!');
  assert.equal(r.value, 'financial-modelling');
  assert.ok(S.addTerm(null, base, 'career', '  !! ').error);
  assert.ok(S.addTerm(null, base, 'study', '   ').error);
  assert.ok(S.addTerm(null, base, 'study', 'x'.repeat(41)).error);
  const one = { ...base, subjects: [{ name: 'Only', aliases: [] }] };
  assert.ok(S.hideTerm(null, S.mergeTerms(one, null), 'study', 'Only').error);
});
t('terms: normalizeTerms drops junk; configAccepting lets a synced entry through before its term arrives', () => {
  assert.deepEqual(S.normalizeTerms({ subjects: ['A', 'a', 7, ''], activities: ['Bad Id', 'ok-1'], hidden: ['nope', 'study:A'] }),
    { subjects: ['A'], activities: ['bad-id', 'ok-1'], hidden: ['study:A'] });
  assert.deepEqual(S.normalizeTerms('x'), { subjects: [], activities: [], hidden: [] });
  const e = S.makeEntry({ category: 'study', subject: 'Valuation', minutes: 20, date: '2026-12-05' }, S.parseNowOverride(NOW), 'browser');
  assert.ok(S.validateEntry(e, { config: S.DEFAULT_CONFIG, today: '2026-12-05' }).length > 0);
  assert.deepEqual(S.validateEntry(e, { config: S.configAccepting(S.DEFAULT_CONFIG, e), today: '2026-12-05' }), []);
});
t('targets: personal Study/Career targets layer on the config, sync inside terms and can be cleared', () => {
  const base = S.DEFAULT_CONFIG;
  const r = S.setTarget(null, 'study', 90);
  assert.deepEqual(r.terms.targets, { study: 90 });
  const cfg = S.mergeTerms(base, r.terms);
  assert.equal(cfg.targets.study, 90);
  assert.equal(cfg.targets.career, base.targets.career, 'career keeps the default');
  assert.equal(cfg.targets.exercise, base.targets.exercise);
  assert.deepEqual(S.validateConfig(cfg), []);
  assert.deepEqual(S.normalizeTerms(JSON.parse(JSON.stringify(r.terms))).targets, { study: 90 }, 'survives a JSON round trip (sync)');
  const both = S.setTarget(r.terms, 'career', 45);
  assert.deepEqual(both.terms.targets, { study: 90, career: 45 });
  const cleared = S.setTarget(both.terms, 'study', null);
  assert.deepEqual(cleared.terms.targets, { career: 45 });
  assert.ok(!('targets' in S.setTarget(cleared.terms, 'career', null).terms), 'no targets key once all are cleared');
  for (const bad of [0, 1441, 30.5, NaN]) assert.ok(S.setTarget(null, 'study', bad).error, `refuses ${bad}`);
  assert.ok(S.setTarget(null, 'exercise', 30).error);
  assert.ok(!('targets' in S.normalizeTerms({ targets: { study: -1, career: 'x', exercise: 30 } })), 'junk targets dropped');
});
t('brain dump: holds at most 5 short items, trims text, refuses junk, undo puts an item back in place', () => {
  let d = [];
  for (const [i, w] of ['call bank', '  buy   pens ', 'fix bike', 'email prof', 'tidy desk'].entries()) d = S.addDump(d, w, `id${i}aa`).dump;
  assert.equal(d.length, 5);
  assert.equal(d[1].text, 'buy pens');
  assert.ok(S.addDump(d, 'one more', 'id9aa').error, 'full at 5');
  assert.ok(S.addDump([], '   ', 'idxaa').error);
  assert.ok(S.addDump([], 'x'.repeat(81), 'idxaa').error);
  assert.ok(S.addDump(d.slice(0, 1), 'dup id', 'id0aa').error);
  const r = S.removeDump(d, 'id1aa').dump;
  assert.deepEqual(r.map((x) => x.id), ['id0aa', 'id2aa', 'id3aa', 'id4aa']);
  assert.deepEqual(S.restoreDump(r, d[1], 1).dump.map((x) => x.id), ['id0aa', 'id1aa', 'id2aa', 'id3aa', 'id4aa']);
  assert.deepEqual(S.normalizeDump([{ id: 'BAD', text: 'a' }, { id: 'okid', text: '' }, 'x', { id: 'good1', text: ' hi ' }]), [{ id: 'good1', text: 'hi' }]);
  assert.equal(S.normalizeDump(Array.from({ length: 9 }, (_, i) => ({ id: `abcd${i}`, text: 't' }))).length, 5);
});
t('Today and Progress say the week change the same way, in hours', async () => {
  const U = await import('../js/ui.js');
  // the dashboard counts Study and Career only; the 75 min of Exercise this week stays out
  const tracked = U.trackedOnly(fixtureData().entries);
  assert.ok(tracked.every((e) => e.category !== 'exercise'));
  const r = S.weekReport(tracked, '2026-12-05', '2026-12-05', CONFIG);
  const p = S.progressSummary(tracked, '2026-12-05');
  assert.equal(U.vsLastWeek(r.compare.delta, r.compare.lastMinutes), '+6h 10m vs last week');
  assert.equal(U.vsLastWeek(p.week.delta, p.week.lastMinutes), '+6h 10m vs last week');
  assert.equal(U.vsLastWeek(-30, 90), '−30m vs last week');
  assert.equal(U.vsLastWeek(0, 40), 'same as last week');
  assert.equal(U.vsLastWeek(0, 0), 'nothing last week either');
  assert.equal(U.fmtHM(r.totals.total), '7h');
  assert.equal(r.totals.total, r.days.reduce((s, d) => s + d.totals.study + d.totals.career, 0));
});

for (const { name, fn } of tests) {
  try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) {
    failures.push(name);
    console.log(`FAIL ${name}\n     ${String(e.message).split('\n').join('\n     ')}`);
  }
}
rmSync(TMP, { recursive: true, force: true });
console.log(`\nPASS ${passed}/${tests.length}`);
if (failures.length) { console.log(`FAILED:\n  ${failures.join('\n  ')}`); process.exit(1); }

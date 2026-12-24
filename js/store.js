// Pure data layer for Daily Progress. No DOM, no Node APIs. Browser and Node both import this.
// All local dates are YYYY-MM-DD strings in Asia/Jakarta; calendar math is integer-only.

export const TZ = 'Asia/Jakarta';
export const OFFSET = '+07:00';
export const CATEGORIES = ['study', 'exercise', 'career'];
export const INTENSITIES = ['low', 'med', 'high'];
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const DEFAULT_CONFIG = {
  version: 1,
  timezone: 'Asia/Jakarta',
  targets: { study: 120, exercise: 45, career: 60 },
  subjects: [
    { name: 'Loss Models', aliases: ['lm', 'loss'] },
    { name: 'Life Insurance', aliases: ['li', 'life'] },
    { name: 'Differential Equations', aliases: ['de', 'pde', 'diffeq'] },
    { name: 'Mathematical Statistics', aliases: ['ms', 'stat', 'stats'] },
  ],
  exerciseTypes: [
    { name: 'gym', aliases: ['weights', 'angkat'] },
    { name: 'run', aliases: ['lari', 'jogging'] },
    { name: 'walk', aliases: ['jalan'] },
    { name: 'swim', aliases: ['renang'] },
    { name: 'bike', aliases: ['sepeda', 'cycling'] },
  ],
  careerActivities: [
    { id: 'internship-application', aliases: ['intern', 'internship', 'magang', 'lamaran', 'apply'] },
    { id: 'case-competition', aliases: ['case', 'comp', 'kompetisi'] },
    { id: 'equity-research', aliases: ['er', 'equity', 'research'] },
    { id: 'cv', aliases: ['resume'] },
    { id: 'networking', aliases: ['net', 'nw'] },
  ],
  plan: {
    mon: [{ category: 'study', subject: 'Loss Models', minutes: 90 }, { category: 'exercise', minutes: 45 }, { category: 'career', minutes: 30 }],
    tue: [{ category: 'study', subject: 'Life Insurance', minutes: 90 }, { category: 'exercise', minutes: 30 }, { category: 'career', minutes: 30 }],
    wed: [{ category: 'study', subject: 'Differential Equations', minutes: 90 }, { category: 'career', minutes: 60 }],
    thu: [{ category: 'study', subject: 'Mathematical Statistics', minutes: 90 }, { category: 'exercise', minutes: 45 }, { category: 'career', minutes: 30 }],
    fri: [{ category: 'study', subject: 'Loss Models', minutes: 60 }, { category: 'study', subject: 'Life Insurance', minutes: 60 }, { category: 'exercise', minutes: 30 }],
    sat: [{ category: 'study', subject: 'Loss Models', minutes: 60 }, { category: 'exercise', minutes: 45 }, { category: 'career', minutes: 45 }],
    sun: [{ category: 'study', minutes: 60 }, { category: 'exercise', minutes: 30 }],
  },
};

// ---------------------------------------------------------------- dates

const pad = (n, w = 2) => String(n).padStart(w, '0');

const clockFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

/** Jakarta wall clock for an instant. The only place that reads the system clock. */
export function jakartaNow(instant = new Date()) {
  const p = {};
  for (const part of clockFormat.formatToParts(instant)) p[part.type] = part.value;
  const date = `${p.year}-${p.month}-${p.day}`;
  const time = `${p.hour}:${p.minute}:${p.second}`;
  return { date, time, iso: `${date}T${time}${OFFSET}` };
}

export function todayISO(instant) { return jakartaNow(instant).date; }

const NOW_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})\+07:00$/;

export function parseNowOverride(s) {
  const m = NOW_RE.exec(String(s ?? '').trim());
  if (!m) return null;
  if (!isValidISODate(m[1]) || !isValidTime(m[2])) return null;
  return { date: m[1], time: m[2], iso: `${m[1]}T${m[2]}${OFFSET}` };
}

function isValidTime(t) {
  const m = /^(\d{2}):(\d{2}):(\d{2})$/.exec(t);
  return !!m && +m[1] <= 23 && +m[2] <= 59 && +m[3] <= 59;
}

function rawDayNumber(y, m, d) {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function dayNumber(iso) {
  return rawDayNumber(+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10));
}

export function fromDayNumber(n) {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

export function isValidISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const m = +s.slice(5, 7);
  const d = +s.slice(8, 10);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  return fromDayNumber(dayNumber(s)) === s;
}

export function addDays(iso, n) { return fromDayNumber(dayNumber(iso) + n); }
/** a - b in days. */
export function diffDays(a, b) { return dayNumber(a) - dayNumber(b); }
/** Mon = 0 .. Sun = 6. */
export function weekdayIndex(iso) { return ((dayNumber(iso) % 7) + 7 + 3) % 7; }
export function weekdayKey(iso) { return WEEKDAYS[weekdayIndex(iso)]; }
export function weekStart(iso) { return addDays(iso, -weekdayIndex(iso)); }

export function dateRange(from, to) {
  const out = [];
  for (let n = dayNumber(from), end = dayNumber(to); n <= end; n++) out.push(fromDayNumber(n));
  return out;
}

export function roundHalfUp(x) { return Math.floor(x + 0.5); }

// ---------------------------------------------------------------- ids and entries

export function randBase36(len, rng = Math.random) {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(rng() * 36) % 36];
  return out;
}

export function makeId(nowIso, rng = Math.random) {
  const digits = nowIso.slice(0, 19).replace(/\D/g, '');
  return `${digits.slice(0, 8)}-${digits.slice(8, 14)}-${randBase36(4, rng)}`;
}

export function normalizeNotes(s) {
  return String(s ?? '').replace(/\s*[\r\n]+\s*/g, ' ').trim();
}

const ENTRY_KEY_ORDER = ['subject', 'topic', 'type', 'intensity', 'activity', 'output', 'notes'];

export function makeEntry(f, now, source, rng = Math.random) {
  const entry = {
    id: makeId(now.iso, rng),
    date: f.date,
    category: f.category,
    minutes: f.minutes,
  };
  for (const k of ENTRY_KEY_ORDER) {
    if (f[k] === undefined || f[k] === null) continue;
    const v = normalizeNotes(f[k]);
    if (v !== '') entry[k] = v;
  }
  if (f.deep === true && (f.category === 'study' || f.category === 'career')) entry.deep = true;
  entry.source = source;
  entry.createdAt = now.iso.slice(0, 19) + OFFSET;
  return entry;
}

// ---------------------------------------------------------------- parsing

const ok = (value) => ({ ok: true, value });
const fail = (error) => ({ ok: false, error });

export function parseDuration(text) {
  const raw = String(text ?? '');
  const s = raw.trim().toLowerCase();
  let minutes;
  let m;
  if ((m = /^(\d+)(?:m|min)?$/.exec(s))) {
    minutes = +m[1];
  } else if ((m = /^(\d+)[hj](\d{1,2})?$/.exec(s))) {
    const extra = m[2] === undefined ? 0 : +m[2];
    if (extra >= 60) return fail(cannotRead(raw));
    minutes = +m[1] * 60 + extra;
  } else if ((m = /^(\d+)[.,](\d+)[hj]$/.exec(s))) {
    minutes = Math.round(parseFloat(`${m[1]}.${m[2]}`) * 60);
  } else {
    return fail(cannotRead(raw));
  }
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    return fail(`duration must be 1-1440 minutes (got ${minutes}).`);
  }
  return ok(minutes);
}

function cannotRead(raw) {
  return `cannot read duration "${raw}". Use 90, 90m, 1h30, 1.5h, 2j or 1j30.`;
}

const canonOf = (item) => item.name ?? item.id;

/** Resolve a name or alias (case-insensitive) to the canonical name/id, or null. */
export function resolveAlias(text, list, key = 'name') {
  const t = squash(text);
  if (!t) return null;
  for (const item of list || []) {
    const canon = item[key] ?? canonOf(item);
    if (squash(canon) === t) return canon;
    if ((item.aliases || []).some((a) => squash(a) === t)) return canon;
  }
  return null;
}

/** Longest leading word sequence that resolves. Returns {canon, used} or null. */
function leadingMatch(words, list, key) {
  for (let j = words.length; j >= 1; j--) {
    const canon = resolveAlias(words.slice(0, j).join(' '), list, key);
    if (canon) return { canon, used: j };
  }
  return null;
}

function suggest(text, list) {
  const words = text.split(/\s+/).filter(Boolean);
  for (const t of [text, words[0], words.slice(0, 2).join(' ')]) {
    const c = t ? closestMatch(t, list) : null;
    if (c) return c;
  }
  return null;
}

export function levenshtein(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

const squash = (s) => String(s ?? '').toLowerCase().replace(/[\s_-]+/g, '');

/** candidates: strings, or config items ({name|id, aliases}). Returns the canonical string or null. */
export function closestMatch(text, candidates) {
  const input = squash(text);
  if (!input) return null;
  const items = (candidates || []).map((c) => (typeof c === 'string'
    ? { canon: c, terms: [squash(c)] }
    : { canon: canonOf(c), terms: [canonOf(c), ...(c.aliases || [])].map(squash) }));
  if (input.length >= 3) {
    for (const it of items) if (it.terms.some((t) => t.startsWith(input))) return it.canon;
  }
  const limit = Math.max(2, Math.floor(input.length / 3));
  let best = null;
  let bestD = Infinity;
  for (const it of items) {
    const d = Math.min(...it.terms.map((t) => levenshtein(input, t)));
    if (d < bestD) { bestD = d; best = it.canon; }
  }
  return bestD <= limit ? best : null;
}

const SEP_RE = / [-–—] /;

/**
 * Pull --yesterday, --date X, and a leading "kemarin" out of text.
 * @returns {{ok:true,value:{date:string,rest:string}}|{ok:false,error:string}}
 */
export function parseDateOptions(text, today) {
  let rest = String(text ?? '');
  let count = 0;
  let date = today;
  let relative = false;
  const km = /^\s*kemarin(?=\s|$)/i.exec(rest);
  if (km) { rest = rest.slice(km[0].length); count++; relative = true; }
  const y = /(^|\s)--yesterday(?=\s|$)/gi;
  const yMatches = rest.match(y);
  if (yMatches) { count += yMatches.length; relative = true; rest = rest.replace(y, ' '); }
  let explicit = null;
  const dRe = /(^|\s)--date(?:\s+(?!--)(\S+))?(?=\s|$)/gi;
  let dm;
  const dMatches = [];
  while ((dm = dRe.exec(rest))) dMatches.push(dm[2]);
  if (dMatches.length) {
    if (dMatches.some((v) => v === undefined)) return fail('--date needs a value (YYYY-MM-DD).');
    count += dMatches.length;
    explicit = dMatches[0];
    rest = rest.replace(dRe, ' ');
  }
  if (count > 1) return fail('conflicting date options; use only one of --date, --yesterday, kemarin.');
  if (relative) date = addDays(today, -1);
  if (explicit !== null) {
    if (!isValidISODate(explicit)) return fail(`invalid date "${explicit}". Use a real calendar date as YYYY-MM-DD.`);
    date = explicit;
  }
  if (date > today) return fail(`date ${date} is in the future (today is ${today}).`);
  return ok({ date, rest: rest.trim() });
}

const CATEGORY_ALIASES = {
  study: 'study', s: 'study', belajar: 'study',
  exercise: 'exercise', e: 'exercise', olahraga: 'exercise',
  career: 'career', c: 'career', karir: 'career', karier: 'career',
};
const INTENSITY_WORDS = { low: 'low', med: 'med', high: 'high', ringan: 'low', sedang: 'med', berat: 'high' };

const subjectNames = (config) => config.subjects.map((s) => s.name).join(', ');
function unknownSubject(text, config) {
  const close = suggest(text, config.subjects);
  return `unknown subject "${text}".${close ? ` Did you mean "${close}"?` : ''} Valid: ${subjectNames(config)}.`;
}
function unknownActivity(text, config) {
  const close = suggest(text, config.careerActivities);
  return `unknown career activity "${text}".${close ? ` Did you mean "${close}"?` : ''} Valid: ${activityIds(config)}.`;
}
const activityIds = (config) => config.careerActivities.map((a) => a.id).join(', ');

function lengthError(field, value, max) {
  if (value !== undefined && value.length > max) {
    const verb = field === 'notes' ? 'are' : 'is';
    return `${field} ${verb} ${value.length} characters; the maximum is ${max}.`;
  }
  return null;
}

/** Deterministic /log grammar (SPEC 4.1). Returns Result<{entry}>; errors have no "ERROR: " prefix. */
export function parseLogLine(line, config, now, rng = Math.random) {
  const m = /^\s*(\S+)\s+(\S+)(?:\s+([\s\S]*))?$/.exec(String(line ?? ''));
  if (!m) return fail('usage: /log <category> <duration> <details> [--yesterday | --date YYYY-MM-DD]');
  const catWord = m[1];
  const category = CATEGORY_ALIASES[catWord.toLowerCase()];
  if (!category) return fail(`unknown category "${catWord}". Use study (s, belajar), exercise (e, olahraga) or career (c, karir).`);
  let durText = m[2];
  let after = m[3] ?? '';
  const um0 = /^\d+(?:[.,]\d+)?$/.test(durText) ? /^(jam|menit|min|mins|minute|minutes|h|hour|hours)(?=\s|$)/i.exec(after) : null;
  if (um0) {
    durText += /^(jam|h|hour|hours)$/i.test(um0[1]) ? 'h' : 'm';
    after = after.slice(um0[0].length).trim();
  }
  const dur = parseDuration(durText);
  if (!dur.ok) return dur;
  const dates = parseDateOptions(after, now.date);
  if (!dates.ok) return dates;
  const { date, rest } = dates.value;
  const f = { category, minutes: dur.value, date };

  if (category === 'study') {
    const bar = rest.indexOf('|');
    const left = (bar === -1 ? rest : rest.slice(0, bar)).trim();
    if (bar !== -1) f.notes = rest.slice(bar + 1);
    const sep = SEP_RE.exec(left);
    let subject;
    if (sep) {
      const subjectText = left.slice(0, sep.index).trim();
      f.topic = left.slice(sep.index + sep[0].length);
      if (!subjectText) return fail(`study needs a subject. Valid: ${subjectNames(config)}.`);
      subject = resolveAlias(subjectText, config.subjects, 'name');
      if (!subject) return fail(unknownSubject(subjectText, config));
    } else {
      const words = left.split(/\s+/).filter(Boolean);
      if (!words.length) return fail(`study needs a subject. Valid: ${subjectNames(config)}.`);
      const lm = leadingMatch(words, config.subjects, 'name');
      if (!lm) return fail(unknownSubject(words.join(' '), config));
      subject = lm.canon;
      if (lm.used < words.length) f.topic = words.slice(lm.used).join(' ');
    }
    f.subject = subject;
  } else if (category === 'exercise') {
    const bar = rest.indexOf('|');
    const left = (bar === -1 ? rest : rest.slice(0, bar)).trim();
    if (bar !== -1) f.notes = rest.slice(bar + 1);
    const words = [];
    const found = [];
    for (const w of left.split(/\s+/).filter(Boolean)) {
      const lw = w.toLowerCase();
      if (INTENSITY_WORDS[lw]) { const v = INTENSITY_WORDS[lw]; if (!found.includes(v)) found.push(v); } else words.push(w);
    }
    if (found.length > 1) {
      const ordered = INTENSITIES.filter((i) => found.includes(i));
      return fail(`more than one intensity given (${ordered.join(', ')}). Use one of low, med, high, ringan, sedang, berat.`);
    }
    if (found.length) f.intensity = found[0];
    if (!words.length) return fail('exercise needs a type (for example gym or run).');
    const lm = leadingMatch(words, config.exerciseTypes || [], 'name');
    const used = lm ? lm.used : 1;
    f.type = lm ? lm.canon : words[0].toLowerCase();
    const extra = words.slice(used).join(' ');
    f.notes = [extra, f.notes === undefined ? '' : normalizeNotes(f.notes)].filter(Boolean).join(' | ');
    if (!f.notes) delete f.notes;
  } else {
    let text = rest;
    const urlRe = /https?:\/\/[^\s<>"]+/;
    const um = urlRe.exec(text);
    if (um) {
      f.output = um[0].replace(/[.,;:)]+$/, '');
      text = text.slice(0, um.index) + ' ' + text.slice(um.index + um[0].length);
    }
    text = text.replace(/\s+/g, ' ').trim();
    const sep = SEP_RE.exec(text);
    let activity;
    if (sep) {
      const actText = text.slice(0, sep.index).trim();
      f.notes = text.slice(sep.index + sep[0].length);
      if (!actText) return fail(`career needs an activity. Valid: ${activityIds(config)}.`);
      activity = resolveAlias(actText, config.careerActivities, 'id');
      if (!activity) return fail(unknownActivity(actText, config));
    } else {
      const words = text.split(/\s+/).filter(Boolean);
      if (!words.length) return fail(`career needs an activity. Valid: ${activityIds(config)}.`);
      const lm = leadingMatch(words, config.careerActivities, 'id');
      if (!lm) return fail(unknownActivity(words.join(' '), config));
      activity = lm.canon;
      if (lm.used < words.length) f.notes = words.slice(lm.used).join(' ');
    }
    f.activity = activity;
  }

  for (const k of ['notes', 'topic', 'output']) if (f[k] !== undefined) f[k] = normalizeNotes(f[k]);
  const limits = [['topic', 80], ['type', 40], ['output', 300], ['notes', 280]];
  for (const [k, max] of limits) {
    const e = lengthError(k, f[k], max);
    if (e) return fail(e);
  }
  return ok({ entry: makeEntry(f, now, 'cli', rng) });
}

// ---------------------------------------------------------------- validation

const ID_RE = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-[0-9a-z]{4}$/;
const CREATED_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})\+07:00$/;
const FIELDS_COMMON = ['id', 'date', 'category', 'minutes', 'notes', 'source', 'createdAt', 'sample'];
const FIELDS_BY_CATEGORY = {
  study: ['subject', 'topic', 'deep'],
  exercise: ['type', 'intensity'],
  career: ['activity', 'output', 'deep'],
};
const ALL_FIELDS = new Set([...FIELDS_COMMON, ...Object.values(FIELDS_BY_CATEGORY).flat()]);

const show = (v) => (v === undefined ? 'undefined' : JSON.stringify(v));
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** @returns {{path:string,message:string}[]} paths are field names (no "entries[i]." prefix). */
export function validateEntry(e, ctx = {}) {
  const errs = [];
  const err = (path, message) => errs.push({ path, message });
  if (!isPlain(e)) return [{ path: '', message: 'must be an object' }];
  const config = ctx.config || DEFAULT_CONFIG;
  const today = ctx.today || todayISO();
  const cat = CATEGORIES.includes(e.category) ? e.category : null;

  for (const k of Object.keys(e)) {
    if (!ALL_FIELDS.has(k)) err(k, 'unknown field');
    else if (cat && !FIELDS_COMMON.includes(k) && !FIELDS_BY_CATEGORY[cat].includes(k)) {
      err(k, `not allowed for ${cat} entries`);
    }
  }

  // id and createdAt
  const idm = typeof e.id === 'string' ? ID_RE.exec(e.id) : null;
  const dateOfId = idm ? `${idm[1]}-${idm[2]}-${idm[3]}` : null;
  if (!idm) err('id', `must look like yyyymmdd-hhmmss-xxxx (got ${show(e.id)})`);
  else if (!isValidISODate(dateOfId) || !isValidTime(`${idm[4]}:${idm[5]}:${idm[6]}`)) err('id', `contains an invalid date or time (got ${show(e.id)})`);
  const cm = typeof e.createdAt === 'string' ? CREATED_RE.exec(e.createdAt) : null;
  if (!cm) err('createdAt', `must look like YYYY-MM-DDTHH:mm:ss+07:00 (got ${show(e.createdAt)})`);
  else if (!isValidISODate(cm[1]) || !isValidTime(cm[2])) err('createdAt', `is not a real date and time (got ${show(e.createdAt)})`);
  else if (idm && e.id.slice(0, 15) !== e.createdAt.slice(0, 19).replace(/\D/g, '').replace(/^(\d{8})/, '$1-')) {
    err('id', `must match createdAt ${e.createdAt} (got ${e.id})`);
  }

  // date
  if (typeof e.date !== 'string' || !isValidISODate(e.date)) err('date', `must be a real calendar date as YYYY-MM-DD (got ${show(e.date)})`);
  else if (e.date > today) err('date', `${e.date} is in the future (today is ${today})`);

  if (!cat) err('category', `must be one of ${CATEGORIES.join(', ')} (got ${show(e.category)})`);

  if (typeof e.minutes !== 'number' || !Number.isInteger(e.minutes) || e.minutes < 1 || e.minutes > 1440) {
    err('minutes', `must be an integer 1-1440 (got ${show(e.minutes)})`);
  }

  const str = (k, min, max, extra) => {
    const v = e[k];
    if (typeof v !== 'string') return err(k, `must be a string (got ${show(v)})`);
    if (v.length < min || v.length > max) return err(k, `must be ${min}-${max} characters (got ${v.length})`);
    if (extra) extra(v);
  };

  if (cat === 'study') {
    const names = config.subjects.map((s) => s.name);
    if (e.subject === undefined) err('subject', 'is required for study entries');
    else if (!names.includes(e.subject)) err('subject', `must be one of the configured subjects: ${names.join(', ')} (got ${show(e.subject)})`);
    if (e.topic !== undefined) str('topic', 1, 80);
  } else if (cat === 'exercise') {
    if (e.type === undefined) err('type', 'is required for exercise entries');
    else str('type', 1, 40, (v) => { if (v !== v.trim().toLowerCase()) err('type', 'must be lowercase with no leading or trailing spaces'); });
    if (e.intensity !== undefined && !INTENSITIES.includes(e.intensity)) err('intensity', `must be one of ${INTENSITIES.join(', ')} (got ${show(e.intensity)})`);
  } else if (cat === 'career') {
    const ids = config.careerActivities.map((a) => a.id);
    if (e.activity === undefined) err('activity', 'is required for career entries');
    else if (!ids.includes(e.activity)) err('activity', `must be one of the configured activities: ${ids.join(', ')} (got ${show(e.activity)})`);
    if (e.output !== undefined) {
      if (typeof e.output !== 'string' || !/^https?:\/\/\S+$/.test(e.output) || e.output.length > 300) {
        err('output', `must be an http(s) URL of at most 300 characters (got ${show(e.output)})`);
      }
    }
  }
  if (e.notes !== undefined) str('notes', 1, 280);
  if (e.source !== 'cli' && e.source !== 'browser') err('source', `must be cli or browser (got ${show(e.source)})`);
  if (e.sample !== undefined && typeof e.sample !== 'boolean') err('sample', `must be a boolean (got ${show(e.sample)})`);
  if (e.deep !== undefined && e.deep !== true) err('deep', `must be true when present (got ${show(e.deep)})`);
  return errs;
}

export function validateData(data, ctx = {}) {
  const errors = [];
  if (!isPlain(data)) return { ok: false, errors: [{ path: '', message: 'must be an object {"version":1,"entries":[...]}' }] };
  for (const k of Object.keys(data)) if (k !== 'version' && k !== 'entries') errors.push({ path: k, message: 'unknown top-level key' });
  if (data.version !== 1) errors.push({ path: 'version', message: `must be 1 (got ${show(data.version)})` });
  if (!Array.isArray(data.entries)) {
    errors.push({ path: 'entries', message: 'must be an array' });
    return { ok: false, errors };
  }
  const seen = new Map();
  data.entries.forEach((e, i) => {
    for (const x of validateEntry(e, ctx)) {
      errors.push({ path: x.path ? `entries[${i}].${x.path}` : `entries[${i}]`, message: x.message });
    }
    if (isPlain(e) && typeof e.id === 'string') {
      if (seen.has(e.id)) errors.push({ path: `entries[${i}].id`, message: `duplicate id ${e.id} (also entries[${seen.get(e.id)}])` });
      else seen.set(e.id, i);
    }
  });
  return { ok: errors.length === 0, errors };
}

const ALIAS_RE = /^[a-z0-9]+$/;

function checkTerms(list, label, key, errs, idRe) {
  const seen = new Map();
  list.forEach((item, i) => {
    const base = `${label}[${i}]`;
    if (!isPlain(item)) return errs.push({ path: base, message: 'must be an object' });
    const canon = item[key];
    if (typeof canon !== 'string' || canon.length < 1 || canon.length > 80) errs.push({ path: `${base}.${key}`, message: 'must be a string of 1-80 characters' });
    else if (idRe && !idRe.test(canon)) errs.push({ path: `${base}.${key}`, message: `must match ${idRe}` });
    if (!Array.isArray(item.aliases) || item.aliases.some((a) => typeof a !== 'string')) {
      errs.push({ path: `${base}.aliases`, message: 'must be an array of strings' });
    }
    const terms = [['name', canon], ...(Array.isArray(item.aliases) ? item.aliases.map((a, j) => [`aliases[${j}]`, a]) : [])];
    for (const [where, t] of terms) {
      if (typeof t !== 'string') continue;
      if (where !== 'name' && !ALIAS_RE.test(t)) errs.push({ path: `${base}.${where}`, message: `alias must be lowercase letters and digits only (got ${show(t)})` });
      const sq = squash(t);
      if (seen.has(sq)) errs.push({ path: `${base}.${where === 'name' ? key : where}`, message: `duplicate name or alias ${show(t)} (also ${seen.get(sq)})` });
      else seen.set(sq, `${base}.${where === 'name' ? key : where}`);
    }
  });
}

export function validateConfig(cfg) {
  const errs = [];
  const err = (path, message) => errs.push({ path, message });
  if (!isPlain(cfg)) return [{ path: '', message: 'must be an object' }];
  if (cfg.version !== 1) err('version', `must be 1 (got ${show(cfg.version)})`);
  if (cfg.timezone !== TZ) err('timezone', `must be "${TZ}" (got ${show(cfg.timezone)})`);
  if (!isPlain(cfg.targets)) err('targets', 'must be an object');
  else {
    for (const k of Object.keys(cfg.targets)) if (!CATEGORIES.includes(k)) err(`targets.${k}`, 'unknown category');
    for (const c of CATEGORIES) {
      const v = cfg.targets[c];
      if (!Number.isInteger(v) || v < 1 || v > 1440) err(`targets.${c}`, `must be an integer 1-1440 (got ${show(v)})`);
    }
  }
  if (!Array.isArray(cfg.subjects) || cfg.subjects.length < 1) err('subjects', 'must be an array with at least 1 item');
  else {
    checkTerms(cfg.subjects, 'subjects', 'name', errs);
  }
  if (cfg.exerciseTypes !== undefined) {
    if (!Array.isArray(cfg.exerciseTypes)) err('exerciseTypes', 'must be an array');
    else {
      checkTerms(cfg.exerciseTypes, 'exerciseTypes', 'name', errs);
      cfg.exerciseTypes.forEach((t, i) => {
        if (isPlain(t) && typeof t.name === 'string' && t.name !== t.name.toLowerCase()) err(`exerciseTypes[${i}].name`, 'must be lowercase');
      });
    }
  }
  if (!Array.isArray(cfg.careerActivities) || cfg.careerActivities.length < 1) err('careerActivities', 'must be an array with at least 1 item');
  else checkTerms(cfg.careerActivities, 'careerActivities', 'id', errs, /^[a-z0-9-]+$/);
  if (!isPlain(cfg.plan)) err('plan', 'must be an object');
  else {
    for (const k of Object.keys(cfg.plan)) if (!WEEKDAYS.includes(k)) err(`plan.${k}`, 'unknown weekday key');
    const subjectList = Array.isArray(cfg.subjects) ? cfg.subjects.map((s) => s && s.name) : [];
    for (const d of WEEKDAYS) {
      const items = cfg.plan[d];
      if (!Array.isArray(items)) { err(`plan.${d}`, 'must be an array'); continue; }
      items.forEach((it, i) => {
        const p = `plan.${d}[${i}]`;
        if (!isPlain(it)) return err(p, 'must be an object');
        for (const k of Object.keys(it)) if (!['category', 'subject', 'minutes'].includes(k)) err(`${p}.${k}`, 'unknown field');
        if (!CATEGORIES.includes(it.category)) err(`${p}.category`, `must be one of ${CATEGORIES.join(', ')}`);
        if (!Number.isInteger(it.minutes) || it.minutes < 1 || it.minutes > 1440) err(`${p}.minutes`, `must be an integer 1-1440 (got ${show(it.minutes)})`);
        if (it.subject !== undefined) {
          if (it.category !== 'study') err(`${p}.subject`, 'only allowed when category is study');
          else if (!subjectList.includes(it.subject)) err(`${p}.subject`, `must be a configured subject (got ${show(it.subject)})`);
        }
      });
    }
  }
  return errs;
}

// ---------------------------------------------------------------- data ops

// Stable: entries with equal createdAt keep their file order, so the last one is the most recently appended.
const byCreated = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

export function sortEntries(entries) { return [...entries].sort(byCreated); }

export function fingerprint(e) {
  return [e.date, e.category, e.minutes, e.subject ?? e.type ?? e.activity ?? '', e.notes ?? ''].join('|');
}

export function mergeEntries(data, incoming) {
  const existing = [...data.entries];
  const ids = new Set(existing.map((e) => e.id));
  const prints = new Map();
  for (const e of existing) if (!prints.has(fingerprint(e))) prints.set(fingerprint(e), e.id);
  const added = [];
  const skipped = [];
  for (const entry of incoming) {
    if (ids.has(entry.id)) { skipped.push({ entry, reason: 'duplicate', of: entry.id }); continue; }
    const fp = fingerprint(entry);
    if (prints.has(fp)) { skipped.push({ entry, reason: 'probable', of: prints.get(fp) }); continue; }
    added.push(entry);
    ids.add(entry.id);
    prints.set(fp, entry.id);
  }
  return { data: { ...data, entries: sortEntries([...existing, ...added]) }, added, skipped };
}

export function removeLast(data) {
  if (!data.entries.length) return { data, removed: null };
  let idx = 0;
  data.entries.forEach((e, i) => { if (e.createdAt >= data.entries[idx].createdAt) idx = i; });
  const removed = data.entries[idx];
  return { data: { ...data, entries: data.entries.filter((_, i) => i !== idx) }, removed };
}

/** Union by id; committed copy wins. Accepts entry arrays or data objects. */
export function combine(committed, pending) {
  const a = Array.isArray(committed) ? committed : committed?.entries || [];
  const b = Array.isArray(pending) ? pending : pending?.entries || [];
  const ids = new Set(a.map((e) => e.id));
  return sortEntries([...a, ...b.filter((e) => !ids.has(e.id))]);
}

// ---------------------------------------------------------------- aggregation

const zeroTotals = () => ({ study: 0, exercise: 0, career: 0, total: 0 });

export function totalsByDate(entries) {
  const map = new Map();
  for (const e of entries) {
    let t = map.get(e.date);
    if (!t) { t = zeroTotals(); map.set(e.date, t); }
    t[e.category] += e.minutes;
    t.total += e.minutes;
  }
  return map;
}

/** Minutes per subject / activity / exercise type between two dates (inclusive), most first. */
export function timeByItem(entries, from, to) {
  const map = new Map();
  for (const e of entries) {
    if (e.date < from || e.date > to) continue;
    const name = e.subject || e.activity || e.type || CAT_FALLBACK[e.category];
    const k = `${e.category}\u0000${name}`;
    const row = map.get(k) || { category: e.category, name, minutes: 0 };
    row.minutes += e.minutes;
    map.set(k, row);
  }
  return [...map.values()].sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
}
const CAT_FALLBACK = { study: 'Study', career: 'Career', exercise: 'Exercise' };

/**
 * Numbers for the Progress tab. week: this week so far against the same days of last week.
 * best: the biggest day ever. avg: last 30 days (today included) per day, plus how many of them had time.
 */
export function progressSummary(entries, today) {
  const byDate = totalsByDate(entries);
  const start = weekStart(today);
  const k = dayNumber(today) - dayNumber(start);
  const thisW = sumRange(byDate, start, today);
  const lastW = sumRange(byDate, addDays(start, -7), addDays(start, -7 + k));
  let best = null;
  for (const [date, t] of byDate) if (date <= today && t.total > 0 && (!best || t.total > best.minutes || (t.total === best.minutes && date > best.date))) best = { date, minutes: t.total };
  const from30 = addDays(today, -29);
  let sum30 = 0;
  let active30 = 0;
  for (const d of dateRange(from30, today)) { const m = byDate.get(d)?.total || 0; sum30 += m; if (m > 0) active30++; }
  return {
    week: { minutes: thisW, lastMinutes: lastW, delta: thisW - lastW },
    best,
    avg: { minutes: Math.round(sum30 / 30), activeDays: active30 },
    monthFrom: today.slice(0, 8) + '01',
  };
}

/**
 * Weekly review: this week so far vs the same days of last week (Mon..today vs Mon..same weekday),
 * the same days as weekReport().compare and progressSummary().week.
 * cats = categories to show. Items are study subjects and career activities; `moved` lists the ones whose
 * minutes changed most (largest absolute change first, then name), at most `limit`.
 */
export function weeklyReview(entries, today, { cats = ['study', 'career'], limit = 3 } = {}) {
  const from = weekStart(today);
  const k = dayNumber(today) - dayNumber(from);
  const lastFrom = addDays(from, -7);
  const lastTo = addDays(lastFrom, k);
  const inNow = (d) => d >= from && d <= today;
  const inLast = (d) => d >= lastFrom && d <= lastTo;
  const rows = cats.map((category) => ({ category, now: 0, last: 0 }));
  const byCat = new Map(rows.map((r) => [r.category, r]));
  const items = new Map();
  const daysNow = new Set();
  const daysLast = new Set();
  for (const e of entries) {
    const row = byCat.get(e.category);
    if (!row || !(e.minutes > 0)) continue;
    const side = inNow(e.date) ? 'now' : inLast(e.date) ? 'last' : null;
    if (!side) continue;
    row[side] += e.minutes;
    (side === 'now' ? daysNow : daysLast).add(e.date);
    const name = e.category === 'study' ? e.subject : e.category === 'career' ? e.activity : e.type;
    if (!name) continue;
    const key = `${e.category}:${name}`;
    const it = items.get(key) || { category: e.category, name, now: 0, last: 0 };
    it[side] += e.minutes;
    items.set(key, it);
  }
  for (const r of rows) r.delta = r.now - r.last;
  const now = rows.reduce((a, r) => a + r.now, 0);
  const last = rows.reduce((a, r) => a + r.last, 0);
  const moved = [...items.values()].map((it) => ({ ...it, delta: it.now - it.last })).filter((it) => it.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).slice(0, limit);
  return {
    from, to: today, lastFrom, lastTo, days: k + 1,
    total: { now, last, delta: now - last },
    rows, moved,
    activeDays: { now: daysNow.size, last: daysLast.size },
  };
}

export function dayTotals(entries, date) {
  return totalsByDate(entries.filter((e) => e.date === date)).get(date) || zeroTotals();
}

export function planStatus(entries, date, config = DEFAULT_CONFIG) {
  const day = entries.filter((e) => e.date === date);
  return (config.plan[weekdayKey(date)] || []).map((item) => {
    const logged = day
      .filter((e) => e.category === item.category && (!item.subject || e.subject === item.subject))
      .reduce((s, e) => s + e.minutes, 0);
    return { item, logged, done: logged >= item.minutes };
  });
}

function sumRange(byDate, from, to) {
  let s = 0;
  for (const d of dateRange(from, to)) s += byDate.get(d)?.total || 0;
  return s;
}

export function weekReport(entries, anchor, today, config = DEFAULT_CONFIG) {
  const start = weekStart(anchor);
  const end = addDays(start, 6);
  const byDate = totalsByDate(entries);
  const days = dateRange(start, end).map((date) => {
    const future = date > today;
    return { date, key: weekdayKey(date), future, totals: future ? zeroTotals() : { ...(byDate.get(date) || zeroTotals()) } };
  });
  const totals = zeroTotals();
  for (const d of days) for (const k of Object.keys(totals)) totals[k] += d.totals[k];
  const dt = config.targets;
  const targets = { study: dt.study * 7, exercise: dt.exercise * 7, career: dt.career * 7 };
  targets.total = targets.study + targets.exercise + targets.career;
  const pct = {};
  for (const k of Object.keys(targets)) pct[k] = roundHalfUp((100 * totals[k]) / targets[k]);

  const isCurrent = start <= today && today <= end;
  const lastStart = addDays(start, -7);
  let compare;
  if (isCurrent) {
    const k = weekdayIndex(today);
    compare = { kind: 'sameDays', thisFrom: start, thisTo: addDays(start, k), lastFrom: lastStart, lastTo: addDays(lastStart, k) };
  } else {
    compare = { kind: 'previousWeek', thisFrom: start, thisTo: end, lastFrom: lastStart, lastTo: addDays(lastStart, 6) };
  }
  compare.thisMinutes = sumRange(byDate, compare.thisFrom, compare.thisTo);
  compare.lastMinutes = sumRange(byDate, compare.lastFrom, compare.lastTo);
  compare.delta = compare.thisMinutes - compare.lastMinutes;
  if (compare.lastMinutes === 0) compare.pctText = compare.thisMinutes > 0 ? 'new' : '0%';
  else {
    const p = roundHalfUp((compare.delta / compare.lastMinutes) * 100);
    compare.pctText = `${p >= 0 ? '+' : ''}${p}%`;
  }

  const subj = new Map();
  for (const e of entries) {
    if (e.category === 'study' && e.subject && e.date >= start && e.date <= end) subj.set(e.subject, (subj.get(e.subject) || 0) + e.minutes);
  }
  let topSubject = null;
  for (const [name, minutes] of [...subj].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
    topSubject = { name, minutes, pct: roundHalfUp((100 * minutes) / totals.study) };
    break;
  }

  const yesterday = addDays(today, -1);
  const lastDay = yesterday < end ? yesterday : end;
  const missed = lastDay >= start ? dateRange(start, lastDay).filter((d) => !(byDate.get(d)?.total > 0)) : [];
  return { start, end, isCurrent, days, totals, targets, pct, compare, topSubject, missed };
}

/** Days in a row with any logged minutes, ending today (or yesterday while today is still empty). */
export function activeStreak(entries, today) {
  const days = new Set(entries.filter((e) => e.date <= today && e.minutes > 0).map((e) => e.date));
  let n = 0;
  for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) n++;
  return n;
}

export function streaks(entries, today) {
  const cats = {};
  for (const c of CATEGORIES) cats[c] = new Set();
  for (const e of entries) if (e.date <= today && e.minutes > 0) cats[e.category].add(e.date);
  const all = new Set([...cats.study].filter((d) => cats.exercise.has(d) && cats.career.has(d)));
  const calc = (set) => {
    const todayLogged = set.has(today);
    let current = 0;
    for (let d = todayLogged ? today : addDays(today, -1); set.has(d); d = addDays(d, -1)) current++;
    const sorted = [...set].sort();
    let longest = 0;
    let run = 0;
    for (let i = 0; i < sorted.length; i++) {
      run = i > 0 && diffDays(sorted[i], sorted[i - 1]) === 1 ? run + 1 : 1;
      if (run > longest) longest = run;
    }
    return { current, longest, todayLogged };
  };
  return { study: calc(cats.study), exercise: calc(cats.exercise), career: calc(cats.career), all: calc(all) };
}

/** Fixed hour bands: 0 | under 2h | 2-4h | 4-6h | 6-8h | 8h+ (levels 0..5). */
export const HEAT_BANDS = [120, 240, 360, 480];
export function heatLevel(total) {
  if (!(total > 0)) return 0;
  const i = HEAT_BANDS.findIndex((b) => total < b);
  return i === -1 ? HEAT_BANDS.length + 1 : i + 1;
}

/** Add n months to 'YYYY-MM'. */
export function addMonths(month, n) {
  const k = +month.slice(0, 4) * 12 + (+month.slice(5, 7) - 1) + n;
  return `${String(Math.floor(k / 12)).padStart(4, '0')}-${String((k % 12) + 1).padStart(2, '0')}`;
}
export const monthEnd = (month) => addDays(`${addMonths(month, 1)}-01`, -1);

/** Study-hours calendar: blanks before day 1 (Monday first) and one cell per day of 'YYYY-MM'. */
export function monthCells(entries, month, today) {
  const byDate = totalsByDate(entries);
  const first = `${month}-01`;
  return {
    lead: weekdayIndex(first),
    days: dateRange(first, monthEnd(month)).map((date) => {
      const total = byDate.get(date)?.total || 0;
      return { date, total, level: heatLevel(total), future: date > today };
    }),
  };
}

/** Totals for the day, its Mon-Sun week or its month. days = days so far in the period, active = days with time. */
export function periodReport(entries, date, mode, today) {
  const from = mode === 'day' ? date : mode === 'week' ? weekStart(date) : `${date.slice(0, 7)}-01`;
  const to = mode === 'day' ? date : mode === 'week' ? addDays(from, 6) : monthEnd(date.slice(0, 7));
  const inside = entries.filter((e) => e.date >= from && e.date <= to && e.minutes > 0);
  const last = to < today ? to : today;
  return {
    mode, from, to,
    total: inside.reduce((n, e) => n + e.minutes, 0),
    active: new Set(inside.map((e) => e.date)).size,
    days: last < from ? 0 : diffDays(last, from) + 1,
    items: timeByItem(inside, from, to),
  };
}

// ---------------------------------------------------------------- timer
// One timer per person, shared by every device (user_state.deep). State:
//   date    the day `carry` belongs to
//   secs    always 0; above 0 comes from a version before v55 that stopped a session and did not save it
//   parts   only from the desktop circle: [start, seconds] of sessions it stopped. Dash saves them and drops the field
//   since   start of the running session in Jakarta seconds, or null
//   target  {category, detail}
//   carry   seconds under a full minute per subject on `date`, e.g. {'study:Loss Models': 42}
//   ended   `since` of the last closed session; at = when the last action happened
//   done    `since` of the last 20 closed sessions, so a device that was away can tell a closed session from an unknown one
// Nothing is written by a tick, at midnight or on wake: days are cut when a session closes.

const DAY_SECS = 86400;
/** Longest run that counts. A timer left on overnight or for days stops counting here. */
export const MAX_RUN = 12 * 3600;
const two = (n) => String(n).padStart(2, '0');

/** Seconds on the Jakarta wall clock since 1970-01-01 00:00, from {date, time}. */
export function toSecs({ date, time }) {
  const [h, m, s] = time.split(':').map(Number);
  return dayNumber(date) * DAY_SECS + h * 3600 + m * 60 + s;
}
export function fromSecs(n) {
  const d = Math.floor(n / DAY_SECS);
  const r = n - d * DAY_SECS;
  const date = fromDayNumber(d);
  const time = `${two(Math.floor(r / 3600))}:${two(Math.floor(r / 60) % 60)}:${two(r % 60)}`;
  return { date, time, iso: `${date}T${time}${OFFSET}` };
}
export const timerKey = (target) => `${target.category}:${target.detail}`;
export const timerTarget = (key) => { const i = key.indexOf(':'); return { category: key.slice(0, i), detail: key.slice(i + 1) }; };

/** The same start and subject give the same entry id on every device, so one session is never saved twice. */
export function sessionId(from, key) {
  let h = 0;
  for (const c of key) h = (h * 31 + c.codePointAt(0)) % 1679616;
  return makeId(fromSecs(from).iso, () => 0).slice(0, 16) + h.toString(36).padStart(4, '0');
}

export const emptyTimer = (date) => ({ date, secs: 0, since: null, target: null, carry: {}, ended: 0, at: 0, done: [] });
const DONE_MAX = 20;
const addDone = (a, b) => [...new Set([...a, ...b])].sort((x, y) => x - y).slice(-DONE_MAX);

/** Entries for a session [from, to), cut at each midnight; seconds under a minute roll on. */
function sessionEntries(from, to, target, carry) {
  const end = Math.min(Math.max(from, to), from + MAX_RUN);
  const key = timerKey(target);
  const entries = [];
  let rest = carry;
  let date = fromSecs(from).date;
  for (let a = from; a < end;) {
    const b = Math.min(end, (Math.floor(a / DAY_SECS) + 1) * DAY_SECS);
    const t = b - a + rest;
    const minutes = Math.floor(t / 60);
    rest = t % 60;
    date = fromSecs(a).date;
    if (minutes) {
      const detail = target.category === 'study' ? { subject: target.detail } : { activity: target.detail };
      entries.push({ ...makeEntry({ date, category: target.category, minutes, deep: true, ...detail }, fromSecs(a), 'browser'), id: sessionId(a, key) });
    }
    a = b;
  }
  return { entries, rest, date };
}

function closeSession(st, from, to, at) {
  const key = timerKey(st.target);
  const today = fromSecs(at).date;
  const r = sessionEntries(from, to, st.target, fromSecs(from).date === st.date ? st.carry[key] || 0 : 0);
  const carry = st.date === today ? { ...st.carry } : {};
  delete carry[key];
  if (r.rest && r.date === today) carry[key] = r.rest;
  return { state: { ...st, date: today, secs: 0, since: null, carry, ended: Math.max(st.ended, from), at, done: addDone(st.done, [from]) }, entries: r.entries };
}

const okTimerTarget = (t) => !!t && (t.category === 'study' || t.category === 'career') && typeof t.detail === 'string' && t.detail !== '';
const int = (v) => (Number.isFinite(v) ? Math.floor(v) : null);

/** Stored or synced state in today's shape. Entries come back when it held a session that was never saved. */
export function readTimer(raw, fallback, now) {
  if (!isPlain(raw) || !isValidISODate(raw.date) || !Number.isFinite(raw.secs)) return { state: emptyTimer(fromSecs(now).date), entries: [] };
  const carry = {};
  if (isPlain(raw.carry)) for (const [k, v] of Object.entries(raw.carry)) if (Number.isInteger(v) && v > 0 && v < 60) carry[k] = v;
  const st = {
    date: raw.date, secs: 0, since: int(raw.since), target: okTimerTarget(raw.target) ? { category: raw.target.category, detail: raw.target.detail } : fallback,
    carry, ended: int(raw.ended) || 0, at: int(raw.at) || 0,
    done: Array.isArray(raw.done) ? addDone(raw.done.filter(Number.isInteger), []) : [],
  };
  if (st.since !== null && !st.target) st.since = null;
  // Sessions stopped on the desktop circle. Each keeps its own start, so one that is saved already gets the same id.
  const entries = [];
  const parts = Array.isArray(raw.parts) ? raw.parts.filter((p) => Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[1] > 0) : [];
  if (parts.length && st.target) {
    let done = { ...st, since: null };
    for (const [from, len] of parts) {
      const r = closeSession(done, from, from + len, from + len);
      done = r.state;
      entries.push(...r.entries);
    }
    Object.assign(st, done, { since: st.since, at: Math.max(st.at, done.at) });
  }
  // `secs` comes from a Dash or a circle from before v55.
  const secs = Math.max(0, Math.floor(raw.secs));
  if (st.since !== null) { st.since -= secs; st.at = Math.max(st.at, st.since); return { state: st, entries }; }
  if (secs > 0 && st.target) {
    // That circle leaves `at` on the start; without `at`, count from 00:00:01, an id no midnight cut can have.
    const from = st.at || dayNumber(st.date) * DAY_SECS + 1;
    return closeSession(st, from, from + secs, from + secs);
  }
  return { state: st, entries };
}

const actionAt = (st, now) => Math.max(now, st.at + 1);

export function stopTimer(st, now) {
  return st.since === null ? { state: st, entries: [] } : closeSession(st, st.since, now, actionAt(st, now));
}

/** Start a subject. A running one is stopped and its entries come back. */
export function startTimer(st, target, now) {
  const r = stopTimer(st, now);
  const { date } = fromSecs(now);
  const since = Math.max(now, r.state.ended + 1);
  return {
    state: { ...r.state, date, carry: r.state.date === date ? r.state.carry : {}, target, since, at: Math.max(actionAt(r.state, now), since) },
    entries: r.entries,
  };
}

const sameTimer = (a, b) => ['date', 'secs', 'since', 'ended', 'at'].every((k) => (a[k] ?? null) === (b[k] ?? null))
  && (a.target ? timerKey(a.target) : '') === (b.target ? timerKey(b.target) : '')
  && Object.keys({ ...a.carry, ...b.carry }).every((k) => a.carry?.[k] === b.carry?.[k])
  && JSON.stringify(a.done) === JSON.stringify(b.done) && !b.parts?.length;

/**
 * Two devices, one timer: the newest action wins. A running session it did not know about is never dropped:
 * it goes on, or it is closed and saved when another one has started since. One that is known to be closed stays closed.
 * push = the other side needs this result.
 */
export function mergeTimer(localRaw, remoteRaw, fallback, now) {
  const a = readTimer(localRaw, fallback, now);
  const b = readTimer(remoteRaw, fallback, now);
  let [hi, lo] = !remoteRaw || a.state.at > b.state.at ? [a.state, b.state] : [b.state, a.state];
  let entries = [...a.entries, ...b.entries];
  // Older than everything on a full list: closed long ago.
  const closed = (list, s) => list.includes(s) || (list.length === DONE_MAX && s < list[0]);
  if (hi.since !== null && lo.done.includes(hi.since)) hi = { ...hi, since: null, at: hi.at + 1 };
  if (lo.since !== null && lo.since !== hi.since && lo.since !== hi.ended && !closed(hi.done, lo.since)) {
    if (hi.since === null) hi = { ...hi, since: lo.since, target: lo.target, at: hi.at + 1 };
    else {
      // Both run: the one started last goes on, the other ends where it began.
      const [first, last] = lo.since < hi.since ? [lo, hi] : [hi, lo];
      entries.push(...sessionEntries(first.since, last.since, first.target, 0).entries);
      hi = { ...hi, since: last.since, target: last.target, at: last === hi ? hi.at : hi.at + 1, ended: Math.max(hi.ended, first.since), done: addDone(hi.done, [first.since]) };
    }
  }
  hi = { ...hi, done: addDone(hi.done, lo.done) };
  entries = entries.filter((e, i) => entries.findIndex((x) => x.id === e.id) === i);
  return { state: hi, entries, push: !isPlain(remoteRaw) || !sameTimer(hi, remoteRaw) };
}

/** Seconds per subject today: saved minutes + leftover seconds + the running session since 00:00. */
export function timerRows(st, entries, now) {
  const today = fromSecs(now).date;
  const rows = {};
  const add = (k, n) => { rows[k] = (rows[k] || 0) + n; };
  for (const e of entries) {
    if (e.date !== today || (e.category !== 'study' && e.category !== 'career')) continue;
    add(`${e.category}:${e.subject || e.activity}`, e.minutes * 60);
  }
  if (st.date === today) for (const [k, v] of Object.entries(st.carry)) add(k, v);
  if (st.since !== null) add(timerKey(st.target), Math.max(0, Math.min(now, st.since + MAX_RUN) - Math.max(st.since, dayNumber(today) * DAY_SECS)));
  return rows;
}

// ---------------------------------------------------------------- export rows

export const ENTRY_COLUMNS = ['id', 'date', 'category', 'minutes', 'subject', 'topic', 'type', 'intensity', 'activity', 'output', 'notes', 'source', 'createdAt', 'sample'];

export function entriesToRows(entries) {
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : byCreated(a, b)));
  return sorted.map((e) => {
    const row = {};
    for (const c of ENTRY_COLUMNS) {
      if (c === 'sample') row[c] = e.sample === true ? true : '';
      else row[c] = e[c] === undefined ? '' : e[c];
    }
    return row;
  });
}

export function dailyRows(entries, targets = DEFAULT_CONFIG.targets) {
  if (!entries.length) return [];
  const byDate = totalsByDate(entries);
  const dates = [...byDate.keys()].sort();
  return dateRange(dates[0], dates[dates.length - 1]).map((date) => {
    const t = byDate.get(date) || zeroTotals();
    return {
      date, weekday: WEEKDAY_NAMES[weekdayIndex(date)],
      study: t.study, exercise: t.exercise, career: t.career, total: t.total,
      study_target_met: t.study >= targets.study,
      exercise_target_met: t.exercise >= targets.exercise,
      career_target_met: t.career >= targets.career,
    };
  });
}

export function weeklyRows(entries) {
  if (!entries.length) return [];
  const byDate = totalsByDate(entries);
  const dates = [...byDate.keys()].sort();
  const rows = [];
  for (let ws = weekStart(dates[0]); ws <= weekStart(dates[dates.length - 1]); ws = addDays(ws, 7)) {
    const t = zeroTotals();
    let logged = 0;
    let all3 = 0;
    for (const d of dateRange(ws, addDays(ws, 6))) {
      const dt = byDate.get(d);
      if (!dt) continue;
      for (const k of Object.keys(t)) t[k] += dt[k];
      if (dt.total > 0) logged++;
      if (dt.study > 0 && dt.exercise > 0 && dt.career > 0) all3++;
    }
    rows.push({
      'week_start (Mon)': ws, week_end: addDays(ws, 6),
      study: t.study, exercise: t.exercise, career: t.career, total: t.total,
      days_logged: logged, days_all_three: all3,
    });
  }
  return rows;
}

function csvCell(v) {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** UTF-8 BOM + CRLF, RFC 4180 quoting. Header comes from `columns` (default ENTRY_COLUMNS). */
export function toCsv(rows, columns = ENTRY_COLUMNS) {
  const lines = [columns.map(csvCell).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c])).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- browser pending file

/** `yyyymmdd-hhmmss` from a clock object ({iso}), as used in download file names. */
export function fileStamp(now) {
  const d = now.iso.slice(0, 19).replace(/\D/g, '');
  return `${d.slice(0, 8)}-${d.slice(8, 14)}`;
}

/** Pending file format of SPEC 4.7, accepted unchanged by `/sync`. */
export function pendingFile(entries, now) {
  return { version: 1, exportedAt: now.iso.slice(0, 19) + OFFSET, entries: sortEntries(entries) };
}

// ---------------------------------------------------------------- table sorting

export const SORT_KEYS = ['date', 'category', 'minutes', 'detail'];

/**
 * Pure, stable sort for the log table. key: date | category | minutes | detail; dir: asc | desc.
 * `date` orders by (date, createdAt) in the given direction; other keys break ties newest first.
 */
export function sortForTable(entries, key = 'date', dir = 'desc') {
  const sign = dir === 'asc' ? 1 : -1;
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const detail = (e) => String(e.subject ?? e.type ?? e.activity ?? '').toLowerCase();
  const primary = { date: (e) => e.date, category: (e) => e.category, minutes: (e) => e.minutes, detail }[key] || ((e) => e.date);
  const k = key in { date: 1, category: 1, minutes: 1, detail: 1 } ? key : 'date';
  return [...entries].sort((a, b) => {
    const p = sign * cmp(primary(a), primary(b));
    if (p) return p;
    if (k === 'date') return sign * cmp(a.createdAt, b.createdAt);
    return -cmp(a.date, b.date) || -cmp(a.createdAt, b.createdAt);
  });
}

// ---------------------------------------------------------------- personal subjects and activities
// Each person can add Study subjects and Career activities on top of data/config.json and hide any of them
// from the pickers. Hidden terms stay valid, so past entries that use them keep showing and syncing.
// terms = {subjects: [name], activities: [id], hidden: ['study:<name>' | 'career:<id>'], targets?: {study?, career?}}

export const TERM_MAX = 40;
const ACT_RE = /^[a-z0-9-]+$/;
const cleanName = (s) => String(s).replace(/\s+/g, ' ').trim();
export const termSlug = (s) => String(s).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, TERM_MAX).replace(/-+$/, '');

export function normalizeTerms(t) {
  const pick = (arr, fix, ok) => {
    const seen = new Set();
    const out = [];
    for (const x of Array.isArray(arr) ? arr : []) {
      if (typeof x !== 'string') continue;
      const v = fix(x);
      if (!ok(v) || seen.has(v.toLowerCase())) continue;
      seen.add(v.toLowerCase());
      out.push(v);
    }
    return out.slice(0, 100);
  };
  const src = t && typeof t === 'object' ? t : {};
  return {
    subjects: pick(src.subjects, cleanName, (v) => v.length >= 1 && v.length <= TERM_MAX),
    activities: pick(src.activities, termSlug, (v) => ACT_RE.test(v)),
    hidden: pick(src.hidden, (x) => x, (v) => /^(study|career):.{1,40}$/.test(v)),
    ...pickTargets(src.targets),
  };
}

// Personal daily targets for Study and Career, set from their cards on Today. Only present when set,
// so terms without targets keep their old shape. Exercise keeps the shared config value.
export const TARGET_CATS = ['study', 'career'];
const okTarget = (v) => Number.isInteger(v) && v >= 1 && v <= 1440;
function pickTargets(t) {
  if (!t || typeof t !== 'object') return {};
  const out = {};
  for (const c of TARGET_CATS) if (okTarget(t[c])) out[c] = t[c];
  return Object.keys(out).length ? { targets: out } : {};
}

/** Set (or with minutes null, clear) this person's daily target for study or career. */
export function setTarget(terms, category, minutes) {
  if (!TARGET_CATS.includes(category)) return { error: 'Only Study and Career have a target here.' };
  const t = normalizeTerms(terms);
  const next = { ...(t.targets || {}) };
  if (minutes === null) delete next[category];
  else if (!okTarget(minutes)) return { error: 'Use whole minutes from 1 to 1440 (24 hours).' };
  else next[category] = minutes;
  const { targets, ...rest } = t;
  return { terms: { ...rest, ...pickTargets(next) } };
}

/** The shared config with this person's terms layered on. Every term gets hidden: true|false. */
export function mergeTerms(config, terms) {
  const t = normalizeTerms(terms);
  const hidden = new Set(t.hidden);
  const subjects = config.subjects.map((s) => ({ ...s }));
  for (const name of t.subjects) {
    if (!subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) subjects.push({ name, aliases: [], custom: true });
  }
  const careerActivities = config.careerActivities.map((a) => ({ ...a }));
  for (const id of t.activities) if (!careerActivities.some((a) => a.id === id)) careerActivities.push({ id, aliases: [], custom: true });
  for (const s of subjects) s.hidden = hidden.has(`study:${s.name}`);
  for (const a of careerActivities) a.hidden = hidden.has(`career:${a.id}`);
  return { ...config, subjects, careerActivities, targets: { ...config.targets, ...(t.targets || {}) } };
}

/** Terms to offer in a picker: the visible ones (all of them if every one is hidden). */
export const shownTerms = (list) => { const v = list.filter((x) => !x.hidden); return v.length ? v : list; };

/**
 * Add a subject (study) or activity (career). Re-adding a hidden term shows it again.
 * Returns {terms, value} or {error}.
 */
export function addTerm(terms, config, category, text) {
  const t = normalizeTerms(terms);
  if (category === 'study') {
    const name = cleanName(text);
    if (!name) return { error: 'Type a subject name.' };
    if (name.length > TERM_MAX) return { error: `Keep it to ${TERM_MAX} characters.` };
    const have = config.subjects.find((s) => s.name.toLowerCase() === name.toLowerCase());
    const value = have ? have.name : name;
    if (!have) t.subjects.push(name);
    t.hidden = t.hidden.filter((h) => h !== `study:${value}`);
    return { terms: t, value };
  }
  if (category === 'career') {
    const id = termSlug(text);
    if (!id) return { error: 'Type an activity name (letters or numbers).' };
    const have = config.careerActivities.find((a) => a.id === id);
    if (!have) t.activities.push(id);
    t.hidden = t.hidden.filter((h) => h !== `career:${id}`);
    return { terms: t, value: id };
  }
  return { error: 'Only Study and Career have a list.' };
}

/** Hide a term from the pickers. Refuses to hide the last visible one. Returns {terms} or {error}. */
export function hideTerm(terms, config, category, value) {
  const list = category === 'study' ? config.subjects : config.careerActivities;
  const key = category === 'study' ? 'name' : 'id';
  if (list.filter((x) => !x.hidden && x[key] !== value).length === 0) return { error: 'Keep at least one in the list.' };
  const t = normalizeTerms(terms);
  const h = `${category}:${value}`;
  if (!t.hidden.includes(h)) t.hidden.push(h);
  return { terms: t };
}

/** The config with this entry's own subject/activity accepted: synced entries can arrive before their term does. */
export function configAccepting(config, e) {
  if (!e || typeof e !== 'object') return config;
  if (e.category === 'study' && typeof e.subject === 'string' && e.subject.trim() && e.subject.length <= TERM_MAX
    && !config.subjects.some((s) => s.name === e.subject)) {
    return { ...config, subjects: [...config.subjects, { name: e.subject, aliases: [] }] };
  }
  if (e.category === 'career' && typeof e.activity === 'string' && ACT_RE.test(e.activity) && e.activity.length <= TERM_MAX
    && !config.careerActivities.some((a) => a.id === e.activity)) {
    return { ...config, careerActivities: [...config.careerActivities, { id: e.activity, aliases: [] }] };
  }
  return config;
}

// ---------------------------------------------------------------- brain dump
// A short list of small, non-urgent things to do some time, shown on Today. At most DUMP_MAX items.
// Synced inside user_state.planner as `dump`. dump = [{id, text}]

export const DUMP_MAX = 5;
export const DUMP_TEXT_MAX = 80;
const DUMP_ID = /^[a-z0-9]{4,24}$/;

export function normalizeDump(d) {
  const out = [];
  const seen = new Set();
  for (const x of Array.isArray(d) ? d : []) {
    if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !DUMP_ID.test(x.id) || seen.has(x.id)) continue;
    const text = typeof x.text === 'string' ? cleanName(x.text) : '';
    if (!text || text.length > DUMP_TEXT_MAX) continue;
    seen.add(x.id);
    out.push({ id: x.id, text });
  }
  return out.slice(0, DUMP_MAX);
}

/** id: a fresh id from the caller (store.js reads no clock or randomness). Returns {dump}|{error}. */
export function addDump(dump, text, id) {
  const list = normalizeDump(dump);
  const t = cleanName(text ?? '');
  if (!t) return { error: 'Type something first.' };
  if (t.length > DUMP_TEXT_MAX) return { error: `Keep it to ${DUMP_TEXT_MAX} characters.` };
  if (list.length >= DUMP_MAX) return { error: `The list holds ${DUMP_MAX}. Clear one first.` };
  if (!DUMP_ID.test(id) || list.some((x) => x.id === id)) return { error: 'Could not add it. Try again.' };
  return { dump: [...list, { id, text: t }] };
}

/** Remove by id; at = index to put an item back (Undo). */
export function removeDump(dump, id) { return { dump: normalizeDump(dump).filter((x) => x.id !== id) }; }
export function restoreDump(dump, item, at) {
  const list = normalizeDump(dump).filter((x) => x.id !== item.id);
  if (list.length >= DUMP_MAX) return { error: `The list holds ${DUMP_MAX}. Clear one first.` };
  list.splice(Math.max(0, Math.min(at, list.length)), 0, item);
  return { dump: normalizeDump(list) };
}

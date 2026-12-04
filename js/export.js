// Browser-only downloads. Row building lives in store.js; this file only wraps them in files.
import { entriesToRows, dailyRows, weeklyRows, toCsv, pendingFile, fileStamp, ENTRY_COLUMNS, DEFAULT_CONFIG } from './store.js';

export const DAILY_COLUMNS = ['date', 'weekday', 'study', 'exercise', 'career', 'total', 'study_target_met', 'exercise_target_met', 'career_target_met'];
export const WEEKLY_COLUMNS = ['week_start (Mon)', 'week_end', 'study', 'exercise', 'career', 'total', 'days_logged', 'days_all_three'];

export function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const hasXlsx = () => typeof window.XLSX !== 'undefined';

/** Pending file per SPEC 4.7, named pending-<yyyymmdd>-<hhmmss>.json. */
export function downloadPending(entries, now) {
  const name = `pending-${fileStamp(now)}.json`;
  save(new Blob([JSON.stringify(pendingFile(entries, now), null, 2) + '\n'], { type: 'application/json' }), name);
  return name;
}

export function downloadCsv(entries, now) {
  const name = `progress-${fileStamp(now)}.csv`;
  save(new Blob([toCsv(entriesToRows(entries))], { type: 'text/csv;charset=utf-8' }), name);
  return name;
}

/** Workbook with exactly three sheets: Log, Daily Summary, Weekly Summary. */
export function buildWorkbook(entries, config = DEFAULT_CONFIG) {
  const X = window.XLSX;
  const wb = X.utils.book_new();
  const sheet = (rows, header) => X.utils.json_to_sheet(rows, { header });
  X.utils.book_append_sheet(wb, sheet(entriesToRows(entries), ENTRY_COLUMNS), 'Log');
  X.utils.book_append_sheet(wb, sheet(dailyRows(entries, config.targets), DAILY_COLUMNS), 'Daily Summary');
  X.utils.book_append_sheet(wb, sheet(weeklyRows(entries), WEEKLY_COLUMNS), 'Weekly Summary');
  return wb;
}

export function downloadXlsx(entries, config, now) {
  const name = `progress-${fileStamp(now)}.xlsx`;
  window.XLSX.writeFile(buildWorkbook(entries, config), name);
  return name;
}

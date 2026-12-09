// オープンデータ取り込みの共通処理（文字コード・CSV・日付・時刻・団体コード・SQL）
import { readFile, writeFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";

// URL でもローカルのファイルでも読めるようにする
export async function readSource(source) {
  if (/^https?:\/\//.test(source)) {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`取得失敗: ${response.status} ${source}`);
    return new Uint8Array(await response.arrayBuffer());
  }
  return new Uint8Array(await readFile(source));
}

// UTF-8 で読めなければ Shift_JIS として読む
export function decodeText(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift-jis").decode(bytes);
  }
}

export function parseCsv(text) {
  const firstLine = text.slice(0, text.indexOf("\n"));
  return parse(text, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
    relax_column_count: true,
    delimiter: firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",",
  });
}

// 列名のゆれに対応して、最初に値が入っている列を返す
export function pick(row, ...names) {
  for (const name of names) {
    const value = row[name];
    if (value != null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}

const toHalfWidth = (s) =>
  s.replace(/[０-９：／－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

const pad = (n) => String(n).padStart(2, "0");

// 日付として読めるものを全部 YYYY-MM-DD で返す
// - Excel の日付の数値（例: 45660 → 2025-01-03）
// - 2025/9/21, 2025-09-21（「①2026/1/8 ②2026/1/13」のように複数あってもよい）
// 年のない書き方（「1月13・27日」など）は読めないので空の配列
export function parseDates(value) {
  if (!value) return [];
  const text = toHalfWidth(String(value)).trim();

  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(text)) * 86400000);
    return [date.toISOString().slice(0, 10)];
  }

  const dates = [];
  for (const m of text.matchAll(/(?<!\d)(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?!\d)/g)) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) dates.push(`${y}-${pad(mo)}-${pad(d)}`);
  }
  return dates.sort();
}

// 時刻をそろえる。Excel の小数（0.625 → 15:00）と全角数字に対応。
// それ以外の書き方（「1部10:30 2部11:15」など）はそのまま返す
export function normalizeTime(value) {
  if (!value) return null;
  const text = toHalfWidth(String(value)).trim();
  if (/^0?\.\d+$|^0$/.test(text)) {
    const minutes = Math.round(Number(text) * 24 * 60);
    return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
  }
  const m = text.match(/^(\d{1,2}):(\d{2})(:\d{2})?$/);
  if (m) return `${pad(m[1])}:${m[2]}`;
  return text;
}

// 5桁の団体コード（都道府県2桁＋市区町村3桁）に検査数字を付けて6桁にする（JIS X 0401）
export function lgcodeFromCode5(code5) {
  const digits = String(code5).padStart(5, "0");
  if (!/^\d{5}$/.test(digits)) throw new Error(`団体コードが不正です: ${code5}`);
  const sum = [...digits].reduce((acc, d, i) => acc + Number(d) * (6 - i), 0);
  // 11 から余りを引いた数の下1桁（余り0 → 1、余り1 → 0）
  const check = (11 - (sum % 11)) % 10;
  return digits + check;
}

// イベント一覧の1行を取り込み用の形にする。取り込めない行は null
export function convertEventRow(row) {
  const startText = pick(row, "開始日");
  const endText = pick(row, "終了日");
  const startDates = parseDates(startText);
  const endDates = parseDates(endText);

  // 日付は書いてあるのに読めない（「1月13・27日」など年がない）ものは、
  // これからのイベントか判断できないので取り込まない
  if ((startText && startDates.length === 0) || !pick(row, "イベント名")) return null;

  const startDate = startDates[0] ?? "";
  const lastDate = [...startDates, ...endDates].sort().at(-1) ?? "";

  return {
    municipalityCode: pick(row, "全国地方公共団体コード", "市区町村コード"),
    municipalityName: pick(row, "地方公共団体名", "市区町村名"),
    eventId: pick(row, "ID", "NO"),
    title: pick(row, "イベント名"),
    description: pick(row, "概要", "説明"),
    startDate,
    endDate: lastDate && lastDate !== startDate ? lastDate : "",
    startTime: normalizeTime(pick(row, "開始時間")) ?? "",
    endTime: normalizeTime(pick(row, "終了時間")) ?? "",
    place: pick(row, "場所名称"),
    address: pick(row, "所在地_連結表記", "住所"),
    latitude: pick(row, "緯度"),
    longitude: pick(row, "経度"),
    url: pick(row, "URL", "コンテンツURL"),
  };
}

// --- SQL 出力（service role キーを使わずに、SQL として流したいとき用） ---
function sqlLiteral(value) {
  if (value == null || value === "") return "null";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function toUpsertSql(table, rows, conflictColumns, batchSize = 500) {
  if (rows.length === 0) return "";
  const columns = Object.keys(rows[0]);
  const updates = columns
    .filter((c) => !conflictColumns.includes(c))
    .map((c) => `${c} = excluded.${c}`)
    .concat("fetched_at = now()")
    .join(", ");
  const statements = [];
  for (let i = 0; i < rows.length; i += batchSize) {
    const values = rows
      .slice(i, i + batchSize)
      .map((row) => `(${columns.map((c) => sqlLiteral(row[c])).join(", ")})`)
      .join(",\n");
    statements.push(
      `insert into public.${table} (${columns.join(", ")}) values\n${values}\n` +
        `on conflict (${conflictColumns.join(", ")}) do update set ${updates};`
    );
  }
  return statements.join("\n\n") + "\n";
}

// --sql <file> が付いていれば SQL をファイルに書き出す。付いていなければ null
export async function writeSqlIfRequested(argv, table, rows, conflictColumns) {
  const index = argv.indexOf("--sql");
  if (index === -1) return null;
  const out = argv[index + 1];
  if (!out) throw new Error("--sql の後に出力先のファイル名を指定してください");
  await writeFile(out, toUpsertSql(table, rows, conflictColumns), "utf-8");
  return out;
}

// --sql の指定を除いた引数
export function positionalArgs(argv) {
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--sql") i++;
    else args.push(argv[i]);
  }
  return args;
}

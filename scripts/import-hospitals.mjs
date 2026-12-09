// 厚生労働省「医療情報ネットのオープンデータ」の病院（施設票）を local_facilities に登録する
// 全国分をまとめて入れるので、どの市区町村の人にも「お近くの病院」を表示できる
//
// データの入手:
//   https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/iryou/newpage_43373.html
//   の「病院（施設票）」と「病院（診療科・診療時間票）」の zip をダウンロードして展開する
//
// 高齢者の見守りに合う病院だけを入れる（isSuitable を参照）
//
// 使い方:
//   node scripts/import-hospitals.mjs <施設票のCSV> <診療科・診療時間票のCSV>
//     → .env の SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY で直接登録する
//   node scripts/import-hospitals.mjs <施設票のCSV> <診療科・診療時間票のCSV> --sql out.sql
//     → 登録用の SQL をファイルに書き出すだけ（キー不要）
import {
  decodeText,
  lgcodeFromCode5,
  parseCsv,
  pick,
  positionalArgs,
  readSource,
  writeSqlIfRequested,
} from "./lib/opendata.mjs";

const SOURCE_URL =
  "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/iryou/newpage_43373.html";

const argv = process.argv.slice(2);
const [facilityCsv, specialityCsv] = positionalArgs(argv);

if (!facilityCsv || !specialityCsv) {
  console.error(
    "使い方: node scripts/import-hospitals.mjs <施設票のCSV> <診療科・診療時間票のCSV> [--sql 出力先.sql]"
  );
  process.exit(1);
}

const records = parseCsv(decodeText(await readSource(facilityCsv)));

// 病院ごとの診療科
const specialities = new Map();
for (const r of parseCsv(decodeText(await readSource(specialityCsv)))) {
  const id = pick(r, "ID");
  if (!specialities.has(id)) specialities.set(id, new Set());
  specialities.get(id).add(pick(r, "診療科目名"));
}

// 大人向けの内科（心療内科と、小児・新生児・周産期向けは除く）
const isAdultInternalMedicine = (name) =>
  /内科/.test(name) && name !== "心療内科" && !/小児|新生児|周産期|胎児/.test(name);

// 子ども・出産・美容などの専門の病院。ただし大人も診る総合的な病院は残す
const SPECIALIZED_NAME = /美容|こども|子ども|小児|療育|産科|婦人科|レディース|ウィメンズ|周産期/;
const GENERAL_NAME = /内科|おとな|医療センター・/;

// 見守りアプリの利用者（高齢者と家族）が体調を崩したときに行ける病院か
function isSuitable(id, name) {
  const hasInternalMedicine = [...(specialities.get(id) ?? [])].some(isAdultInternalMedicine);
  if (!hasInternalMedicine) return false;
  return !SPECIALIZED_NAME.test(name) || GENERAL_NAME.test(name);
}

const rows = [];
let skipped = 0;
let excluded = 0;
for (const r of records) {
  const pref = pick(r, "都道府県コード");
  const city = pick(r, "市区町村コード");
  const id = pick(r, "ID");
  const name = pick(r, "正式名称");
  if (!pref || !city || !id || !name) {
    skipped++;
    continue;
  }
  if (!isSuitable(id, name)) {
    excluded++;
    continue;
  }
  const lat = Number(pick(r, "所在地座標（緯度）"));
  const lng = Number(pick(r, "所在地座標（経度）"));
  rows.push({
    municipality_code: lgcodeFromCode5(pref.padStart(2, "0") + city.padStart(3, "0")),
    category: "hospital",
    facility_id: id,
    name,
    address: pick(r, "所在地") || null,
    latitude: Number.isFinite(lat) && lat !== 0 ? lat : null,
    longitude: Number.isFinite(lng) && lng !== 0 ? lng : null,
    url: pick(r, "案内用ホームページアドレス") || null,
    source_url: SOURCE_URL,
  });
}

console.log(`読み込んだ行数: ${records.length} / 登録する病院: ${rows.length}（項目が足りず除いたもの: ${skipped} / 内科がない・専門の病院: ${excluded}）`);

const conflict = ["category", "facility_id"];
const sqlFile = await writeSqlIfRequested(argv, "local_facilities", rows, conflict);
if (sqlFile) {
  console.log(`SQL を書き出しました: ${sqlFile}`);
  process.exit(0);
}

const { createClient } = await import("@supabase/supabase-js");
await import("dotenv/config");

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(".envにSupabaseの接続情報がありません");
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

for (let i = 0; i < rows.length; i += 500) {
  const { error } = await supabase
    .from("local_facilities")
    .upsert(rows.slice(i, i + 500), { onConflict: conflict.join(",") });
  if (error) {
    console.error("登録エラー:", error.message);
    process.exit(1);
  }
}

console.log(`登録成功！ ${rows.length}件の病院を処理しました。`);

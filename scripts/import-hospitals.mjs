// 厚生労働省「医療情報ネットのオープンデータ」の病院（施設票）を local_facilities に登録する
// 全国分をまとめて入れるので、どの市区町村の人にも「お近くの病院」を表示できる
//
// データの入手:
//   https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/iryou/newpage_43373.html
//   の「病院（施設票）」の zip をダウンロードして展開する
//
// 使い方:
//   node scripts/import-hospitals.mjs <展開したCSV>
//     → .env の SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY で直接登録する
//   node scripts/import-hospitals.mjs <展開したCSV> --sql out.sql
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
const [csvPath] = positionalArgs(argv);

if (!csvPath) {
  console.error("使い方: node scripts/import-hospitals.mjs <展開したCSV> [--sql 出力先.sql]");
  process.exit(1);
}

const records = parseCsv(decodeText(await readSource(csvPath)));

// 見守りアプリの利用者に関係の薄い病院は除く
const EXCLUDED_NAME = /美容/;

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
  if (EXCLUDED_NAME.test(name)) {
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

console.log(`読み込んだ行数: ${records.length} / 登録する病院: ${rows.length}（項目が足りず除いたもの: ${skipped} / 美容外科など: ${excluded}）`);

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

// convert-resource.mjs で作った JSON を local_events に登録する
//
// 使い方:
//   node scripts/import-events.mjs <JSON> <出典のURL>
//     → .env の SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY で直接登録する
//   node scripts/import-events.mjs <JSON> <出典のURL> --sql out.sql
//     → 登録用の SQL をファイルに書き出すだけ（キー不要。SQL エディタなどで流す）
// 例:
//   node scripts/import-events.mjs data/events-iizuka.json https://data.bodik.jp/dataset/35307d73-d7f7-465e-9f9f-1fed968a0562
import { readFile } from "node:fs/promises";
import { positionalArgs, writeSqlIfRequested } from "./lib/opendata.mjs";

const argv = process.argv.slice(2);
const [jsonPath, sourceUrl] = positionalArgs(argv);

if (!jsonPath || !sourceUrl) {
  console.error("使い方: node scripts/import-events.mjs <JSON> <出典のURL> [--sql 出力先.sql]");
  process.exit(1);
}

const events = JSON.parse(await readFile(jsonPath, "utf-8"));

// Supabase用のデータ形式に変換
const rows = events.map((event) => ({
  municipality_code: event.municipalityCode,
  municipality_name: event.municipalityName,
  event_id: event.eventId,
  title: event.title,
  description: event.description || null,
  start_date: event.startDate || null,
  end_date: event.endDate || null,
  start_time: event.startTime || null,
  end_time: event.endTime || null,
  place: event.place || null,
  address: event.address || null,
  latitude: event.latitude ? Number(event.latitude) : null,
  longitude: event.longitude ? Number(event.longitude) : null,
  url: event.url || null,
  source_url: sourceUrl,
}));

const conflict = ["municipality_code", "event_id"];
const sqlFile = await writeSqlIfRequested(argv, "local_events", rows, conflict);
if (sqlFile) {
  console.log(`SQL を書き出しました: ${sqlFile}（${rows.length}件）`);
  process.exit(0);
}

const { createClient } = await import("@supabase/supabase-js");
await import("dotenv/config");

// .envからSupabaseの接続情報を読み込む
const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(".envにSupabaseの接続情報がありません");
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

// 50件ずつ登録
for (let i = 0; i < rows.length; i += 50) {
  const batch = rows.slice(i, i + 50);

  const { error } = await supabase
    .from("local_events")
    .upsert(batch, { onConflict: conflict.join(",") });

  if (error) {
    console.error("登録エラー:", error.message);
    process.exit(1);
  }
}

console.log(`登録成功！ ${rows.length}件のイベントを処理しました。`);

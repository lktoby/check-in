// 自治体標準オープンデータセット「イベント一覧」の CSV を、取り込み用の JSON に変換する
//
// 使い方:
//   node scripts/convert-resource.mjs <CSVのURLまたはファイル> <出力するJSON>
// 例:
//   node scripts/convert-resource.mjs https://example.jp/event.csv data/events-iizuka.json
//   node scripts/convert-resource.mjs ./12.イベント一覧.csv data/events-kita.json
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { convertEventRow, decodeText, parseCsv, readSource } from "./lib/opendata.mjs";

const [source, output] = process.argv.slice(2);

if (!source || !output) {
  console.error("使い方: node scripts/convert-resource.mjs <CSVのURLまたはファイル> <出力するJSON>");
  process.exit(1);
}

async function main() {
  console.log("CSV取得中...");
  const rows = parseCsv(decodeText(await readSource(source)));
  const events = rows.map(convertEventRow).filter(Boolean);

  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(events, null, 2), "utf-8");

  console.log("変換成功！");
  console.log(`取得した行数: ${rows.length}`);
  console.log(`変換したイベント数: ${events.length}（日付が読めず除いたもの: ${rows.length - events.length}）`);
  console.log(`保存先: ${output}`);
}

main().catch((error) => {
  console.error("エラー:", error);
  process.exitCode = 1;
});

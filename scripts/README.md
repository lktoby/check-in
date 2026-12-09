# 地域の情報（オープンデータ）の取り込み

ホーム画面の「地域の情報」は、登録した市区町村のデータを次の順で表示します。

1. **イベント**（`local_events`）: これからのイベントと、日付のない毎年の行事
2. 1 がない地域は **病院**（`local_facilities`, category = `hospital`）

市区町村は、登録フォームと同じ一覧（[localgovjp](https://code4fukui.github.io/localgovjp/localgovjp.json)）で
全国地方公共団体コード（6桁）に変換して探します（`src/services/municipalities.js`）。

## イベント（市区町村ごと）

自治体標準オープンデータセットの「イベント一覧」CSV を使います。

```sh
# 1. CSV → JSON（URL でもダウンロードしたファイルでもよい）
node scripts/convert-resource.mjs <CSVのURLまたはファイル> data/events-<地域>.json

# 2. JSON → local_events
node scripts/import-events.mjs data/events-<地域>.json <出典のURL>
#    service role キーがない場合は SQL を書き出して、SQL エディタなどで流す
node scripts/import-events.mjs data/events-<地域>.json <出典のURL> --sql events.sql
```

- 日付は `2025/9/21`・`2025-09-21`・Excel の日付の数値（`45660`）に対応。複数の日付が書いてあれば最初の日〜最後の日にする
- 年のない日付（「1月13・27日」など）は、これからのものか判断できないので取り込まない

| 地域 | データ | 出典 |
|---|---|---|
| 福岡県飯塚市 | `data/events-iizuka.json` | https://data.bodik.jp/dataset/35307d73-d7f7-465e-9f9f-1fed968a0562 |
| 東京都北区 | `data/events-kita.json`（標準データセット一式 zip の「12.イベント一覧.csv」） | https://www.city.kita.lg.jp/city-information/disclosure/1014461.html |

## 病院（全国）

厚生労働省「[医療情報ネットのオープンデータ](https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/iryou/newpage_43373.html)」の
「病院（施設票）」と「病院（診療科・診療時間票）」の zip をダウンロードして展開し、2つの CSV を指定します。半年ごとに更新されます。

見守りアプリの利用者（高齢者と家族）が体調を崩したときに行ける病院だけを入れます。

- 大人向けの内科がある（心療内科、小児・新生児・周産期向けの内科は数えない）
- 名前に こども・小児・療育・産科・婦人科・レディース・ウィメンズ・美容 を含む専門の病院は除く。
  ただし「〇〇産婦人科・内科病院」「こどもとおとなの医療センター」のように大人も診る病院は残す

2026年6月版では全国 7,715件のうち 6,950件が対象です。

```sh
node scripts/import-hospitals.mjs 01-1_hospital_facility_info_YYYYMMDD.csv 01-2_hospital_speciality_hours_YYYYMMDD.csv
node scripts/import-hospitals.mjs 01-1_hospital_facility_info_YYYYMMDD.csv 01-2_hospital_speciality_hours_YYYYMMDD.csv --sql hospitals.sql
```

対象から外れた病院を消すため、更新するときは先に `delete from public.local_facilities where category = 'hospital';` を実行してから登録します。

## 接続情報

直接登録するときは、`.env` に次を書きます（git には入れない）。

```
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

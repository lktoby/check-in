// 毎朝、チェックインが必要な高齢者に「元気ですか？」を LINE公式アカウントから送る Edge Function
// pg_cron から 1日1回呼び出す（supabase/functions/README.md を参照）
//
// 送る相手: users.roles に "senior" を含み、今日（日本時間）まだチェックインしていない人
//   ※ users.send_notification_days は「何日チェックインがなければ家族へ通知するか」の設定
//     （登録フォームの「通知までの日数」）。こちらでは使わず、overdue-alert で使う
//
// 必要な環境変数（supabase secrets set で登録）:
//   LINE_CHANNEL_ACCESS_TOKEN … 公式アカウント（Messaging API）のアクセストークン
//   LIFF_ID                   … チェックイン画面の LIFF ID（ボタンから開く）
//   CRON_SECRET               … cron からの呼び出しか確認する合言葉
//
// 手動テスト用の指定（dry_run / only）は _shared/testOptions.ts を参照

import { createClient } from "npm:@supabase/supabase-js@2";
import { isLineUserId, requireEnv, sendMulticast } from "../_shared/line.ts";
import { getLastCheckins, jstDaysBetween } from "../_shared/checkin.ts";
import { filterByName, InvalidTestOptionsError, readTestOptions } from "../_shared/testOptions.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

// 「元気です」ボタン付きのメッセージ。押すとチェックイン画面（LIFF）が開く
// TODO: AIクイズ（チェックイン機能担当）ができたら、ここを3択ボタンのメッセージに差し替える
function reminderMessage(liffId: string) {
  return {
    type: "template",
    altText: "おはようございます。今日の元気確認をお願いします",
    template: {
      type: "buttons",
      text: "おはようございます☀\n今日も元気ですか？\n下のボタンを押してください。",
      actions: [{ type: "uri", label: "元気です", uri: `https://liff.line.me/${liffId}` }],
    },
  };
}

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== Deno.env.get("CRON_SECRET")) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const liffId = requireEnv("LIFF_ID");
    const opts = await readTestOptions(req);

    // 1. 高齢者の一覧
    const { data: seniors, error } = await supabase
      .from("users")
      .select("line_user_id, name")
      .contains("roles", ["senior"]);
    if (error) throw error;

    // 2. 今日まだチェックインしていない人（テストで only の指定があれば、その人だけ）
    const lastCheckins = await getLastCheckins(supabase);
    const targets = filterByName(
      (seniors ?? []).filter((s) => {
        const last = lastCheckins.get(s.line_user_id);
        return !last || jstDaysBetween(last) >= 1;
      }),
      opts.only,
      (s) => s.name,
    );

    if (opts.dryRun) {
      return Response.json({
        dry_run: true,
        targets: targets.map((s) => ({ name: s.name, sendable: isLineUserId(s.line_user_id) })),
      });
    }

    // 3. まとめて送る（テスト用IDなど、LINE のユーザーIDでないものは除かれる）
    const ids = targets.map((s) => s.line_user_id as string);
    const sent = ids.length > 0 ? await sendMulticast(ids, reminderMessage(liffId)) : 0;

    return Response.json({ targets: ids.length, sent, skipped: ids.length - sent });
  } catch (e) {
    if (e instanceof InvalidTestOptionsError) return Response.json({ error: e.message }, { status: 400 });
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

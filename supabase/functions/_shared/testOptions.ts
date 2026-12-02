// cron 用の関数を手動でテストするための指定（リクエストボディの JSON）
// cron は body = {} で呼ぶので、普段の動作には影響しない。x-cron-secret が合っている呼び出しでだけ読まれる
//
//   dry_run       … true なら送らずに「誰に送るか」だけ返す
//   only          … 受け取る人の名前（users.name）の配列。この人たちにだけ送る
//   overdue_hours … overdue-alert のしきい値（時間）をこの呼び出しだけ上書きする
//                   指定したときは「しきい値を過ぎて1時間以内」の範囲の制限も外す（すぐ通知を確かめるため）
//
// 例: curl -X POST .../functions/v1/daily-checkin-reminder -H "x-cron-secret: ..." \
//       -H "Content-Type: application/json" -d '{"dry_run": true}'

export type TestOptions = {
  dryRun: boolean;
  only: string[] | null;
  overdueHours: number | null;
};

export async function readTestOptions(req: Request): Promise<TestOptions> {
  const body = await req.json().catch(() => ({})) ?? {};
  const only = Array.isArray(body.only) ? body.only.map(String) : null;
  const hours = Number(body.overdue_hours);
  return {
    dryRun: body.dry_run === true,
    only,
    overdueHours: body.overdue_hours != null && Number.isFinite(hours) && hours >= 0 ? hours : null,
  };
}

/** only の指定があれば、その名前の人だけ残す */
export function filterByName<T>(items: T[], only: string[] | null, nameOf: (item: T) => string | null): T[] {
  if (!only) return items;
  return items.filter((item) => only.includes(nameOf(item) ?? ""));
}

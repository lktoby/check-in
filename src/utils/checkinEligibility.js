const JST_OFFSET_HOURS = 9;
const RESET_HOUR_JST = 8;

export function getCheckInWindowStart(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  const boundary = Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    RESET_HOUR_JST - JST_OFFSET_HOURS
  );

  return new Date(boundary - (values.hour < RESET_HOUR_JST ? 24 * 60 * 60 * 1000 : 0));
}

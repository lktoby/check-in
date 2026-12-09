import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";

// 仮設定：飯塚市（表示の確認用）。あとで登録した地域に切り替える
const DEFAULT_MUNICIPALITY = { code: "402052", name: "飯塚市" };
const INITIAL_COUNT = 5;

// 日本時間の今日（YYYY-MM-DD）
function todayJst() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function formatDate(dateString) {
  const [y, m, d] = dateString.split("-").map(Number);
  const weekday = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日（${weekday}）`;
}

function formatSchedule(event) {
  if (!event.start_date) return "毎年の行事（日程は主催者にご確認ください）";
  let text = formatDate(event.start_date);
  if (event.end_date && event.end_date !== event.start_date) {
    text += `〜${formatDate(event.end_date)}`;
  }
  if (event.start_time) {
    text += ` ${event.start_time}${event.end_time ? `〜${event.end_time}` : ""}`;
  }
  return text;
}

// これからのイベント（日付順）→ 日付のない毎年の行事、の順に並べる。終わったものは出さない
function arrange(events, today) {
  const upcoming = events
    .filter((e) => e.start_date && (e.end_date ?? e.start_date) >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const annual = events.filter((e) => !e.start_date);
  return [...upcoming, ...annual];
}

export default function LocalEvents({ municipality = DEFAULT_MUNICIPALITY }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function fetchEvents() {
      setLoading(true);
      setError("");

      const { data, error: fetchError } = await supabase
        .from("local_events")
        .select("id, title, description, start_date, end_date, start_time, end_time, place, address, url")
        .eq("municipality_code", municipality.code);

      if (cancelled) return;
      if (fetchError) {
        setError("イベント情報を読み込めませんでした。");
        setEvents([]);
      } else {
        setEvents(arrange(data ?? [], todayJst()));
      }
      setLoading(false);
    }

    fetchEvents();
    return () => {
      cancelled = true;
    };
  }, [municipality.code]);

  const visible = showAll ? events : events.slice(0, INITIAL_COUNT);

  return (
    <section className="registration-section hand-drawn">
      <h2>☆ {municipality.name}のイベント情報</h2>

      {loading && <p>読み込み中...</p>}
      {error && <p className="registration-note">{error}</p>}
      {!loading && !error && events.length === 0 && (
        <p className="registration-note">これからのイベント情報はまだありません。</p>
      )}

      {visible.map((event) => (
        <div key={event.id} className="code-card" style={{ marginBottom: "12px" }}>
          <p style={{ fontWeight: "bold", margin: "0 0 4px" }}>{event.title}</p>
          <p style={{ margin: "0 0 4px", fontSize: "0.9rem" }}>📅 {formatSchedule(event)}</p>
          {event.place && (
            <p style={{ margin: "0 0 4px", fontSize: "0.9rem" }}>📍 {event.place}</p>
          )}
          {event.description && (
            <p style={{ margin: "0 0 4px", fontSize: "0.9rem" }}>{event.description}</p>
          )}
          {event.url && (
            <a href={event.url} target="_blank" rel="noopener noreferrer">
              詳しく見る
            </a>
          )}
        </div>
      ))}

      {events.length > INITIAL_COUNT && (
        <button
          type="button"
          className="secondary-button"
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? "閉じる" : `ほかのイベントも見る（全${events.length}件）`}
        </button>
      )}
    </section>
  );
}

import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";
import { findMunicipalityCodes } from "../services/municipalities";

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
function arrangeEvents(events, today) {
  const upcoming = events
    .filter((e) => e.start_date && (e.end_date ?? e.start_date) >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const annual = events.filter((e) => !e.start_date);
  return [...upcoming, ...annual];
}

function mapUrl(item) {
  const query =
    item.latitude != null && item.longitude != null
      ? `${item.latitude},${item.longitude}`
      : item.address || item.name;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

// イベント情報がある地域ではイベントを、ない地域では病院を表示する
async function loadLocalInfo(codes) {
  const { data: events, error: eventError } = await supabase
    .from("local_events")
    .select("id, title, description, start_date, end_date, start_time, end_time, place, url")
    .in("municipality_code", codes);
  if (eventError) throw eventError;

  const arranged = arrangeEvents(events ?? [], todayJst());
  if (arranged.length > 0) return { kind: "events", items: arranged };

  const { data: hospitals, error: facilityError } = await supabase
    .from("local_facilities")
    .select("id, name, address, latitude, longitude, url")
    .in("municipality_code", codes)
    .eq("category", "hospital")
    .order("name");
  if (facilityError) throw facilityError;

  return { kind: "hospitals", items: hospitals ?? [] };
}

export default function LocalEvents({ user }) {
  const prefecture = user?.prefecture;
  const city = user?.city;

  const [info, setInfo] = useState(null); // { kind, items }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setLoading(true);
      setError("");
      setShowAll(false);
      try {
        const codes = await findMunicipalityCodes(prefecture, city);
        const result = codes.length > 0 ? await loadLocalInfo(codes) : { kind: "none", items: [] };
        if (!cancelled) setInfo(result);
      } catch {
        if (!cancelled) setError("地域の情報を読み込めませんでした。");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [prefecture, city]);

  if (!prefecture || !city) return null;

  const items = info?.items ?? [];
  const visible = showAll ? items : items.slice(0, INITIAL_COUNT);
  const heading =
    info?.kind === "hospitals" ? `${city}のおもな病院` : `${city}のイベント情報`;

  return (
    <section className="registration-section hand-drawn">
      <h2>☆ {heading}</h2>

      {loading && <p>読み込み中...</p>}
      {error && <p className="registration-note">{error}</p>}
      {!loading && !error && items.length === 0 && (
        <p className="registration-note">お住まいの地域の情報は、まだありません。</p>
      )}
      {!loading && info?.kind === "hospitals" && items.length > 0 && (
        <p className="registration-note">
          これからのイベント情報がないため、お近くの病院をご案内します。
        </p>
      )}

      {info?.kind === "events" &&
        visible.map((event) => (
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

      {info?.kind === "hospitals" &&
        visible.map((hospital) => (
          <div key={hospital.id} className="code-card" style={{ marginBottom: "12px" }}>
            <p style={{ fontWeight: "bold", margin: "0 0 4px" }}>🏥 {hospital.name}</p>
            {hospital.address && (
              <p style={{ margin: "0 0 4px", fontSize: "0.9rem" }}>📍 {hospital.address}</p>
            )}
            <a href={mapUrl(hospital)} target="_blank" rel="noopener noreferrer">
              地図で見る
            </a>
            {hospital.url && (
              <>
                {"　"}
                <a href={hospital.url} target="_blank" rel="noopener noreferrer">
                  ホームページ
                </a>
              </>
            )}
          </div>
        ))}

      {items.length > INITIAL_COUNT && (
        <button
          type="button"
          className="secondary-button"
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? "閉じる" : `ほかも見る（全${items.length}件）`}
        </button>
      )}
    </section>
  );
}

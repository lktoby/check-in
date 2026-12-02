
import { useEffect, useState } from "react";
import liff from "@line/liff";
import { supabase } from "./supabaseClient";
import "./App.css";
import "bootstrap/dist/css/bootstrap.css";

function App() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [profile, setProfile] = useState(null);

  // 地域情報用の状態
  const [events, setEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

  // 仮設定：飯塚市
  const municipalityCode = "402052";

  useEffect(() => {
    async function initialize() {
      try {
        await liff.init({
          liffId: import.meta.env.VITE_LIFF_ID,
        });

        if (!liff.isLoggedIn()) {
          liff.login();
          return;
        }

        const lineProfile = await liff.getProfile();

        setProfile(lineProfile);
        setMessage(`Welcome, ${lineProfile.displayName}`);
      } catch (e) {
        setMessage("Initialization failed.");
        setError(String(e));
      }
    }

    initialize();
  }, []);

  // チェックイン機能
  async function checkIn() {
    if (!profile) {
      setError("LINE profile is not available.");
      return;
    }

    const { error: insertError } = await supabase
      .from("check_ins")
      .insert({
        line_user_id: profile.userId,
        display_name: profile.displayName,
      });

    if (insertError) {
      setError(insertError.message);
      return;
    }

    setMessage("Check-in completed.");
  }

  // 地域のイベント情報を取得
  async function fetchEvents() {
    setLoadingEvents(true);
    setError("");

    const { data, error: fetchError } = await supabase
      .from("local_events")
      .select("*")
      .eq("municipality_code", municipalityCode)
      .order("start_date", { ascending: true, nullsFirst: false });

    if (fetchError) {
      setError(fetchError.message);
      setEvents([]);
    } else {
      setEvents(data || []);
    }

    setLoadingEvents(false);
  }

  return (
    <div className="App container py-4">
      <h1>Check in</h1>

      {message && <p>{message}</p>}
      {error && <p className="text-danger">{error}</p>}

      {profile && (
        <button onClick={checkIn} className="btn btn-primary">
          Check in
        </button>
      )}

      <hr />

      <h2>地域情報</h2>
      <p>飯塚市のイベント情報</p>

      <button
        onClick={fetchEvents}
        className="btn btn-success"
        disabled={loadingEvents}
      >
        {loadingEvents ? "読み込み中..." : "イベント情報を取得"}
      </button>

      <div className="mt-4">
        {events.length === 0 && !loadingEvents && (
          <p>イベント情報はまだ読み込まれていません。</p>
        )}

        {events.map((event) => (
          <div className="card mb-3" key={event.id}>
            <div className="card-body">
              <h5 className="card-title">{event.title}</h5>

              {event.description && (
                <p className="card-text">{event.description}</p>
              )}

              {event.start_date && (
                <p>開催日：{event.start_date}</p>
              )}

              {event.place && (
                <p>場所：{event.place}</p>
              )}

              {event.address && (
                <p>住所：{event.address}</p>
              )}

              {event.url && (
                <a
                  href={event.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  詳細を見る
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;

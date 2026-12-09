
import { useEffect, useState } from "react";
import { supabase, isTestMode } from "../supabaseClient";
import "./RegistrationForm.css";
import liff from "@line/liff";

const prefectures = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県",
  "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県",
  "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県",
  "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府",
  "大阪府", "兵庫県", "奈良県", "和歌山県", "鳥取県", "島根県",
  "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県",
  "高知県", "福岡県", "佐賀県", "長崎県", "熊本県", "大分県",
  "宮崎県", "鹿児島県", "沖縄県"
];

function RegistrationForm({ profile,initialUser, onComplete }) {
  const [registrant, setRegistrant] = useState(initialUser?.roles?.[0] || "senior");
  const [notificationDays, setNotificationDays] = useState(
    String(initialUser?.send_notification_days || "2")
  );
  const [prefecture, setPrefecture] = useState(initialUser?.prefecture || "");
  const [city, setCity] = useState(initialUser?.city || "");
  const [savedUser, setSavedUser] = useState(initialUser || null);
  const [municipalities, setMunicipalities] = useState([]);
  const [loadingCities, setLoadingCities] = useState(true);
  const [cityError, setCityError] = useState("");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [completed, setCompleted] = useState(false);

  const isGuardian = registrant === "guardian";
  // テストモードでは選択したユーザーの役割を初期設定にする
  useEffect(() => {
   if (isTestMode && profile?.role) {
     setRegistrant(profile.role);
   }
  }, [profile]);

  // 全国の市区町村データを読み込む
  useEffect(() => {
    let cancelled = false;

    async function loadMunicipalities() {
      try {
        const response = await fetch(
          "https://code4fukui.github.io/localgovjp/localgovjp.json"
        );

        if (!response.ok) {
          throw new Error("データの取得に失敗しました");
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          throw new Error("データの形式が正しくありません");
        }

        if (!cancelled) {
          setMunicipalities(data);
          setCityError("");
        }
      } catch {
        if (!cancelled) {
          setCityError(
            "市区町村一覧を読み込めませんでした。ネット接続を確認してください。"
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingCities(false);
        }
      }
    }

    loadMunicipalities();

    return () => {
      cancelled = true;
    };
  }, []);

  // 選択した都道府県に対応する自治体だけを表示
  const filteredCities = municipalities
    .filter((item) => item.pref === prefecture && item.city)
    .sort((a, b) => a.city.localeCompare(b.city, "ja"));

  function handlePrefectureChange(event) {
    setPrefecture(event.target.value);
    setCity("");
  }

 // Supabaseに招待コードを保存し、連携用URLを発行する
 async function generateCode() {
  if (!profile?.userId) {
    alert("LINEのユーザー情報を取得できませんでした。");
    return;
  }

  // 発行者の情報を先にusersへ保存
  const { error: userError } = await supabase
    .from("users")
    .upsert(
      {
        line_user_id: profile.userId,
        name: profile.displayName,
        roles: [registrant],
        send_notification_days: Number(notificationDays),
        prefecture: prefecture,
        city: city,
      },
      {
        onConflict: "line_user_id",
      }
    );

  if (userError) {
    alert("ユーザー情報の保存に失敗しました：" + userError.message);
    return;
  }

  // 招待コードを作成
  const newCode = crypto.randomUUID();

  // 有効期限を24時間後に設定
  const expiresAt = new Date(
    Date.now() + 24 * 60 * 60 * 1000
  ).toISOString();

  // 招待コードをpair_codesへ保存
  const { error: codeError } = await supabase
    .from("pair_codes")
    .insert({
      code: newCode,
      issuer_id: profile.userId,
      issuer_role: registrant,
      expires_at: expiresAt,
    });

   if (codeError) {
    alert("招待コードの発行に失敗しました：" + codeError.message);
    return;
   }

   // 招待URLを表示
  let inviteUrl;

  
 if (isTestMode) {
        // テストモードでは現在のアプリURLにテスト用パラメータを付ける
        const url = new URL(window.location.href);
        url.searchParams.set("test", "1");
        url.searchParams.set("link", newCode);
        inviteUrl = url.toString();
  } else {
        // 本番モードでは従来どおりLIFFのURLを発行する
        inviteUrl =
          `https://liff.line.me/${import.meta.env.VITE_LIFF_ID}?link=${newCode}`;
  }

   // 発行したURLを画面に表示する
      setCode(inviteUrl);
      setCopied(false);
 }



  // URLをコピーする
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      window.prompt("URLを選択してコピーしてください", code);
    }
  }

  

  // LINEの友だちを選んで招待URLを送る
  async function shareToLine() {
    if (!code) return;

    try {
      // シェアターゲットピッカーが使えるか確認
      if (!liff.isApiAvailable("shareTargetPicker")) {
        alert(
          "LINEの共有機能を利用できません。LINEアプリ内から開き直してください。"
        );
        return;
      }

      // 送信先を1人選んで招待URLを送信
      await liff.shareTargetPicker(
        [
          {
            type: "text",
            text: `見守りアプリの連携はこちらから：\n${code}`,
          },
        ],
        {
          isMultiple: false,
        }
      );
    } catch (error) {
      console.error("LINE共有エラー:", error);
      alert("LINEでの共有に失敗しました。もう一度お試しください。");
    }
  }


  async function handleSubmit(event) {
    event.preventDefault();

    // LINEのユーザー情報を確認
    if (!profile?.userId) {
      alert("LINEのユーザー情報を取得できませんでした。LINEから開き直してください。");
      return;
    }

    // Supabaseに登録情報を保存し、保存したデータを取得（.select().single() を追加）
    const { data, error } = await supabase
      .from("users")
      .upsert(
        {
          line_user_id: profile.userId,
          name: profile.displayName,
          roles: [registrant],
          send_notification_days: Number(notificationDays),
          prefecture: prefecture,
          city: city,
        },
        {
          onConflict: "line_user_id",
        }
      )
      .select()
      .single();

    if (error) {
      alert("登録に失敗しました：" + error.message);
      return;
    }

    // 保存できた場合だけ確認画面へ
    setSavedUser(data);
    setCompleted(true);
  }


  // 登録内容の確認画面
  if (completed) {
    return (
      <main className="registration-page">
        <div className="registration-container">
          <p className="registration-subtitle">登録内容の確認</p>
          <div className="flourish">〜 ✳ 〜</div>

          <section className="registration-section hand-drawn">
            <h2>☆ 登録内容</h2>
            <p>
              登録者：{isGuardian ? "家族・保護者" : "高齢者本人"}
            </p>
            <p>通知までの日数：{notificationDays}日後</p>
            <p>お住まいの地域：{prefecture} {city}</p>
          </section>

          <p className="registration-note">
            登録情報を保存しました。
          </p>
          <button
            type="button"
            className="btn btn-primary registration-submit"
            onClick={() => onComplete && onComplete(savedUser)}
          >
            ホーム画面へ進む →
          </button>

          <button
            type="button"
            className="btn btn-primary registration-submit"
            onClick={() => setCompleted(false)}
          >
            入力画面に戻る
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="registration-page">
      <div className="registration-container">
        <p className="registration-subtitle">見守り登録フォーム</p>

        <p className="registration-description">
          {isGuardian
            ? "毎日のチェックインで、高齢者の安否を確認しましょう。"
            : "毎日のチェックインで、ご自身の安心を守りましょう。"}
        </p>

        <form onSubmit={handleSubmit}>
          {/* 1. 登録者 */}
          <section className="registration-section hand-drawn">
            <h2>☆ 1. 登録者</h2>
            <p>どなたが登録しますか？</p>

            <div className="registration-options">
              <label className="registration-choice">
                <input
                  type="radio"
                  name="registrant"
                  value="senior"
                  checked={registrant === "senior"}
                  onChange={(event) => setRegistrant(event.target.value)}
                />
                <span>高齢者本人</span>
              </label>

              <label className="registration-choice">
                <input
                  type="radio"
                  name="registrant"
                  value="guardian"
                  checked={registrant === "guardian"}
                  onChange={(event) => setRegistrant(event.target.value)}
                />
                <span>家族・保護者</span>
              </label>
            </div>
          </section>

          {/* 2. 通知までの日数 */}
          <section className="registration-section hand-drawn">
            <h2>☆ 2. 通知までの日数</h2>
            <p>
              {isGuardian
                ? "高齢者のチェックインがない場合、何日後に通知しますか？"
                : "チェックインがない場合、何日後に家族へ通知しますか？"}
            </p>

            <div className="day-options">
              {["1", "2", "3"].map((day) => (
                <label
                  className={`day-option ${
                    notificationDays === day ? "selected" : ""
                  }`}
                  key={day}
                >
                  <input
                    type="radio"
                    name="notificationDays"
                    value={day}
                    checked={notificationDays === day}
                    onChange={(event) =>
                      setNotificationDays(event.target.value)
                    }
                  />
                  <span>{day}日後</span>
                </label>
              ))}
            </div>
          </section>

          {/* 3. お住まいの地域 */}
          <section className="registration-section hand-drawn">
            <h2>☆ 3. お住まいの地域</h2>
            <p>
              {isGuardian
                ? "高齢者様のお住まいの地域を選択してください。"
                : "ご自身のお住まいの地域を選択してください。"}
            </p>

            <label className="registration-field">
              <span>都道府県</span>
              <select
                className="form-control"
                value={prefecture}
                onChange={handlePrefectureChange}
                required
              >
                <option value="">選択してください</option>
                {prefectures.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            <label className="registration-field">
              <span>市区町村</span>
              <select
                className="form-control"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                disabled={!prefecture || loadingCities || !!cityError}
                required
              >
                <option value="">
                  {!prefecture
                    ? "先に都道府県を選択してください"
                    : loadingCities
                      ? "読み込み中..."
                      : cityError
                        ? "一覧を読み込めませんでした"
                        : "市区町村を選択してください"}
                </option>

                {filteredCities.map((item, index) => (
                  <option
                    key={`${item.pref}-${item.city}-${index}`}
                    value={item.city}
                  >
                    {item.city}
                  </option>
                ))}
              </select>

              {cityError && (
                <span className="registration-note">{cityError}</span>
              )}
            </label>
          </section>

          {/* 4. 連携用URL */}
          <section className="registration-section hand-drawn">
            <h2>☆ 4. 緊急連絡先との連携</h2>
            <p>
              {isGuardian
                ? "連携用URLを発行して、高齢者本人に送りましょう。"
                : "連携用URLを発行して、家族・保護者に送りましょう。"}
            </p>

            <button
              type="button"
              className="btn btn-outline-primary secondary-button"
              onClick={generateCode}
            >
              連携用URLを発行する
            </button>

            {code && (
              <div className="code-card">
                <p className="code-label">連携用URL</p>

                <div className="code-row">
                  <input
                    className="form-control"
                    aria-label="連携用URL"
                    value={code}
                    readOnly
                  />

                  <button
                    type="button"
                    className="btn btn-primary copy-button"
                    onClick={copyCode}
                  >
                    {copied ? "コピー済み ✓" : "URLをコピー"}
                  </button>
                </div>

                {!isTestMode && (
                  <button
                  type="button"
                  className="btn btn-outline-primary secondary-button"
                  onClick={shareToLine}
                  >
                   LINEで共有
                  </button>
                )}

                <p className="registration-note">
                  {copied
                    ? "URLをコピーしました。LINEで相手に送りましょう。"
                    : "URLをコピーするか、LINEで共有してください。"}
                </p>
              </div>
            )}

            
          </section>

          <button type="submit" className="btn btn-primary registration-submit">
            登録内容を確認する　→
          </button>
        </form>

      </div>
    </main>
  );
}

export default RegistrationForm;

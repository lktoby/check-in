// 登録された「都道府県」「市区町村」の名前から、全国地方公共団体コード（6桁）を引く
// 登録フォームと同じ一覧（Code for FUKUI の localgovjp）を使うので、名前は必ず一致する
const LOCALGOV_URL = "https://code4fukui.github.io/localgovjp/localgovjp.json";

let listPromise = null;

function loadList() {
  listPromise ??= fetch(LOCALGOV_URL)
    .then((response) => {
      if (!response.ok) throw new Error("市区町村一覧の取得に失敗しました");
      return response.json();
    })
    .catch((error) => {
      listPromise = null; // 次に呼ばれたときにやり直す
      throw error;
    });
  return listPromise;
}

// 政令市を市全体で登録している場合（例:「札幌市」）は、各区（「札幌市 中央区」など）のコードも含める
export async function findMunicipalityCodes(prefecture, city) {
  if (!prefecture || !city) return [];
  const list = await loadList();
  return list
    .filter((item) => item.pref === prefecture && (item.city === city || item.city?.startsWith(`${city} `)))
    .map((item) => item.lgcode);
}

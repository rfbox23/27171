// 經銷商預定頁：選名字＋四碼登入（背後 Firebase Auth），看行程/天氣/預測、下單、看自己的訂單。
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  setPersistence, browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, addDoc,
  query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// 經銷商名單（名字對應登入 email；四碼密碼由老闆提供，不寫在這裡）
const DEALERS = [
  ["余文全","dealer22"],["來來","dealer02"],["劉家銀","dealer03"],["劉興訓","dealer04"],
  ["吳位三","dealer05"],["吳文郎","dealer06"],["張茂獻","dealer07"],["明芳","dealer08"],
  ["李建勝","dealer09"],["林清鴻","dealer10"],["簡紫常","dealer11"],["英李","dealer12"],
  ["邱兆民","dealer13"],["鄧信封","dealer14"],["鄭煙","dealer15"],["鄭耀明","dealer16"],
  ["鍾榮丰","dealer17"],["鍾永勝","dealer18"],["阿福","dealer19"],["黃永安","dealer20"],
  ["黃永輝","dealer21"]
];
// 六種魚：單尾大小區間（斤，土鯽用兩）與刻度
const FISH = [
  { name: "吳郭魚", min: 0.5, max: 7, step: 0.5, unit: "斤" },
  { name: "草魚", min: 1, max: 30, step: 1, unit: "斤" },
  { name: "烏鰡", min: 1, max: 60, step: 1, unit: "斤" },
  { name: "大頭", min: 1, max: 20, step: 1, unit: "斤" },
  { name: "鯉魚", min: 0.5, max: 10, step: 0.5, unit: "斤" },
  { name: "土鯽", min: 1, max: 20, step: 1, unit: "兩" }
];
const fmtNum = (n) => (Number.isInteger(n) ? String(n) : String(n));
// 訂單項目顯示（新格式 fish/sizeMin/sizeMax，舊格式 spec 相容）
const itemText = (x) => x.fish
  ? `${esc(x.fish)} ${fmtNum(x.sizeMin)}–${fmtNum(x.sizeMax)} ${esc(x.sizeUnit || "斤")}／${x.jin} 斤`
  : `${esc(x.spec || "")} ${x.jin} 斤`;
const LOCS = { xinwu: { name: "新屋", lat: 24.97, lon: 121.07 },
               hukou: { name: "湖口", lat: 24.90, lon: 121.04 } };
let curLoc = "xinwu";
let me = null; // {name,email}

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
// 登入記住：明確用 local persistence，下次打開不用再登入或選名字
setPersistence(auth, browserLocalPersistence).catch(() => {});
const REMEMBER_KEY = "27171-dealer-id";
const db = getFirestore(app);

$("dealerName").innerHTML = DEALERS.map(([n, id]) =>
  `<option value="${id}">${esc(n)}</option>`).join("");
// Auth 失效時預選上次記住的名字，只需輸四碼
try {
  const remembered = localStorage.getItem(REMEMBER_KEY);
  if (remembered && DEALERS.some(([, id]) => id === remembered))
    $("dealerName").value = remembered;
} catch (e) {}
// 下單區：每種魚一張卡，雙頭區間條選單尾大小，+/- 以 100 斤調整訂購量（0–2000）
const fishState = FISH.map((f) => ({ lo: f.min, hi: f.max, jin: 0 }));
$("fishList").innerHTML = FISH.map((f, i) =>
  `<div class="fish-card" id="fishCard${i}">` +
  `<div class="fish-head"><span class="fish-name">${esc(f.name)}</span>` +
  `<span class="fish-size" id="fishSize${i}"></span></div>` +
  `<div class="dual"><div class="track"></div><div class="fill" id="fill${i}"></div>` +
  `<input type="range" id="lo${i}" min="${f.min}" max="${f.max}" step="${f.step}" value="${f.min}" aria-label="${esc(f.name)}最小">` +
  `<input type="range" id="hi${i}" min="${f.min}" max="${f.max}" step="${f.step}" value="${f.max}" aria-label="${esc(f.name)}最大"></div>` +
  `<div class="range-ends"><span>${fmtNum(f.min)} ${f.unit}</span><span>單尾大小</span><span>${fmtNum(f.max)} ${f.unit}</span></div>` +
  `<div class="jin-row"><button type="button" class="ghost" id="jinMinus${i}">−</button>` +
  `<div class="jin-val" id="jinVal${i}"></div>` +
  `<button type="button" id="jinPlus${i}">+</button></div></div>`).join("");

function renderFish(i) {
  const f = FISH[i], s = fishState[i];
  $("fishSize" + i).textContent = `${f.name} ${fmtNum(s.lo)}–${fmtNum(s.hi)} ${f.unit}`;
  const pct = (v) => ((v - f.min) / (f.max - f.min)) * 100;
  $("fill" + i).style.left = pct(s.lo) + "%";
  $("fill" + i).style.width = (pct(s.hi) - pct(s.lo)) + "%";
  $("jinVal" + i).innerHTML = s.jin > 0 ? `${s.jin} <small>斤</small>` : `0 <small>斤（不訂）</small>`;
  $("fishCard" + i).classList.toggle("active", s.jin > 0);
  const total = fishState.reduce((a, x) => a + x.jin, 0);
  $("orderTotal").textContent = total > 0 ? `合計 ${total} 斤` : "";
}
FISH.forEach((f, i) => {
  const s = fishState[i];
  $("lo" + i).addEventListener("input", (e) => {
    s.lo = Math.min(Number(e.target.value), s.hi); e.target.value = s.lo; renderFish(i);
  });
  $("hi" + i).addEventListener("input", (e) => {
    s.hi = Math.max(Number(e.target.value), s.lo); e.target.value = s.hi; renderFish(i);
  });
  $("jinMinus" + i).addEventListener("click", () => { s.jin = Math.max(0, s.jin - 100); renderFish(i); });
  $("jinPlus" + i).addEventListener("click", () => { s.jin = Math.min(2000, s.jin + 100); renderFish(i); });
  renderFish(i);
});
$("wantDate").value = new Date(Date.now() + 864e5).toISOString().slice(0, 10);

$("loginBtn").addEventListener("click", async () => {
  $("loginErr").textContent = "";
  const id = $("dealerName").value;
  const pin = $("pin").value.trim();
  if (!/^\d{4}$/.test(pin)) { $("loginErr").textContent = "請輸入四碼數字密碼。"; return; }
  try {
    await setPersistence(auth, browserLocalPersistence);
    await signInWithEmailAndPassword(auth, id + "@27171.tw", "27171-" + pin);
    try { localStorage.setItem(REMEMBER_KEY, id); } catch (e) {}
  } catch (e) {
    $("loginErr").textContent = "登入失敗，名字或四碼密碼不對，請再試一次。";
  }
});
$("logoutBtn").addEventListener("click", async () => {
  try { localStorage.removeItem(REMEMBER_KEY); } catch (e) {}
  await signOut(auth);
});
$("refreshBtn").addEventListener("click", loadAll);
document.querySelectorAll(".loc-btn").forEach((b) =>
  b.addEventListener("click", () => { curLoc = b.dataset.loc; loadWeather(); }));

onAuthStateChanged(auth, async (user) => {
  const found = user && DEALERS.find(([, id]) => user.email === id + "@27171.tw");
  me = found ? { name: found[0], email: user.email } : null;
  if (found) { try { localStorage.setItem(REMEMBER_KEY, found[1]); } catch (e) {} }
  $("loadingCard").classList.add("hidden");
  $("loginCard").classList.toggle("hidden", !!me);
  $("dealerArea").classList.toggle("hidden", !me);
  if (user && !me) { $("loginErr").textContent = "這個帳號不是經銷商帳號。"; await signOut(auth); return; }
  if (me) { $("who").textContent = "您好，" + me.name; await loadAll(); }
});

async function loadAll() {
  await Promise.allSettled([loadSchedule(), loadWeather(), loadMyOrders()]);
}

const STATUS = { normal: ["正常", "ok"], less: ["減量", "less"], cancelled: ["取消", "cancel"] };
async function loadSchedule() {
  const tb = $("scheduleTable");
  try {
    const snap = await getDoc(doc(db, "settings", "dealerSchedule"));
    const days = (snap.exists() && snap.data().days) || [];
    const today = new Date().toISOString().slice(0, 10);
    const rows = days.filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    tb.innerHTML = rows.length ? rows.map((d) => {
      const [label, cls] = STATUS[d.status] || STATUS.normal;
      return `<tr><td>${esc(d.date)}</td><td><b>${esc(d.pond || "")}</b></td>` +
        `<td><span class="tag ${cls}">${label}</span></td><td>${esc(d.note || "")}</td></tr>`;
    }).join("") : `<tr><td colspan="4">本週行程尚未公布，請稍後再看或打電話問老闆。</td></tr>`;
  } catch (e) {
    tb.innerHTML = `<tr><td colspan="4">行程讀取失敗，請重新整理。</td></tr>`;
  }
}

// 漁獲預測 v2.0 雙引擎簡化版：依清晨氣溫、風速、雲量、降雨與前幾日溫度趨勢估等級區間。
function predictLevel(day, prevDays) {
  const { temp, windKmh, cloud, rainProb } = day;
  const windMph = windKmh / 1.609;
  const prevAvg = prevDays.length
    ? prevDays.reduce((a, d) => a + d.temp, 0) / prevDays.length : temp;
  const warming = prevDays.length >= 2 && temp >= prevAvg - 1 && prevAvg >= 15;
  const coldFront = prevDays.length && temp <= prevDays[prevDays.length - 1].temp - 2;
  let lo, hi;
  if (warming && windMph >= 5 && cloud >= 40) { lo = 4; hi = 5; }        // 模式B 暖水搶食
  else if (coldFront && windMph >= 8 && cloud >= 50) { lo = 3; hi = 4; } // 模式A 冷鋒對流
  else if (windMph >= 15) { lo = 2; hi = 3; }                            // 強冷風對流保底
  else if (cloud < 30 && windMph < 5) { lo = 1; hi = 2; }                // 晴天熱分層偏低
  else if (temp < 12) { lo = 1; hi = 2; }
  else { lo = 2; hi = 3; }
  if (rainProb >= 80) { lo = Math.max(1, lo - 1); hi = Math.max(lo, hi - 1); }
  return lo === hi ? `${lo} 級` : `${lo}～${hi} 級`;
}

async function loadWeather() {
  const loc = LOCS[curLoc];
  const tb = $("forecastTable");
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
      `&hourly=temperature_2m,wind_speed_10m,cloud_cover,precipitation_probability` +
      `&current=temperature_2m,wind_speed_10m&timezone=Asia%2FTaipei&past_days=3&forecast_days=7`;
    const data = await (await fetch(url)).json();
    $("weatherNow").textContent =
      `${loc.name}現在 ${Math.round(data.current.temperature_2m)}°C、風速 ${Math.round(data.current.wind_speed_10m)} km/h`;
    const byDay = {};
    data.hourly.time.forEach((t, i) => {
      const [date, hour] = t.split("T");
      const h = parseInt(hour, 10);
      if (h < 6 || h > 9) return;
      (byDay[date] = byDay[date] || []).push({
        temp: data.hourly.temperature_2m[i], wind: data.hourly.wind_speed_10m[i],
        cloud: data.hourly.cloud_cover[i], rain: data.hourly.precipitation_probability[i] || 0
      });
    });
    const days = Object.keys(byDay).sort().map((date) => {
      const rows = byDay[date], avg = (k) => rows.reduce((a, r) => a + r[k], 0) / rows.length;
      return { date, temp: avg("temp"), windKmh: avg("wind"), cloud: avg("cloud"), rainProb: Math.max(...rows.map((r) => r.rain)) };
    });
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
    tb.innerHTML = days.filter((d) => d.date >= today).map((d) => {
      const idx = days.indexOf(d);
      const prev = days.slice(Math.max(0, idx - 3), idx);
      return `<tr><td>${esc(d.date.slice(5))}</td><td>${d.temp.toFixed(0)}°C</td>` +
        `<td>${d.windKmh.toFixed(0)} km/h</td><td>${d.rainProb.toFixed(0)}%</td>` +
        `<td class="level">約 ${predictLevel(d, prev)}</td></tr>`;
    }).join("");
  } catch (e) {
    tb.innerHTML = `<tr><td colspan="5">天氣讀取失敗，請重新整理。</td></tr>`;
  }
}

$("submitBtn").addEventListener("click", async () => {
  $("submitErr").textContent = ""; $("submitOk").textContent = "";
  const items = FISH.map((f, i) => ({ fish: f.name, sizeMin: fishState[i].lo,
      sizeMax: fishState[i].hi, sizeUnit: f.unit, jin: fishState[i].jin }))
    .filter((x) => x.jin > 0);
  if (!items.length) { $("submitErr").textContent = "請至少選一種魚並按 + 加斤數。"; return; }
  if (!$("wantDate").value) { $("submitErr").textContent = "請選希望日期。"; return; }
  $("submitBtn").disabled = true;
  try {
    await addDoc(collection(db, "dealerOrders"), {
      dealerEmail: me.email, dealerName: me.name,
      items, totalJin: items.reduce((a, x) => a + x.jin, 0),
      wantDate: $("wantDate").value, note: $("note").value.trim(),
      status: "pending", createdAt: serverTimestamp()
    });
    FISH.forEach((f, i) => { fishState[i] = { lo: f.min, hi: f.max, jin: 0 };
      $("lo" + i).value = f.min; $("hi" + i).value = f.max; renderFish(i); });
    $("note").value = "";
    $("submitOk").textContent = "預定已送出，老闆確認後狀態會變成「已確認」。";
    await loadMyOrders();
  } catch (e) {
    $("submitErr").textContent = "送出失敗，請再試一次；一直失敗請打電話給老闆。";
  } finally { $("submitBtn").disabled = false; }
});

const OSTATUS = { pending: ["待確認", "pending"], confirmed: ["已確認", "confirmed"], cancelled: ["已取消", "cancelled"] };
async function loadMyOrders() {
  const tb = $("myOrders");
  try {
    const q = query(collection(db, "dealerOrders"), where("dealerEmail", "==", me.email));
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => d.data())
      .sort((a, b) => (b.wantDate || "").localeCompare(a.wantDate || ""));
    tb.innerHTML = rows.length ? rows.map((o) => {
      const [label, cls] = OSTATUS[o.status] || OSTATUS.pending;
      const items = (o.items || []).map(itemText).join("、");
      return `<tr><td>${esc(o.wantDate || "")}</td><td>${items}</td><td>${esc(o.note || "")}</td>` +
        `<td><span class="tag ${cls}">${label}</span></td></tr>`;
    }).join("") : `<tr><td colspan="4">還沒有訂單。</td></tr>`;
  } catch (e) {
    tb.innerHTML = `<tr><td colspan="4">訂單讀取失敗，請重新整理。</td></tr>`;
  }
}

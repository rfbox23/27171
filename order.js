// 台灣鯛客人訂購頁：送出訂單寫入 Firestore，查詢/加購查 Firestore。
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore, collection, addDoc, doc, getDoc, getDocs,
  query, where, serverTimestamp, deleteDoc, limit
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const money = (n) => "$" + Math.round(n).toLocaleString("zh-TW");
const jin1 = (n) => (Math.round(n * 10) / 10).toString();

// 本週預設設定（老闆在後台改了 settings/current 後會自動套用）
let SETTINGS = {
  weekId: "2026-12-30",          // 本週代號（取貨週）
  pricePerJin: 35,               // 每台斤價格
  slaughterFeePerJin: 10,        // 舊版單一加價（相容用，視為二去）
  fee2: 10,                      // 代工費：二去每台斤
  fee3: 15,                      // 代工費：三去每台斤
  deadline: "2026-12-29T20:00:00+08:00", // 結單時間
  pickupOptions: ["12月30日（週三）17:00"]
};

let db = null;
try {
  if (!window.FIREBASE_CONFIG || window.FIREBASE_CONFIG.apiKey === "YOUR_API_KEY") {
    throw new Error("not-configured");
  }
  db = getFirestore(initializeApp(window.FIREBASE_CONFIG));
} catch (e) {
  db = null; // 尚未設定 Firebase：頁面可看，但不能送單
}

async function loadSettings() {
  if (!db) return;
  try {
    const snap = await getDoc(doc(db, "settings", "current"));
    if (snap.exists()) SETTINGS = Object.assign({}, SETTINGS, snap.data());
  } catch (e) { /* 用預設值 */ }
}

const picked = (name) => document.querySelector('input[name="' + name + '"]:checked').value;
const amount = () => Math.max(0, parseInt($("amountInput").value, 10) || 0);
// 顯示用：資料值「不代宰」不變，畫面顯示「不用處理」
const dispSlaughter = (v) => (v === "不代宰" ? "不用處理" : v);
// 分級代工費：二去 fee2、三去 fee3、不用處理 0；舊設定只有 slaughterFeePerJin 時二去沿用舊值
const feeFor = (slaughter) => slaughter === "二去"
  ? (SETTINGS.fee2 ?? SETTINGS.slaughterFeePerJin ?? 10)
  : slaughter === "三去" ? (SETTINGS.fee3 ?? 15) : 0;

function calc() {
  const slaughter = picked("slaughter");
  const rate = SETTINGS.pricePerJin + feeFor(slaughter);
  const total = amount();
  const jin = rate > 0 ? total / rate : 0;
  const fish = jin * SETTINGS.pricePerJin;
  const fee = total - fish;
  return { slaughter, total, jin, fish, fee };
}

function render() {
  const c = calc();
  $("convertLabel").textContent = money(c.total) + " 約可買";
  $("convertJin").textContent = jin1(c.jin);
  $("convertSub").textContent = c.slaughter === "不代宰"
    ? "每台斤 $" + SETTINGS.pricePerJin
    : "含代工處理" + c.slaughter + "（每台斤 $" + SETTINGS.pricePerJin + " + 代工費 $" + feeFor(c.slaughter) + "，以處理前重量計）";
  $("minHint").innerHTML = c.total < 500
    ? '<span class="warn">最少訂 $500，請再加一點。</span>' : "";
  $("sumFishLabel").textContent = "魚款（約 " + jin1(c.jin) + " 台斤）";
  $("sumFish").textContent = money(c.fish);
  $("sumFeeRow").style.display = c.slaughter === "不代宰" ? "none" : "";
  $("sumFee").textContent = money(c.fee);
  $("sumTotal").textContent = money(c.total);
  $("stickyDesc").textContent = picked("size") + "・" + dispSlaughter(c.slaughter) + "・約 " + jin1(c.jin) + " 台斤";
  $("stickyTotal").textContent = money(c.total);
  document.querySelectorAll("#amountChips button").forEach((b) => {
    const v = parseInt(b.dataset.v, 10);
    b.classList.toggle("on", v === c.total);
    const rate = SETTINGS.pricePerJin + feeFor(c.slaughter);
    b.innerHTML = money(v) + "<small>約 " + jin1(v / rate) + " 台斤</small>";
  });
  const closed = Date.now() > new Date(SETTINGS.deadline).getTime();
  $("submitBtn").disabled = closed;
  $("submitBtn").textContent = closed ? "已結單" : "送出預訂";
  if (closed) $("deadlineBanner").innerHTML = "<b>已結單</b><br>本週預訂已截止，下週再來。";
}

function buildChips() {
  $("amountChips").innerHTML = [500, 1000, 1500, 2000, 3000]
    .map((v) => '<button type="button" data-v="' + v + '"></button>').join("");
  document.querySelectorAll("#amountChips button").forEach((b) => {
    b.addEventListener("click", () => { $("amountInput").value = b.dataset.v; render(); });
  });
}

const normPhone = (s) => (s || "").replace(/\D/g, "");
const validPhone = (s) => /^09\d{8}$/.test(normPhone(s));

// 網站抓不到手機本機號碼（瀏覽器不開放）；客人第一次填過後，
// 記在客人自己手機的瀏覽器裡，下次打開自動帶入，不用重打。
const REMEMBER_KEY = "27171-customer";
function rememberCustomer(phone, name) {
  try { localStorage.setItem(REMEMBER_KEY, JSON.stringify({ phone, name: name || "" })); } catch (e) {}
}
function prefillCustomer() {
  try {
    const saved = JSON.parse(localStorage.getItem(REMEMBER_KEY) || "null");
    if (!saved || !validPhone(saved.phone)) return;
    if (!$("phoneInput").value) $("phoneInput").value = saved.phone;
    if (!$("queryPhone").value) $("queryPhone").value = saved.phone;
    if (saved.name && !$("nameInput").value) $("nameInput").value = saved.name;
  } catch (e) {}
}

// 客人第一次把電話打完整（09 開頭 10 碼）就立刻存，不用等送出訂單；
// 訂購欄與查詢欄互相同步，下次打開自動帶入。
function savePhoneOnInput(sourceId, otherId) {
  const phone = normPhone($(sourceId).value);
  if (!validPhone(phone)) return;
  rememberCustomer(phone, $("nameInput").value.trim());
  if (!$(otherId).value) $(otherId).value = phone;
}
$("phoneInput").addEventListener("input", () => savePhoneOnInput("phoneInput", "queryPhone"));
$("queryPhone").addEventListener("input", () => savePhoneOnInput("queryPhone", "phoneInput"));
$("nameInput").addEventListener("input", () => {
  const phone = normPhone($("phoneInput").value);
  if (validPhone(phone)) rememberCustomer(phone, $("nameInput").value.trim());
});

let lastOrder = null;

async function submit() {
  const c = calc();
  if (c.total < 500) { alert("最少訂 $500。"); return; }
  if (Date.now() > new Date(SETTINGS.deadline).getTime()) { alert("已結單。"); return; }
  const phone = normPhone($("phoneInput").value);
  if (!validPhone(phone)) { $("phoneError").classList.add("show"); $("phoneInput").focus(); return; }
  $("phoneError").classList.remove("show");
  if (!db) { alert("訂購系統尚未設定完成，請聯絡老闆。"); return; }

  $("submitBtn").disabled = true;
  $("submitBtn").textContent = "送出中…";
  try {
    // 黑名單檢查：失約電話不能再訂
    const bl = await getDoc(doc(db, "blacklist", phone));
    if (bl.exists()) {
      alert("這個電話先前失約未取貨，無法再預訂。如有疑問請聯絡老闆。");
      return;
    }
    const order = {
      phone: phone,
      name: $("nameInput").value.trim(),
      size: picked("size"),
      slaughter: c.slaughter,
      amount: c.total,
      jin: Math.round(c.jin * 10) / 10,
      fishAmount: Math.round(c.fish),
      slaughterFee: Math.round(c.fee),
      pickup: picked("pickup"),
      weekId: SETTINGS.weekId,
      status: "pending",
      createdAt: serverTimestamp()
    };
    const ref = await addDoc(collection(db, "orders"), order);
    rememberCustomer(phone, order.name);
    order.id = ref.id;
    lastOrder = order;
    const mine = await fetchMyOrders(phone);
    showTicket(order, mine);
  } catch (e) {
    alert("送出失敗，請檢查網路後再試一次。");
  } finally {
    render();
  }
}

async function fetchMyOrders(phone) {
  const q = query(collection(db, "orders"),
    where("phone", "==", phone), where("weekId", "==", SETTINGS.weekId), limit(50));
  const snap = await getDocs(q);
  return snap.docs.map((d) => Object.assign({ id: d.id }, d.data()))
    .filter((o) => o.status !== "cancelled");
}

function showTicket(o, mine) {
  const totalJin = mine.reduce((a, x) => a + (x.jin || 0), 0);
  const totalAmt = mine.reduce((a, x) => a + (x.amount || 0), 0);
  $("ticket").innerHTML =
    '<div style="background:#1a7f37;color:#fff;text-align:center;padding:14px;font-size:22px;font-weight:bold;border-radius:10px;margin-bottom:10px">✅ 預訂完成！</div>' +
    '<div class="ticket-head"><div class="t1">台灣鯛預訂單</div>' +
    '<div class="t2">27171.tw（愛吃魚吃魚）・到場付現</div></div><dl>' +
    row("電話", o.phone) + row("規格", o.size) +
    row("代工處理", dispSlaughter(o.slaughter) + (o.slaughter === "不代宰" ? "" : "（處理前重量計）")) +
    row("數量", "約 " + jin1(o.jin) + " 台斤") +
    row("取貨", o.pickup) +
    row("取貨地點", "新屋區興華路一段117巷67號") +
    '<div class="row grand"><dt>合計</dt><dd>' + money(o.amount) + "</dd></div></dl>" +
    '<div class="cum" style="font-size:19px;text-align:center;padding:10px">您目前預訂總數：約 <b>' + jin1(totalJin) + " 台斤</b>，合計 <b>" +
        money(totalAmt) + "</b>（共 " + mine.length + " 筆）</div>" +
    '<div style="margin-top:10px"><b>您所有預訂的單子：</b>' +
    mine.map((x, i) => '<div style="border-top:1px dashed #ccc;padding:8px 2px">第 ' + (i + 1) + ' 筆：' + x.size + '・' + dispSlaughter(x.slaughter) + '，約 ' + jin1(x.jin) + ' 台斤，' + money(x.amount) + '<br>取貨：' + x.pickup + '</div>').join("") +
    "</div>" +
    '<div style="text-align:center;padding:6px;font-weight:bold">請截圖保存，取貨時給老闆看</div>' +
    '<div style="background:#fff7e0;border:2px dashed #e8a90c;border-radius:12px;text-align:center;padding:12px;margin-top:10px;font-weight:bold;color:#5c4300">' +
    "⭐ 再提醒一次：請加入最愛／加到手機主畫面，防止遺失連結<br>" +
    "取貨地點與地圖都在 27171.tw 裡，遺失連結會找不到地標<br>" +
    "點訂單卡下面的黃色按鈕照步驟加入</div>";
  $("orderCard").classList.add("show"); $("orderCard").scrollIntoView({ behavior: "smooth" });
}
const row = (k, v) => '<div class="row"><dt>' + k + "</dt><dd>" + v + "</dd></div>";

async function queryOrders() {
  const phone = normPhone($("queryPhone").value);
  const box = $("queryResult");
  if (!validPhone(phone)) { box.innerHTML = '<p class="warn">請填正確的手機號碼。</p>'; return; }
  if (!db) { box.innerHTML = '<p class="warn">系統尚未設定完成。</p>'; return; }
  box.innerHTML = "<p>查詢中…</p>";
  try {
    const mine = await fetchMyOrders(phone);
    rememberCustomer(phone, $("nameInput").value.trim());
    if (!mine.length) { box.innerHTML = "<p>本週沒有這個電話的訂單。</p>"; return; }
    const totalJin = mine.reduce((a, x) => a + (x.jin || 0), 0);
    const totalAmt = mine.reduce((a, x) => a + (x.amount || 0), 0);
    const closed = Date.now() > new Date(SETTINGS.deadline).getTime();
    box.innerHTML = mine.map((o) =>
      '<div class="summary"><dl>' +
      row("規格／處理", o.size + "・" + dispSlaughter(o.slaughter)) +
      row("數量", "約 " + jin1(o.jin) + " 台斤") +
      row("取貨", o.pickup) +
      row("金額", money(o.amount)) + "</dl>" +
      (closed
        ? '<p class="warn" style="margin-top:8px">已結單，如需取消請加入 LINE 群組告訴我們</p>'
        : '<button type="button" class="btn" data-del="' + o.id + '" data-amt="' + o.amount + '" style="background:#c0392b;color:#fff;margin-top:8px">刪除這筆訂單</button>') +
      '</div>').join("") +
      '<p><b>這次總共購買：約 ' + jin1(totalJin) + " 台斤，合計 " + money(totalAmt) +
      "（共 " + mine.length + ' 筆）</b></p>' +
      '<button type="button" class="btn btn-main" id="addonBtn">加購（再填一次）</button>';
    box.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
      if (Date.now() > new Date(SETTINGS.deadline).getTime()) { alert("已結單，如需取消請加入 LINE 群組告訴我們"); queryOrders(); return; }
      const input = prompt("請輸入這筆訂單金額確認刪除");
      if (input === null) return;
      if (Number(String(input).replace(/[^0-9]/g, "")) !== Number(b.dataset.amt)) { alert("金額不對，未刪除"); return; }
      b.disabled = true; b.textContent = "刪除中…";
      try { await deleteDoc(doc(db, "orders", b.dataset.del)); queryOrders(); }
      catch (e) { alert("刪除失敗，請稍後再試。"); b.disabled = false; b.textContent = "刪除這筆訂單"; }
    }));
    $("addonBtn").addEventListener("click", () => {
      $("phoneInput").value = phone;
      $("addonBanner").className = "addon-banner show";
      $("addonBanner").textContent = "加購模式：填好數量後按「送出預訂」，會顯示加購後的總數量。";
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  } catch (e) {
    box.innerHTML = '<p class="warn">查詢失敗，請稍後再試。</p>';
  }
}

$("copyBtn").addEventListener("click", async () => {
  if (!lastOrder) return;
  const o = lastOrder;
  const text = "台灣鯛預訂單（27171.tw 愛吃魚吃魚）\n電話：" + o.phone +
    "\n規格：" + o.size + "・" + dispSlaughter(o.slaughter) + "\n數量：約 " + jin1(o.jin) +
    " 台斤，合計 " + money(o.amount) + "\n取貨：" + o.pickup +
    "，新屋區興華路一段117巷67號，到場付現" +
    "\n⭐ 請加入最愛／加到手機主畫面，防止遺失連結，取貨地點與地圖都在連結裡：" +
    "\nhttps://27171.tw";
  try {
    await navigator.clipboard.writeText(text);
    $("copyHint").textContent = "已複製。";
  } catch (e) {
    $("copyHint").textContent = "複製失敗，請直接截圖訂單卡，取貨時給老闆看。";
  }
});

document.querySelectorAll('input[name="size"],input[name="slaughter"],input[name="pickup"]')
  .forEach((el) => el.addEventListener("change", render));
$("amountInput").addEventListener("input", render);
$("amtMinus").addEventListener("click", () => {
  $("amountInput").value = Math.max(500, amount() - 100); render();
});
$("amtPlus").addEventListener("click", () => {
  $("amountInput").value = amount() + 100; render();
});
$("submitBtn").addEventListener("click", submit);
$("queryBtn").addEventListener("click", queryOrders);

// 加入最愛／加到主畫面：提醒客人防止遺失訂購連結。
// 瀏覽器不允許網頁自動加入最愛，所以依手機類型顯示正確步驟。
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  // Android／電腦 Chrome 可一鍵安裝：按鈕改成一鍵加入
  document.querySelectorAll(".fav-btn").forEach((b) => {
    b.textContent = "⭐ 一鍵加入主畫面";
  });
});

function favSteps() {
  const ua = navigator.userAgent || "";
  const inApp = /Line\/|FBAN|FBAV|Instagram|Messenger/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  if (inApp) {
    return [
      "您現在是在 LINE／Facebook 裡面打開，先點右上角的「⋯」或「︙」",
      "選「用 Safari 開啟」或「用 Chrome 開啟」",
      "打開後，再點本頁最上面的「⭐ 加入最愛／加到主畫面」照步驟加入"
    ];
  }
  if (ios) {
    return [
      "點瀏覽器上的「分享」按鈕（方框加向上箭頭）",
      "往下滑，選「加入主畫面」（想加書籤就選「加入書籤／加入喜好項目」）",
      "名稱不用改，點右上角「加入」就完成了",
      "以後在手機主畫面點「愛吃魚27171」圖示，就能直接訂購"
    ];
  }
  if (android) {
    return [
      "點瀏覽器右上角的「︙」選單",
      "選「加入主畫面」或「加到書籤／加入最愛」",
      "名稱不用改，點「加入／新增」就完成了",
      "以後在手機主畫面點「愛吃魚27171」圖示，就能直接訂購"
    ];
  }
  return [
    "按鍵盤 Ctrl＋D（Mac 是 Cmd＋D），或點網址列右邊的星星 ☆",
    "選「加入書籤／加入最愛」，名稱不用改",
    "以後從書籤／最愛點開，就能直接訂購"
  ];
}

function openFavModal() {
  $("favSteps").innerHTML = favSteps().map((s) => "<li>" + s + "</li>").join("");
  $("favCopyHint").textContent = "";
  $("favModal").classList.add("show");
}
function closeFavModal() {
  $("favModal").classList.remove("show");
}

document.querySelectorAll(".fav-btn").forEach((b) => {
  b.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      try { await installPrompt.userChoice; } catch (e) { /* 改顯示步驟 */ }
      installPrompt = null;
      return;
    }
    openFavModal();
  });
});
$("favCloseBtn").addEventListener("click", closeFavModal);
$("favModal").addEventListener("click", (e) => {
  if (e.target === $("favModal")) closeFavModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeFavModal();
});
$("favCopyBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText("https://27171.tw");
    $("favCopyHint").textContent = "已複製訂購連結 https://27171.tw";
  } catch (e) {
    $("favCopyHint").textContent = "複製失敗，請記住網址 27171.tw（愛吃魚吃魚）";
  }
});

// 已從主畫面圖示打開（已加入）：不用再提醒加入最愛
if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
  document.querySelectorAll(".fav-bar, .fav-remind").forEach((el) => {
    el.style.display = "none";
  });
}

buildChips();
prefillCustomer();
render();
loadSettings().then(render);

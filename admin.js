// 老闆後台：Firebase Auth 登入後才看得到本週訂單量與代宰數量。
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc,
  deleteDoc, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const money = (n) => "$" + Math.round(n).toLocaleString("zh-TW");
const jin1 = (n) => (Math.round(n * 10) / 10).toString();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let SETTINGS = {
  weekId: "2026-12-24", pricePerJin: 35, slaughterFeePerJin: 10,
  deadline: "2026-12-23T23:59:59+08:00",
  pickupOptions: ["12月24日（週四）17:00", "12月25日（週五）14:00"]
};
let orders = [];

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);

$("loginBtn").addEventListener("click", async () => {
  $("loginErr").textContent = "";
  try {
    await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value);
  } catch (e) {
    $("loginErr").textContent = "登入失敗，請檢查 Email 與密碼。";
  }
});
$("logoutBtn").addEventListener("click", () => signOut(auth));
$("refreshBtn").addEventListener("click", loadAll);

onAuthStateChanged(auth, async (user) => {
  const isOwner = !!user && (window.OWNER_EMAILS || [window.OWNER_EMAIL]).includes(user.email);
  $("loginCard").classList.toggle("hidden", isOwner);
  $("adminArea").classList.toggle("hidden", !isOwner);
  if (user && !isOwner) {
    $("loginErr").textContent = "這個帳號不是老闆帳號，無法看後台。";
    await signOut(auth);
    return;
  }
  if (isOwner) {
    $("who").textContent = "已登入：" + user.email;
    await loadAll();
  }
});

async function loadAll() {
  const snap = await getDoc(doc(db, "settings", "current"));
  if (snap.exists()) SETTINGS = Object.assign({}, SETTINGS, snap.data());
  fillSettingsForm();
  const q = query(collection(db, "orders"), where("weekId", "==", SETTINGS.weekId));
  const os = await getDocs(q);
  orders = os.docs.map((d) => Object.assign({ id: d.id }, d.data()));
  renderStats();
  await renderBlacklist();
}

function activeOrders() {
  return orders.filter((o) => o.status !== "cancelled");
}

function renderStats() {
  const list = activeOrders();
  $("weekLabel").textContent = SETTINGS.weekId;
  const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  $("stCount").textContent = list.length;
  $("stJin").textContent = jin1(sum(list, (o) => o.jin || 0));
  $("stAmount").textContent = money(sum(list, (o) => o.amount || 0));
  $("stCustomers").textContent = new Set(list.map((o) => o.phone)).size;

  // 代宰數量
  const bySlaughter = (name) => list.filter((o) => o.slaughter === name);
  const s2 = bySlaughter("二去"), s3 = bySlaughter("三去"), sn = bySlaughter("不代宰");
  const j = (arr) => jin1(sum(arr, (o) => o.jin || 0));
  $("slTotalJin").textContent = jin1(sum(s2.concat(s3), (o) => o.jin || 0));
  $("sl2Jin").textContent = j(s2); $("sl2Jin2").textContent = j(s2);
  $("sl3Jin").textContent = j(s3); $("sl3Jin2").textContent = j(s3);
  $("slNoneJin").textContent = j(sn); $("slNoneJin2").textContent = j(sn);
  $("sl2Count").textContent = s2.length;
  $("sl3Count").textContent = s3.length;
  $("slNoneCount").textContent = sn.length;


  // 三種規格重量
  const SIZES = ["1 斤以上不限大小", "1–2 斤", "2 斤以上"];
  const bySize = (name) => list.filter((o) => o.size === name);
  $("szAnyJin").textContent = j(bySize(SIZES[0]));
  $("sz12Jin").textContent = j(bySize(SIZES[1]));
  $("sz2Jin").textContent = j(bySize(SIZES[2]));
  const SLAUGHTERS = ["不代宰", "二去", "三去"];
  const matrix = (title, arr) => {
    const cell = (size, sl) => {
      const a = arr.filter((o) => o.size === size && o.slaughter === sl);
      return a.length ? jin1(sum(a, (o) => o.jin || 0)) + " 斤／" + a.length + " 筆" : "—";
    };
    const rows = SIZES.map((size) => {
      const a = arr.filter((o) => o.size === size);
      return "<tr><td>" + esc(size) + "</td>" +
        SLAUGHTERS.map((sl) => "<td>" + cell(size, sl) + "</td>").join("") +
        '<td class="tot">' + jin1(sum(a, (o) => o.jin || 0)) + " 斤／" + a.length + " 筆</td></tr>";
    }).join("");
    const totRow = "<tr><td>合計</td>" + SLAUGHTERS.map((sl) => {
      const a = arr.filter((o) => o.slaughter === sl);
      return '<td class="tot">' + jin1(sum(a, (o) => o.jin || 0)) + " 斤／" + a.length + " 筆</td>";
    }).join("") + '<td class="tot">' + jin1(sum(arr, (o) => o.jin || 0)) + " 斤／" + arr.length + " 筆</td></tr>";
    return "<h3>" + esc(title) + '</h3><table class="matrix"><tr><th>規格</th><th>不代宰</th><th>二去</th><th>三去</th><th>小計</th></tr>' +
      rows + totRow + "</table>";
  };
  const pickupNames = [...new Set(list.map((o) => o.pickup))].sort();
  $("sizeMatrix").innerHTML = matrix("全部取貨時間合計", list) +
    pickupNames.map((p) => matrix(p + " 取貨", list.filter((o) => o.pickup === p))).join("");
  // 依取貨時間
  const pickups = [...new Set(list.map((o) => o.pickup))];
  $("pickupTable").innerHTML = pickups.map((p) => {
    const arr = list.filter((o) => o.pickup === p);
    const slJin = sum(arr.filter((o) => o.slaughter !== "不代宰"), (o) => o.jin || 0);
    return "<tr><td>" + esc(p) + "</td><td>" + arr.length + "</td><td>" +
      jin1(sum(arr, (o) => o.jin || 0)) + "</td><td>" + jin1(slJin) +
      "</td><td>" + money(sum(arr, (o) => o.amount || 0)) + "</td></tr>";
  }).join("") || '<tr><td colspan="5">本週尚無訂單</td></tr>';

  // 每位顧客
  const byPhone = {};
  list.forEach((o) => {
    byPhone[o.phone] = byPhone[o.phone] || { name: o.name || "", count: 0, jin: 0, amount: 0 };
    byPhone[o.phone].count++; byPhone[o.phone].jin += o.jin || 0;
    byPhone[o.phone].amount += o.amount || 0;
    if (o.name) byPhone[o.phone].name = o.name;
  });
  $("customerTable").innerHTML = Object.entries(byPhone).map(([phone, c]) =>
    "<tr><td>" + esc(phone) + "</td><td>" + esc(c.name) + "</td><td>" + c.count +
    "</td><td>" + jin1(c.jin) + "</td><td>" + money(c.amount) + "</td></tr>").join("")
    || '<tr><td colspan="5">本週尚無訂單</td></tr>';

  // 訂單明細
  const statusText = { pending: "待取貨", picked: "已取貨", noshow: "失約", cancelled: "已取消" };
  $("orderTable").innerHTML = orders.map((o) =>
    "<tr><td>" + esc(o.phone) + (o.name ? "<br>" + esc(o.name) : "") + "</td><td>" +
    esc(o.size) + "・" + esc(o.slaughter) + "</td><td>" + jin1(o.jin || 0) +
    "</td><td>" + money(o.amount || 0) + "</td><td>" + esc(o.pickup) + "</td><td>" +
    (statusText[o.status] || o.status) + '</td><td class="row-btns">' +
    '<button class="small" data-act="picked" data-id="' + o.id + '">已取貨</button>' +
    '<button class="small red" data-act="noshow" data-id="' + o.id + '">失約</button>' +
    '<button class="small ghost" data-act="cancelled" data-id="' + o.id + '">取消</button>' +
    "</td></tr>").join("") || '<tr><td colspan="7">本週尚無訂單</td></tr>';

  document.querySelectorAll("#orderTable button").forEach((b) => {
    b.addEventListener("click", () => setOrderStatus(b.dataset.id, b.dataset.act));
  });
}

async function setOrderStatus(id, status) {
  const order = orders.find((o) => o.id === id);
  await updateDoc(doc(db, "orders", id), { status });
  if (status === "noshow" && order) {
    if (confirm("把電話 " + order.phone + " 加入黑名單？之後這個電話不能再預訂。")) {
      await setDoc(doc(db, "blacklist", order.phone),
        { phone: order.phone, reason: "失約未取貨", createdAt: serverTimestamp() });
    }
  }
  await loadAll();
}

async function renderBlacklist() {
  const snap = await getDocs(collection(db, "blacklist"));
  const rows = snap.docs.map((d) => d.data());
  $("blacklistTable").innerHTML = rows.map((b) =>
    "<tr><td>" + esc(b.phone) + "</td><td>" + esc(b.reason || "") +
    '</td><td><button class="small ghost" data-phone="' + esc(b.phone) +
    '">解除</button></td></tr>').join("") || '<tr><td colspan="3">目前沒有黑名單</td></tr>';
  document.querySelectorAll("#blacklistTable button").forEach((b) => {
    b.addEventListener("click", async () => {
      await deleteDoc(doc(db, "blacklist", b.dataset.phone));
      await renderBlacklist();
    });
  });
}

function fillSettingsForm() {
  $("setWeekId").value = SETTINGS.weekId;
  $("setDeadline").value = String(SETTINGS.deadline).slice(0, 16);
  $("setPrice").value = SETTINGS.pricePerJin;
  $("setFee").value = SETTINGS.slaughterFeePerJin;
  $("setPickup1").value = (SETTINGS.pickupOptions || [])[0] || "";
  $("setPickup2").value = (SETTINGS.pickupOptions || [])[1] || "";
}

$("saveSettingsBtn").addEventListener("click", async () => {
  SETTINGS = {
    weekId: $("setWeekId").value.trim(),
    deadline: $("setDeadline").value + ":59+08:00",
    pricePerJin: parseInt($("setPrice").value, 10) || 35,
    slaughterFeePerJin: parseInt($("setFee").value, 10) || 10,
    pickupOptions: [$("setPickup1").value.trim(), $("setPickup2").value.trim()].filter(Boolean)
  };
  await setDoc(doc(db, "settings", "current"), SETTINGS);
  $("settingsHint").textContent = "已儲存。";
  await loadAll();
});

$("copyStatsBtn").addEventListener("click", async () => {
  const list = activeOrders();
  const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  const s2 = list.filter((o) => o.slaughter === "二去");
  const s3 = list.filter((o) => o.slaughter === "三去");
  const text = "本週備貨統計（" + SETTINGS.weekId + "）\n" +
    "訂單 " + list.length + " 筆，總共約 " + jin1(sum(list, (o) => o.jin || 0)) +
    " 台斤，總金額 " + money(sum(list, (o) => o.amount || 0)) + "\n" +
    "代宰總共約 " + jin1(sum(s2.concat(s3), (o) => o.jin || 0)) + " 台斤" +
    "（二去 " + jin1(sum(s2, (o) => o.jin || 0)) + " 斤／" + s2.length + " 筆，" +
    "三去 " + jin1(sum(s3, (o) => o.jin || 0)) + " 斤／" + s3.length + " 筆）\n" +
    ["1 斤以上不限大小", "1–2 斤", "2 斤以上"].map((name) => {
      const arr = list.filter((o) => o.size === name);
      return name + " 約 " + jin1(sum(arr, (o) => o.jin || 0)) + " 台斤／" + arr.length + " 筆";
    }).join("\n");
  try {
    await navigator.clipboard.writeText(text);
    $("copyHint").textContent = "已複製。";
  } catch (e) {
    $("copyHint").textContent = "複製失敗。";
  }
});

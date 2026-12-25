// 老闆後台：Firebase Auth 登入後才看得到本週訂單量與代工處理數量。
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
  weekId: "2026-12-24", pricePerJin: 35, slaughterFeePerJin: 10, fee2: 10, fee3: 15,
  deadline: "2026-12-23T23:59:59+08:00",
  pickupOptions: ["12月24日（週四）17:00", "12月25日（週五）14:00"]
};
let orders = [];
let selectedConfirmPickup = ""; // 顧客確認表目前顯示的取貨時段（預設第一個時段）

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
  // 已取消、或電話確認「不來了」的訂單不計入備貨總數（確認表仍會顯示，可改回）
  return orders.filter((o) => o.status !== "cancelled" && o.confirmStatus !== "not_coming");
}

function renderStats() {
  const list = activeOrders();
  $("weekLabel").textContent = SETTINGS.weekId;
  const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  $("stCount").textContent = list.length;
  $("stJin").textContent = jin1(sum(list, (o) => o.jin || 0));
  $("stAmount").textContent = money(sum(list, (o) => o.amount || 0));
  $("stCustomers").textContent = new Set(list.map((o) => o.phone)).size;

  // 代工處理數量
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
    return "<h3>" + esc(title) + '</h3><table class="matrix"><tr><th>規格</th><th>不用處理</th><th>二去</th><th>三去</th><th>小計</th></tr>' +
      rows + totRow + "</table>";
  };
  const pickupNames = [...new Set(list.map((o) => o.pickup))].sort();
  $("sizeMatrix").innerHTML = matrix("全部取貨時間合計", list) +
    pickupNames.map((p) => matrix(p + " 取貨", list.filter((o) => o.pickup === p))).join("");
  renderConfirmTable();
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
    '<tr><td><a href="tel:' + esc(phone) + '">' + esc(phone) + "</a></td><td>" + esc(c.name) + "</td><td>" + c.count +
    "</td><td>" + jin1(c.jin) + "</td><td>" + money(c.amount) + "</td></tr>").join("")
    || '<tr><td colspan="5">本週尚無訂單</td></tr>';

  // 訂單明細
  const statusText = { pending: "待取貨", picked: "已取貨", noshow: "失約", cancelled: "已取消" };
  $("orderTable").innerHTML = orders.map((o) =>
    '<tr><td><a href="tel:' + esc(o.phone) + '">' + esc(o.phone) + "</a>" + (o.name ? "<br>" + esc(o.name) : "") + "</td><td>" +
    esc(o.size) + "・" + esc(o.slaughter === "不代宰" ? "不用處理" : o.slaughter) + "</td><td>" + jin1(o.jin || 0) +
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

// 顧客確認表：同一電話＋同一取貨時間合併成一列，打一次電話確認全部訂單。
function renderConfirmTable() {
  const pending = orders.filter((o) => o.status === "pending" || !o.status);
  const groups = {};
  pending.forEach((o) => {
    const key = (o.phone || "") + "|" + (o.pickup || "");
    groups[key] = groups[key] || {
      phone: o.phone || "", name: "", pickup: o.pickup || "",
      items: [], confirmStatus: o.confirmStatus || ""
    };
    if (o.name) groups[key].name = o.name;
    if (o.confirmStatus) groups[key].confirmStatus = o.confirmStatus;
    groups[key].items.push(o);
  });
  const pickupOrder = (p) => {
    const i = (SETTINGS.pickupOptions || []).indexOf(p);
    return i === -1 ? 99 : i;
  };
  const allRows = Object.values(groups).sort((a, b) =>
    pickupOrder(a.pickup) - pickupOrder(b.pickup) ||
    String(a.pickup).localeCompare(String(b.pickup), "zh-Hant") ||
    String(a.name || a.phone).localeCompare(String(b.name || b.phone), "zh-Hant"));
  // 分時段列出：一次只顯示一個取貨時段，預設第一個（今天）時段
  const slots = [...new Set(allRows.map((r) => r.pickup))];
  if (!slots.includes(selectedConfirmPickup)) selectedConfirmPickup = slots[0] || "";
  const rows = allRows.filter((r) => r.pickup === selectedConfirmPickup);
  $("confirmSlots").innerHTML = slots.map((p) =>
    '<button type="button" data-pickup="' + esc(p) + '"' +
    (p === selectedConfirmPickup ? ' class="on"' : "") + ">" + esc(p) + "（" +
    allRows.filter((r) => r.pickup === p).length + " 位）</button>").join("");
  document.querySelectorAll("#confirmSlots button").forEach((b) => {
    b.addEventListener("click", () => {
      selectedConfirmPickup = b.dataset.pickup;
      renderConfirmTable();
    });
  });
  const count = (v) => rows.filter((r) => (r.confirmStatus || "") === v).length;
  $("confirmSummary").textContent = rows.length
    ? selectedConfirmPickup + " 這個時段共 " + rows.length + " 位顧客：已確認會來 " +
      count("confirmed") + " 位、未確認 " + count("") + " 位、未接通 " +
      count("no_answer") + " 位、不來了 " + count("not_coming") + " 位。"
    : "目前沒有待取貨的顧客。";
  const options = [
    ["", "未確認"], ["confirmed", "已確認會來"],
    ["no_answer", "未接通"], ["not_coming", "不來了"]
  ];
  $("confirmTable").innerHTML = rows.map((r) => {
    const totalJin = r.items.reduce((a, o) => a + (o.jin || 0), 0);
    const totalAmt = r.items.reduce((a, o) => a + (o.amount || 0), 0);
    const specs = r.items.map((o) =>
      '<span class="spec-line">' + esc(o.size) +
      "・約 " + jin1(o.jin || 0) + " 台斤・" + money(o.amount || 0) + "</span>").join("<br>") +
      (r.items.length > 1
        ? "<br><b>合計約 " + jin1(totalJin) + " 台斤・" + money(totalAmt) +
          "（" + r.items.length + " 筆）</b>" : "");
    const slaughterLines = r.items.map((o) =>
      '<span class="spec-line">' +
      (o.slaughter === "不代宰" ? "不用處理" : "<b>要代工處理（" + esc(o.slaughter) + "）</b>") +
      "</span>").join("<br>");
    const cls = r.confirmStatus === "confirmed" ? "confirmed"
      : r.confirmStatus === "not_coming" ? "not-coming"
      : r.confirmStatus === "no_answer" ? "no-answer" : "";
    return '<tr class="' + cls + '"><td>' + esc(r.name || "（未填姓名）") + "</td>" +
      '<td><a class="call-btn" href="tel:' + esc(r.phone) + '">📞 ' + esc(r.phone) + "</a></td>" +
      "<td>" + specs + "</td><td>" + slaughterLines + "</td>" +
      '<td><select class="confirm-select" data-ids="' +
      r.items.map((o) => o.id).join(",") + '">' +
      options.map(([v, label]) =>
        '<option value="' + v + '"' +
        ((r.confirmStatus || "") === v ? " selected" : "") + ">" + label + "</option>").join("") +
      "</select></td></tr>";
  }).join("") || '<tr><td colspan="5">這個時段尚無待取貨訂單</td></tr>';
  document.querySelectorAll("#confirmTable .confirm-select").forEach((sel) => {
    sel.addEventListener("change", () => setConfirmStatus(sel));
  });
}

async function setConfirmStatus(sel) {
  const ids = sel.dataset.ids.split(",").filter(Boolean);
  const value = sel.value;
  sel.disabled = true;
  try {
    await Promise.all(ids.map((id) => updateDoc(doc(db, "orders", id),
      { confirmStatus: value, confirmUpdatedAt: serverTimestamp() })));
    await loadAll();
  } catch (e) {
    sel.disabled = false;
    alert("確認狀態儲存失敗，請檢查網路後再選一次。");
  }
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
  $("setFee2").value = SETTINGS.fee2 ?? SETTINGS.slaughterFeePerJin ?? 10;
  $("setFee3").value = SETTINGS.fee3 ?? 15;
  $("setPickup1").value = (SETTINGS.pickupOptions || [])[0] || "";
  $("setPickup2").value = (SETTINGS.pickupOptions || [])[1] || "";
}

$("saveSettingsBtn").addEventListener("click", async () => {
  SETTINGS = {
    weekId: $("setWeekId").value.trim(),
    deadline: $("setDeadline").value + ":59+08:00",
    pricePerJin: parseInt($("setPrice").value, 10) || 35,
    fee2: parseInt($("setFee2").value, 10) || 10,
    fee3: parseInt($("setFee3").value, 10) || 15,
    slaughterFeePerJin: parseInt($("setFee2").value, 10) || 10,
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
    "代工處理總共約 " + jin1(sum(s2.concat(s3), (o) => o.jin || 0)) + " 台斤" +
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

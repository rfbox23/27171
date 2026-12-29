// 經銷商後台：老闆/員工登入，確認經銷商訂單、編輯本週行程。與零售後台 admin.html 分開。
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const fmtNum = (n) => (Number.isInteger(n) ? String(n) : String(n));
// 訂單項目顯示（新格式 fish/sizeMin/sizeMax，舊格式 spec 相容）
const itemText = (x) => x.fish
  ? `${esc(x.fish)} ${fmtNum(x.sizeMin)}–${fmtNum(x.sizeMax)} ${esc(x.sizeUnit || "斤")}／${x.jin} 斤`
  : `${esc(x.spec || "")} ${x.jin} 斤`;

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);

$("loginBtn").addEventListener("click", async () => {
  $("loginErr").textContent = "";
  try {
    await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value);
  } catch (e) { $("loginErr").textContent = "登入失敗，請檢查 Email 與密碼。"; }
});
$("logoutBtn").addEventListener("click", () => signOut(auth));
$("refreshBtn").addEventListener("click", loadAll);

onAuthStateChanged(auth, async (user) => {
  const isOwner = !!user && (window.OWNER_EMAILS || []).includes(user.email);
  $("loginCard").classList.toggle("hidden", isOwner);
  $("adminArea").classList.toggle("hidden", !isOwner);
  if (user && !isOwner) {
    $("loginErr").textContent = "這個帳號不是老闆帳號，無法看後台。";
    await signOut(auth); return;
  }
  if (isOwner) { $("who").textContent = "已登入：" + user.email; await loadAll(); }
});

async function loadAll() { await Promise.allSettled([loadOrders(), loadSchedule()]); }

const OSTATUS = { pending: ["待確認", "pending"], confirmed: ["已確認", "confirmed"], cancelled: ["已取消", "cancelled"] };
async function loadOrders() {
  const tb = $("orderTable");
  try {
    const snap = await getDocs(collection(db, "dealerOrders"));
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.wantDate || "").localeCompare(b.wantDate || ""));
    const pending = rows.filter((o) => o.status === "pending").length;
    $("orderSummary").textContent = `共 ${rows.length} 筆，待確認 ${pending} 筆。`;
    tb.innerHTML = rows.length ? rows.map((o) => {
      const [label, cls] = OSTATUS[o.status] || OSTATUS.pending;
      const items = (o.items || []).map(itemText).join("、");
      return `<tr><td>${esc(o.wantDate || "")}</td><td><b>${esc(o.dealerName || "")}</b></td>` +
        `<td>${items}</td><td>${o.totalJin || ""}</td><td>${esc(o.note || "")}</td>` +
        `<td><span class="tag ${cls}">${label}</span></td>` +
        `<td><button class="small" data-act="confirm" data-id="${o.id}">確認</button> ` +
        `<button class="small red" data-act="cancel" data-id="${o.id}">取消</button> ` +
        `<button class="small ghost" data-act="delete" data-id="${o.id}">刪除</button></td></tr>`;
    }).join("") : `<tr><td colspan="7">還沒有經銷商訂單。</td></tr>`;
    tb.querySelectorAll("button[data-act]").forEach((b) =>
      b.addEventListener("click", async () => {
        if (b.dataset.act === "delete") {
          // 頁面內兩段式確認（不用 confirm()，雲端瀏覽器會自動取消）
          const cell = b.parentElement;
          cell.innerHTML = `確定刪除？ <button class="small red" data-del-yes>是，刪除</button> ` +
            `<button class="small ghost" data-del-no>取消</button>`;
          cell.querySelector("[data-del-yes]").addEventListener("click", async () => {
            await deleteDoc(doc(db, "dealerOrders", b.dataset.id));
            await loadOrders();
          });
          cell.querySelector("[data-del-no]").addEventListener("click", loadOrders);
          return;
        }
        await updateDoc(doc(db, "dealerOrders", b.dataset.id),
          { status: b.dataset.act === "confirm" ? "confirmed" : "cancelled" });
        await loadOrders();
      }));
  } catch (e) {
    tb.innerHTML = `<tr><td colspan="7">訂單讀取失敗（Firestore 規則可能尚未發布）。</td></tr>`;
  }
}

function schedRow(d = {}) {
  const div = document.createElement("div");
  div.className = "sched-row";
  div.innerHTML =
    `<input type="date" class="date" value="${esc(d.date || "")}">` +
    `<input class="pond" placeholder="池號" value="${esc(d.pond || "")}">` +
    `<select class="status">` +
    `<option value="normal"${d.status === "normal" ? " selected" : ""}>正常</option>` +
    `<option value="less"${d.status === "less" ? " selected" : ""}>減量</option>` +
    `<option value="cancelled"${d.status === "cancelled" ? " selected" : ""}>取消</option></select>` +
    `<input class="note" placeholder="備註" value="${esc(d.note || "")}">` +
    `<button class="small red del">刪</button>`;
  div.querySelector(".del").addEventListener("click", () => div.remove());
  return div;
}

async function loadSchedule() {
  const box = $("schedRows");
  box.innerHTML = "";
  let days = [];
  try {
    const snap = await getDoc(doc(db, "settings", "dealerSchedule"));
    if (snap.exists()) days = snap.data().days || [];
  } catch (e) { /* 讀不到就空白開始 */ }
  if (!days.length) {
    const today = new Date();
    days = Array.from({ length: 7 }, (_, i) => ({
      date: new Date(today.getTime() + i * 864e5).toISOString().slice(0, 10),
      pond: "", status: "normal", note: ""
    }));
  }
  days.sort((a, b) => a.date.localeCompare(b.date)).forEach((d) => box.appendChild(schedRow(d)));
}

$("addDayBtn").addEventListener("click", () => $("schedRows").appendChild(schedRow()));
$("saveSchedBtn").addEventListener("click", async () => {
  const days = [...$("schedRows").querySelectorAll(".sched-row")].map((r) => ({
    date: r.querySelector(".date").value,
    pond: r.querySelector(".pond").value.trim(),
    status: r.querySelector(".status").value,
    note: r.querySelector(".note").value.trim()
  })).filter((d) => d.date);
  try {
    await setDoc(doc(db, "settings", "dealerSchedule"), { days });
    $("schedHint").textContent = "已儲存，經銷商頁即時更新。";
  } catch (e) { $("schedHint").textContent = "儲存失敗，請再試一次。"; }
});

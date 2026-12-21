// ============================================================
// Firebase 設定：請換成你自己的！
// 到 Firebase 主控台 → 專案設定 → 一般 → 您的應用程式（網頁）
// 複製 firebaseConfig 的內容，貼到下面取代 YOUR_xxx。
// 步驟詳見 README.md。
// ============================================================
window.FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// 老闆登入後台用的 Email（要在 Firebase Authentication 建立這個帳號）
// firestore.rules 裡也要改成同一個 Email。
window.OWNER_EMAIL = "YOUR_EMAIL@example.com";

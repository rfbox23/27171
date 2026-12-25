# 台灣鯛預訂網站 27171.tw（愛吃魚吃魚）

客人訂購頁 + 老闆後台，放在 GitHub Pages（免費），訂單存在 Firebase（免費額度），
網域 27171.tw 是你自己的，不綁任何平台。

## 檔案說明

| 檔案 | 用途 |
|---|---|
| `index.html` | 客人訂購頁 |
| `order.js` | 訂購頁邏輯（送單進 Firebase、電話查詢/加購） |
| `admin.html` + `admin.js` | 老闆後台（看本週訂單量、代工處理數量、顧客表、訂單明細） |
| `firebase-config.js` | Firebase 設定，**要換成你自己的** |
| `firestore.rules` | 資料庫安全規則，**要把老闆 Email 換成你的** |
| `CNAME` | GitHub Pages 自訂網域（27171.tw） |

---

## 第一步：註冊 GitHub 並上傳網站

1. 到 https://github.com 按右上角 **Sign up**，用你的 Email 註冊（免費）。
2. 登入後按右上角 **＋ → New repository**。
3. Repository name 填 `27171`，選 **Public**，按 **Create repository**。
4. 在新 repo 頁面按 **uploading an existing file**（或 **Add file → Upload files**）。
5. 把這個資料夾裡的檔案全部拖進去：`index.html`、`order.js`、`admin.html`、`admin.js`、`firebase-config.js`、`firestore.rules`、`CNAME`、`README.md`。
6. 按 **Commit changes** 完成上傳。

## 第二步：開啟 GitHub Pages

1. 在 repo 上方按 **Settings**。
2. 左邊選單按 **Pages**。
3. Source 選 **Deploy from a branch**，Branch 選 **main**、資料夾選 **/(root)**，按 **Save**。
4. 等 1–2 分鐘，頁面上方會出現網址（例如 `https://你的帳號.github.io/27171/`），先用這個網址測試。
5. Custom domain 欄位填 `27171.tw`，按 **Save**（DNS 設定好之後再勾 **Enforce HTTPS**）。

## 第三步：註冊 Firebase 專案

1. 到 https://console.firebase.google.com 用你的 Google 帳號登入。
2. 按 **建立專案**（Create a project），專案名稱填 `27171`，按 **繼續**。
3. Google Analytics 可以關掉，按 **建立專案**，等它完成按 **繼續**。

## 第四步：開啟 Firestore 資料庫

1. 左邊選單 **Build → Firestore Database**，按 **建立資料庫**（Create database）。
2. 位置選 **asia-east1（台灣）** 或 **asia-northeast1（東京）**，按 **下一步**。
3. 選 **以正式版模式啟動**（Start in production mode），按 **建立**。
4. 建好後按上方 **規則**（Rules）分頁，把 `firestore.rules` 的內容全部貼上，
   **先把裡面的 `YOUR_EMAIL@example.com` 改成你的老闆 Email**，按 **發布**（Publish）。

## 第五步：開啟老闆登入（Authentication）

1. 左邊選單 **Build → Authentication**，按 **開始使用**（Get started）。
2. 在 **Sign-in method** 分頁，點 **電子郵件/密碼**（Email/Password），打開開關，按 **儲存**。
3. 切到 **Users** 分頁，按 **新增使用者**（Add user），填老闆 Email 和密碼，按 **新增使用者**。
   這個 Email 要和 `firestore.rules`、`firebase-config.js` 裡寫的一模一樣。

## 第六步：把 Firebase 設定貼進網站

1. Firebase 主控台左上角齒輪 **專案設定**（Project settings）。
2. 在 **您的應用程式** 區塊按 **</>**（網頁）圖示，應用程式暱稱填 `27171`，按 **註冊應用程式**。
3. 畫面會顯示一段 `firebaseConfig`，把裡面的值抄下來。
4. 打開 `firebase-config.js`，把 `YOUR_API_KEY` 等換成抄下來的值，
   `OWNER_EMAIL` 改成你的老闆 Email，存檔後重新上傳到 GitHub（Add file → Upload files 覆蓋）。
5. 等 1 分鐘，用 Pages 網址打開訂購頁試訂一筆，再開 `admin.html` 用老闆帳號登入，
   確認後台看得到訂單筆數、總斤數和代工處理數量。

## 第七步：PChome 買網址 + DNS 指向 GitHub Pages

1. 到 PChome 買網址（myname.pchomebiz.com.tw）註冊 **27171.tw**（一年約 NT$600），用自己的帳號付款。
2. 登入 PChome 買網址 → **網域管理** → 找到 27171.tw → **DNS 設定 / 名稱伺服器設定**，
   選擇使用 PChome 的 DNS 代管，新增以下紀錄：

   | 類型 | 主機名稱 | 值 |
   |---|---|---|
   | A | @（或空白） | 185.199.108.153 |
   | A | @（或空白） | 185.199.109.153 |
   | A | @（或空白） | 185.199.110.153 |
   | A | @（或空白） | 185.199.111.153 |
   | CNAME | www | 你的帳號.github.io |

3. 存檔後等 DNS 生效（幾分鐘到幾小時），打開 https://27171.tw 應該就是訂購頁。
4. 回 GitHub repo **Settings → Pages**，確認 Custom domain 是 `27171.tw`，勾 **Enforce HTTPS**。

## 每週操作

- **換新的一週**：登入 `admin.html` → 本週設定 → 改「本週代號 weekId」（例如改成下週取貨日）、
  結單時間、取貨時間 → 儲存。舊週訂單還在資料庫，不會不見。
- **改取貨時間文字**：後台設定改了之後，也要改 `index.html` 裡取貨選項的文字，兩邊一致客人訂單才對得起來。
- **失約客人**：後台訂單明細按「失約」，會問要不要加入黑名單；加入後該電話不能再預訂，
  後台下方黑名單表可以解除。
- **備貨**：後台最上方就是本週訂單筆數、總斤數、總金額；第二塊是代工處理數量
  （代工處理總斤數、二去/三去各幾斤幾筆、不用處理幾斤），照著準備即可。

## 注意事項

- 客人查詢訂單是用電話號碼查詢，知道電話的人查得到該電話的訂單（姓名、數量、取貨時間）。
  如果以後想更嚴格，可以再加客人簡訊驗證。
- Firebase 免費額度（Spark 方案）每天可讀 5 萬次、寫 2 萬次，這個生意規模用不完。
- 資料在你自己的 Firebase 專案裡，隨時可以到 Firestore 主控台匯出，不綁 Muse 也不綁 GitHub。

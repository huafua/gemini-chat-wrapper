# CLI Web UI Wrapper (終端機網頁版聊天室)

將終端機工具（如 Gemini CLI、Copilot CLI 或 Shell）包裝成現代化網頁版聊天室，支援身份驗證、歷史會話管理與上下文續聊。

---

## ✨ 核心特色

1. **純檔案儲存 (`data/*.json`)**：
   - 無需安裝外部資料庫（MySQL、MongoDB 等）。
   - 內建**寫入佇列 (Write Queue)** 與**原子性寫入 (Atomic Write)** 機制，防止併發操作或斷電導致 JSON 檔案損壞。
2. **身份驗證系統**：
   - 支援帳號註冊與登入。
   - 使用 `bcryptjs` 進行密碼雜湊，搭配 JWT Token 保護 REST API 與 WebSocket 連線。
3. **會話歷史與續聊 (Context Replay)**：
   - 側邊欄歷史紀錄，支援建立新對話與刪除舊對話。
   - 點擊歷史對話時，後端啟動新 CLI 進程並自動回放過去的對話歷史，重構 CLI 的上下文記憶。
4. **ANSI 控制碼清理**：
   - 自動過濾終端機的跳脫序列與顏色控制碼，呈現乾淨的對話氣泡。
5. **高度可配置**：
   - 預設啟動 PowerShell (Windows) 或 Bash (Linux/macOS)。
   - 支援透過環境變數直接鎖定並包裝特定 CLI 工具（如 `gemini`）。

---

## 🚀 快速啟動

### 1. 安裝依賴套件
```bash
npm install
```

### 2. 啟動伺服器
```bash
# 預設啟動 (Windows 預設呼叫 powershell.exe)
npm start

# 開發模式 (檔案變更自動重啟)
npm run dev
```

瀏覽器造訪：`http://127.0.0.1:3000`

---

## ⚙️ 如何包裝特定 CLI 工具 (例如 Gemini CLI)

若您希望網頁聊天室**直接對接某個 AI CLI 工具**（例如直接與 `gemini` 對話，而不是先經過 PowerShell）：

可在啟動前設定環境變數：

### Windows (PowerShell):
```powershell
$env:CLI_COMMAND="gemini"
$env:CLI_ARGS=""
npm start
```

### Linux / macOS (Bash):
```bash
CLI_COMMAND="gemini" npm start
```

---

## 📁 專案結構

```text
├── cli-web-ui-wrapper.md  # 專案架構規劃規格書
├── data/                  # 純檔案資料儲存目錄
│   ├── users.json         # 使用者帳號與雜湊密碼
│   ├── sessions.json      # 會話清單與元數據
│   └── messages.json      # 各會話的對話歷史紀錄
├── public/                # 前端靜態資源 (Vanilla HTML/CSS/JS)
│   ├── index.html         # 登入與聊天室主視窗
│   ├── styles.css         # 暗黑風格樣式
│   └── app.js             # 認證、REST 與 Socket.io 前端邏輯
├── src/
│   ├── middleware/        # 認證中介軟體 (JWT 驗證)
│   ├── routes/            # REST API (auth, sessions)
│   ├── utils/
│   │   ├── db.js          # 安全原子性 JSON 讀寫佇列
│   │   └── cliManager.js  # 虛擬終端機 (node-pty/spawn) 進程管理器
│   └── server.js          # 伺服器入口 (Express + Socket.io)
└── package.json
```

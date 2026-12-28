# 本地 Gemini CLI 網頁聊天室 (Local Gemini Web Chat)

輕量級本地端網頁應用程式，透過 Node.js 原生模組架設後端伺服器，橋接本地已安裝並登入的 **Gemini CLI** 工具。提供現代化美觀的對話介面，支援多輪續聊、歷史對話管理與 Markdown 代碼高亮排版。

---

## ✨ 專案特色
- **零外部依賴 (Zero Dependencies)**：僅使用 Node.js 內建模組（`http`, `fs`, `path`, `child_process`, `crypto`），無需 `npm install` 即可立即執行。
- **Gemini CLI 本地橋接**：直接使用系統環境已登入驗證的 `gemini` 指令，支援自動上下文組裝與非同步串接。
- **多輪對話續聊 (Context Management)**：後端自動維護會話歷史狀態，每次提問自動夾帶最近 10 輪對話上下文，提供流暢的連續問答體驗。
- **本地會話管理 (Persistent Sessions)**：所有對話紀錄持久化儲存於 `./data/sessions.json`，支援新建對話、切換歷史紀錄與刪除對話。
- **精緻現代化介面**：深色科技風格、自製純原生 Markdown 解析器（支援程式碼區塊一鍵複製、標題、表格、列表、引用）、思考中載入動態與響應式側邊欄設計。

---

## 🚀 快速開始

### 1. 先決條件
1. **Node.js**：v18 或更高版本（支援原生 ESM / CommonJS）。
2. **Gemini CLI**：需已安裝且在系統 PATH 中可直接執行 `gemini` 指令，並已完成登入驗證。可在終端機執行確認：
   ```bash
   gemini -p "測試" -o text
   ```

### 2. 啟動伺服器
在專案根目錄下執行：
```bash
node server.js
# 或使用 npm 指令
npm start
```

### 3. 開啟瀏覽器
開啟瀏覽器並前往：
```text
http://localhost:3000
```

---

## 📁 專案架構
```text
gemini-web-chat/
├── server.js            # Node.js HTTP 伺服器、REST API 與 Gemini CLI 橋接核心
├── public/
│   ├── index.html       # 聊天室主頁面
│   ├── style.css        # 現代深色系響應式介面樣式
│   └── app.js           # 前端狀態管理、Markdown 渲染與 API 串接
├── data/
│   └── sessions.json    # 對話歷史紀錄資料庫（啟動時自動建立）
├── package.json         # 專案資訊與啟動腳本
├── SPEC.md              # 規格說明書
└── README.md            # 專案說明文件
```

---

## 🔌 API 規格摘要
- `GET /api/sessions`：取得歷史會話列表 (`id`, `title`, `updatedAt`)
- `GET /api/sessions/:id`：取得單一會話完整訊息紀錄
- `POST /api/sessions`：建立空白新會話
- `DELETE /api/sessions/:id`：刪除指定會話
- `POST /api/chat`：發送提問並取得 Gemini CLI 回應 `{ sessionId, message }` -> `{ sessionId, reply, title }`

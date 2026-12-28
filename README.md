# 本地多代理網頁聊天室 (Local Multi-Agent Web Chat)

輕量級本地端網頁應用程式，透過 Node.js 原生模組架設後端伺服器，並採用**通用 Agent CLI 適配器 (Agent CLI Adapter)** 架構。使用者可在網頁介面中即時切換不同的本機命令列 AI 代理（如 **Gemini CLI**、**GitHub Copilot CLI**、**OpenCode CLI** 等），支援多輪續聊、歷史對話管理與 Markdown 代碼高亮排版。

---

## ✨ 專案特色
- **零外部依賴 (Zero Dependencies)**：僅使用 Node.js 內建模組（`http`, `fs`, `path`, `child_process`, `crypto`），無需 `npm install` 即可立即執行。
- **通用 Agent CLI 適配器架構**：
  - 核心基類 `BaseCliAdapter` 定義標準生命週期（環境探測、上下文組裝、推理執行、輸出清理）。
  - 已內建支援 **Gemini CLI** (`✨`)、**Claude Code** (`🎭`)、**GitHub Copilot CLI** (`🐙`)、**OpenCode CLI** (`💻`)。
  - 自動探測本機 PATH 環境變數，即時顯示各 CLI 之「已就緒」或「未安裝」狀態。
- **網路代理設定 (Proxy Settings)**：
  - 支援配置 HTTP Proxy、HTTPS Proxy 與 NO_PROXY 名單，儲存於 `data/settings.json`。
  - 啟用代理後自動注入 `HTTP_PROXY`、`HTTPS_PROXY`、`ALL_PROXY` 等環境變數至所有 Agent CLI 的執行進程。
  - 提供即時連線測試功能（測試代理伺服器是否暢通）。
- **帳號權限與使用者管理 (RBAC)**：
  - 使用者資料持久化於 `data/users.json`，密碼採用 Node.js 原生安全 `scrypt` 雜湊與隨機 Salt 加鹽加密。
  - 系統初次啟動時自動建立預設管理員（`admin` / `admin123`）。
  - **管理員專屬權限**：可建立新帳號、停用/啟用帳號、重置密碼、刪除帳號（內建自身帳號保護機制）。
  - **一般使用者權限**：一般用戶無法存取管理員控制台與代理設定，可隨時修改自己的密碼。
- **多輪對話續聊 (Context Management)**：後端自動維護會話歷史狀態，每次提問自動夾帶最近 10 輪對話上下文，提供流暢的連續問答體驗。
- **本地會話管理 (Persistent Sessions)**：所有對話紀錄持久化儲存於 `./data/sessions.json`，支援新建對話、切換歷史紀錄與刪除對話。
- **精緻現代化介面**：頂部 CLI 快速切換選單、深色科技風格、自製純原生 Markdown 解析器（支援程式碼區塊一鍵複製、標題、表格、列表、引用）、思考中載入動態與響應式側邊欄設計。

---

## 🚀 快速開始

### 1. 先決條件
1. **Node.js**：v18 或更高版本（支援原生 ESM / CommonJS）。
2. **AI 命令列工具**：
   - **Gemini CLI**：需在系統 PATH 中可執行 `gemini`。
   - **GitHub Copilot CLI**：需在系統 PATH 中可執行 `copilot`。
   - **OpenCode CLI**：需在系統 PATH 中可執行 `opencode`。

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
├── server.js            # Node.js HTTP 伺服器、REST API 與路由核心
├── auth.js              # 帳號認證、密碼加密哈希 (scrypt) 與 RBAC 權限核心
├── settings.js          # 代理伺服器設定管理與環境變數注入
├── adapters/            # 通用 Agent CLI 適配器模組
│   ├── base.js          # 適配器抽象基類 (BaseCliAdapter，注入 Proxy 環境變數)
│   ├── gemini.js        # Gemini CLI 適配器
│   ├── claude.js        # Claude Code 適配器
│   ├── copilot.js       # GitHub Copilot CLI 適配器
│   ├── opencode.js      # OpenCode CLI 適配器
│   └── index.js         # 適配器工廠與註冊中心 (Adapter Registry)
├── public/
│   ├── index.html       # 聊天室主頁面（含頂部 CLI 切換器、登入與管理 Modals）
│   ├── style.css        # 現代深色系響應式介面樣式（含開關、標籤頁與名冊表格）
│   └── app.js           # 前端狀態管理、認證會話、代理設定與使用者維護
├── data/
│   ├── sessions.json    # 對話歷史紀錄資料庫（啟動時自動建立）
│   ├── users.json       # 系統帳號與權限資料庫（自動生成初始管理員 admin/admin123）
│   └── settings.json    # 系統全域設定檔（儲存 Proxy 配置）
├── package.json         # 專案資訊與啟動腳本
├── SPEC.md              # 規格說明書
├── test_e2e.js          # 端到端自動化完整測試腳本 (npm test)
└── README.md            # 專案說明文件
```

---

## 🔌 API 規格摘要

### 認證與密碼管理 (Auth)
- `POST /api/auth/login`：使用者登入 `{ username, password }` -> `{ token, user }`
- `POST /api/auth/logout`：登出當前帳號
- `GET /api/auth/me`：取得當前登入者資訊
- `POST /api/auth/change-password`：使用者修改個人密碼 `{ oldPassword, newPassword }`

### 代理設定 (Proxy Settings - 所有已登入用戶)
- `GET /api/settings/proxy`：讀取目前代理設定
- `POST /api/settings/proxy`：變更代理設定 `{ enabled, httpProxy, httpsProxy, noProxy }`
- `POST /api/settings/proxy/test`：測試代理伺服器連線狀態 `{ proxyUrl }`

### 帳號權限管理 (Admin User Management - 僅管理員)
- `GET /api/admin/users`：取得所有使用者名冊
- `POST /api/admin/users`：建立新帳號 `{ username, password, role }`
- `PUT /api/admin/users/:id/status`：啟用/停用帳號 `{ disabled: boolean }`
- `POST /api/admin/users/:id/reset-password`：重置使用者密碼 `{ newPassword }`
- `DELETE /api/admin/users/:id`：刪除使用者帳號

### 核心會話與對話 (Chat & Sessions)
- `GET /api/clis`：取得所有註冊的 CLI 適配器清單及其本機可用性 (`available: boolean`)
- `GET /api/sessions`：取得歷史會話列表 (`id`, `title`, `cli`, `updatedAt`)
- `GET /api/sessions/:id`：取得單一會話完整訊息紀錄
- `POST /api/sessions`：建立新會話（可指定 `title`, `cli`）
- `PUT /api/sessions/:id/title`：修改指定歷史會話名稱 `{ title }`
- `DELETE /api/sessions/:id`：刪除指定會話
- `POST /api/chat`：發送提問並指定 CLI 執行推理 `{ sessionId, cli, message, title }` -> `{ sessionId, reply, title, cli, cliName, cliIcon }`

# 專案規格書：本地 Gemini CLI 網頁聊天室 (Local Gemini Web Chat)

## 1. 專案概述
本專案旨在建立一個輕量級的本地端網頁應用程式，透過 Node.js 原生 `http` 模組架設後端伺服器，並橋接本地已安裝的 **Gemini CLI** 工具。使用者可透過瀏覽器介面與 Gemini 進行即時對話，並支援多輪連續對話（續聊）與對話歷史紀錄管理。

---

## 2. 技術棧與環境限制 (Tech Stack)
* **執行環境**：Node.js (v18+，支援原生 ESM 或 CommonJS)
* **後端核心**：僅使用 Node.js 內建模組（`http`, `fs`, `path`, `child_process`, `crypto`），**零外部 npm 依賴**，確保極致輕量與易於部署。
* **AI 引擎**：本地環境已安裝並完成登入驗證的 `gemini` CLI 指令（需確保系統 `$PATH` 可直接呼叫）。
* **前端技術**：原生 HTML5 + CSS3 + Vanilla JavaScript（單一頁面應用設計，無需建置工具）。
* **資料儲存**：本地 JSON 檔案儲存（存放於 `./data/sessions.json`）或伺服器記憶體暫存（支援重啟後保留紀錄）。

---

## 3. 系統架構與運作流程

### 3.1 續聊機制設計 (Context / Session Management)
由於 CLI 工具單次執行通常是無狀態的（Stateless），本系統採用**「後端維護對話歷史 + 狀態注入」**的方式實現續聊：
1. 前端每次發送訊息時，夾帶 `sessionId` 與當前輸入的 `message`。
2. 後端根據 `sessionId` 從儲存層讀取該會話的歷史對話陣列（`history`）。
3. 後端將「歷史對話紀錄」與「最新問題」組裝成完整的 Prompt 上下文，透過 `child_process.spawn` 傳遞給本地 `gemini` CLI（建議透過 `stdin` 標準輸入寫入 Prompt，避免命令列參數過長或特殊字元跳脫問題）。
4. 取得 CLI 回應後，將本輪的 User 訊息與 Assistant 回應寫回該 `sessionId` 的歷史紀錄中，並回傳給前端。

### 3.2 專案目錄結構
```text
gemini-web-chat/
├── server.js            # Node.js HTTP 伺服器與 Gemini CLI 橋接核心
├── public/
│   ├── index.html       # 聊天介面主頁面
│   ├── style.css        # 介面樣式（支援響應式與 Markdown 排版）
│   └── app.js           # 前端互動、API 請求與對話狀態管理
├── data/
│   └── sessions.json    # 對話歷史紀錄儲存檔（程式啟動時自動建立）
└── SPEC.md              # 本專案規格書
```

---

## 4. 功能規格 (Functional Specifications)

### 4.1 後端功能 (`server.js`)
1. **靜態檔案服務**：監聽 `http://localhost:3000`，正確回傳 `public/` 目錄下的 HTML、CSS、JS 檔案與對應的 `Content-Type`。
2. **會話管理 API**：
   * `GET /api/sessions`：取得所有對話列表（僅回傳 `id`, `title`, `updatedAt`）。
   * `GET /api/sessions/:id`：取得特定對話的完整歷史訊息陣列。
   * `POST /api/sessions`：建立一個新的空白對話並回傳新生成的 `sessionId`。
   * `DELETE /api/sessions/:id`：刪除指定對話紀錄。
3. **核心聊天 API (`POST /api/chat`)**：
   * 接收 `{ sessionId, message }`。
   * 組合最近 N 輪（例如最近 10 輪，避免超出上下文長度）的歷史訊息與新訊息。
   * 呼叫本地 `gemini` CLI 執行推理，並設定超時機制（例如 60 秒）與錯誤捕捉（如 CLI 未安裝或執行失敗）。
   * 將結果存入 `sessions.json` 並回傳 `{ reply, sessionId }`。

### 4.2 前端功能 (`public/`)
1. **左側邊欄（會話管理）**：
   * 「+ 新對話」按鈕：點擊後清空當前畫面並建立新會話。
   * 歷史會話列表：顯示過往對話標題（預設取第一句提問的前 15 個字），點擊可切換並載入歷史訊息，提供刪除按鈕。
2. **右側主視窗（聊天區）**：
   * 訊息氣泡區：區分「使用者」與「Gemini」的訊息樣式，支援基本的程式碼區塊（Code Block）與換行顯示，新訊息出現時自動捲動至底部。
   * 輸入區：支援多行文字輸入（`Enter` 發送，`Shift + Enter` 換行），發送期間顯示「Gemini 思考中...」狀態並鎖定重複送出。

---

## 5. API 資料格式定義 (Data Schema)

### 5.1 儲存結構 (`data/sessions.json`)
```json
{
  "uuid-1234-5678": {
    "id": "uuid-1234-5678",
    "title": "幫我寫一個 Node.js 爬蟲",
    "updatedAt": 1735349400000,
    "messages": [
      { "role": "user", "content": "幫我寫一個 Node.js 爬蟲", "timestamp": 1735349390000 },
      { "role": "model", "content": "好的，以下是一個使用原生模組的範例...", "timestamp": 1735349400000 }
    ]
  }
}
```

### 5.2 聊天請求與回應 (`POST /api/chat`)
* **Request Body**:
  ```json
  {
    "sessionId": "uuid-1234-5678",
    "message": "可以改成非同步寫法嗎？"
  }
  ```
* **Response Body (200 OK)**:
  ```json
  {
    "sessionId": "uuid-1234-5678",
    "reply": "當然，這裡是改用 async/await 的版本..."
  }
  ```

---

## 6. 給 AI 開發者的實作注意事項 (Edge Cases)
1. **CLI 呼叫參數與編碼**：請確認本地 `gemini` CLI 接受標準輸入（`stdin`）或特定 flag（如 `gemini -p "..."`）。使用 `spawn` 時需確保 UTF-8 編碼處理正確，避免中文亂碼。
2. **併發與檔案寫入安全**：寫入 `sessions.json` 時請使用同步寫入或簡單的佇列機制，避免連續快速發送時造成 JSON 檔案損毀。
3. **Prompt 組裝格式範例**：
   ```text
   以下是我們先前的對話紀錄，請根據上下文繼續回答最後一個問題：

   User: [歷史訊息 1]
   Assistant: [歷史回應 1]
   User: [最新問題]
   Assistant:
   ```

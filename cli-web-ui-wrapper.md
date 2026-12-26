# Web UI Wrapper for CLI Tools

## Objective
Build a lightweight, web-based chatroom interface for interactive CLI tools (like Gemini CLI). The system will support user authentication, persistent chat history, and the ability to resume past conversations, using strictly file-based JSON storage (`data/*.json`) to avoid external database dependencies.

The initial implementation is intended for local or low-concurrency use only. It must not be treated as a multi-user or production-ready architecture without replacing the JSON storage and process-management components described below.

## Architecture

### Frontend (Vanilla JS / HTML / CSS)
*   **Tech Stack:** Plain HTML, CSS, and JavaScript. No build tools (Webpack/Vite) required.
*   **UI Layout:**
    *   **Login/Register View:** Basic forms for authentication.
    *   **Main Chat View:**
        *   **Sidebar:** Lists historical chat sessions with a "New Chat" button.
        *   **Chat Area:** Displays message bubbles (User vs. CLI).
        *   **Input Area:** Text input for sending commands/messages.
*   **Communication:**
    *   `fetch` API for REST endpoints (Auth, fetching history).
    *   `Socket.io-client` for real-time bidirectional communication with the CLI process.

### Backend (Node.js)
*   **Tech Stack:** Node.js, Express.js (REST API), Socket.io (WebSocket), `node-pty` (or `child_process.spawn`) for CLI execution.
*   **Data Storage (JSON Files in `data/`):**
    *   `data/users.json`: Stores `[{ id, username, passwordHash, createdAt }]`.
    *   `data/sessions.json`: Stores `[{ id, userId, title, cliSessionId, status, createdAt, updatedAt }]`.
    *   `data/messages.json`: Stores `{ "sessionId": [ { id, requestId, sequence, role, content, status, timestamp } ] }`.
*   **Authentication:** Prefer an HttpOnly, Secure session cookie with JWT or server-side random token content. If JWT is stored in `localStorage`, document that this is a local-use-only compromise and mitigate XSS with strict CSP and frontend escaping. Do not store plaintext passwords.
*   **CLI Process Management:**
    *   Spawns the target CLI tool when a chat session becomes active.
    *   Pipes `stdin`/`stdout` between the CLI process and the WebSocket connection.
    *   Uses `strip-ansi` to clean terminal control characters from the CLI output before sending to the frontend.
    *   Tracks process state and lifetime per session.

## Implementation Steps

### Phase 1: Foundation & Auth
1.  **Project Setup:** Initialize `package.json`, install dependencies (`express`, `socket.io`, `bcryptjs`, `jsonwebtoken`, `node-pty`, `strip-ansi`).
2.  **Data Layer:** Create centralized, serialized read/write helpers for `data/users.json`, `data/sessions.json`, and `data/messages.json`.
    *   Serialize writes through a per-file or global write queue.
    *   Write to a temporary file, flush it, and atomically replace the destination.
    *   Validate JSON structure and required fields after startup and before writes.
    *   Back up malformed files or expose a clear startup error instead of overwriting them.
    *   Treat JSON files as insufficient for multi-process or high-concurrency access.
3.  **Authentication API:** Implement `/api/register` and `/api/login` endpoints using Express.
    *   Hash passwords with `bcryptjs` and enforce username/password validation.
    *   Issue short-lived credentials and implement logout or token invalidation where applicable.
    *   Apply login throttling and generic login-error responses.
4.  **Frontend Auth:** Build the `index.html` login view and handle form submissions.
    *   Prefer HttpOnly cookies set by the backend.
    *   If localStorage is used for a JWT-only implementation, keep the token separate from chat data and document the XSS risk.

### Phase 2: Chat UI & History
1.  **Layout:** Build the sidebar and main chat area layout in `index.html` and `styles.css`.
2.  **Session Management API:** Implement endpoints to fetch a user's session list (`/api/sessions`) and fetch messages for a specific session (`/api/messages/:sessionId`).
    *   Every endpoint must verify that the authenticated user owns the target session.
    *   Add input validation for session IDs and pagination parameters.
    *   Return `403` for authenticated cross-user access attempts and avoid exposing session existence to unauthenticated callers.
3.  **Frontend Integration:** Fetch and render the sidebar list. Handle clicking a session to fetch and render historical message bubbles.
    *   Escape all rendered CLI/user content.
    *   Use message IDs and sequence values for stable ordering and de-duplication.
    *   Render separate states for `streaming`, `completed`, and `failed`.

### Phase 3: Real-time CLI Integration & Resumption
1.  **WebSocket Setup:** Configure Socket.io on the backend, requiring JWT authentication for connection.
    *   Verify session ownership before allowing a client to join or emit events for a session.
    *   Assign a socket to at most one authorized session room per active session unless the use case explicitly requires multiple authorized devices.
    *   Use per-session request IDs and reject duplicate, empty, or excessively large messages.
2.  **Process Manager:** Implement the logic to spawn `node-pty` instances.
    *   Track `starting`, `ready`, `busy`, `restarting`, and `exited` states.
    *   Allow only one active CLI process per session by default.
    *   Define idle timeout, maximum lifetime, restart policy, and cleanup behavior for disconnected sockets.
    *   Forward process exit, crash, timeout, and restart failures to the frontend.
    *   Handle stdin backpressure and set maximum input/output buffer limits.
3.  **Resumption Logic (Context Replay):**
    *   When an existing `sessionId` is activated, prefer the target CLI's native resume mechanism using the stored `cliSessionId`.
    *   If native resume is unavailable, replay only the information that the CLI can safely reconstruct. Do not replay tool calls or assume that replaying prior `stdin` text is semantically safe.
    *   Persist the CLI-native session ID after successful creation/resumption.
    *   Add a `rebuilding_context` phase, and do not accept new user input until the process is ready.
    *   Report replay/resume failure instead of silently presenting a fresh, unrelated session as restored context.
4.  **Real-time IO:**
    *   Listen for `chat_message` events from the frontend WebSocket, write them to the CLI's `stdin`, and save the input message after assigning stable IDs and sequence values.
    *   Listen to CLI `stdout`, clean ANSI codes, split or buffer the stream safely for UTF-8 boundaries, emit `cli_output` events to the frontend, and save completed output blocks.
    *   Preserve an ordering sequence across streaming chunks and replace or complete buffered blocks rather than duplicating them on reconnect.

### Phase 4: Polish & Refinement
1.  **Output Buffering:** Implement a debounce/buffer mechanism on the backend so streaming CLI output is grouped into coherent message blocks before saving to JSON and rendering.
    *   Flush the buffer on a quiet-period timeout, process exit, or explicit completion signal.
    *   Use the same message ID throughout a streaming block so frontend updates remain stable.
2.  **UI Feedback:** Add loading states (e.g., "Rebuilding context..." during resumption) and auto-scrolling to the bottom of the chat.
    *   Show process lifecycle, disconnection/reconnection, timeout, and retry states.
    *   Disable sending until the active process is ready.
    *   Prevent duplicate submissions by using request IDs.

## Verification & Testing
*   **Auth:** Verify users can register, login, and access the chat interface. Invalid logins should be rejected.
*   **Storage:** Verify that `data/*.json` files are created and updated correctly without data corruption.
*   **Real-time:** Verify that commands sent from the UI are executed by the CLI, and responses are streamed back accurately without raw ANSI codes.
*   **Resumption:** Verify that reloading the page or switching sessions correctly spawns a new CLI process and restores context.
*   **Authorization:** Test cross-user session/message access through REST and Socket.io; unauthorized access must fail.
*   **Process Lifecycle:** Test process crash, hang, timeout, repeated reconnect, disconnect cleanup, and restart behavior.
*   **Concurrency:** Test two tabs, duplicate submissions, concurrent writes, and rapid session switching.
*   **Recovery:** Test interrupted writes, malformed JSON files, UTF-8 split across chunks, long lines, and large output buffers.
*   **CLI Integration:** Test native CLI resume with real Gemini CLI sessions, not merely synthetic stdin replay.
*   **Web Security:** Test CORS, cookie/token handling, HTML escaping, request limits, login throttling, and unauthenticated Socket.io access.

## Security Considerations
*   **Local Use Only:** This architecture uses basic `fs` file operations and process instances that are not suitable for multi-user or high-traffic production environments. Default the HTTP server to `127.0.0.1`, and do not expose it publicly without a replacement storage/concurrency design.
*   **Command Injection:** Spawn the CLI executable directly instead of evaluating a shell command constructed from frontend input. Restrict allowed executables and working directories, and never concatenate user input into shell syntax.
*   **CLI Risk:** The CLI may read or modify files and invoke tools. Run it with least-privilege access, a scoped working directory, command timeouts, resource limits, and a documented policy for approving sensitive operations.
*   **Transport and Headers:** Enable a strict Content Security Policy, CORS allowlisting, rate limits, request size limits, and standard security headers.
*   **Authentication:** Add credential validation, password hashing, short-lived credentials, logout/revoke behavior, and login throttling. Prevent privilege checks from relying only on frontend state.
*   **Data Integrity:** Use atomic writes and serialized write queues. JSON files must not be edited directly by multiple application processes.
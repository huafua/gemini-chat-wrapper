const { spawn } = require('child_process');
const { getProxyEnv } = require('../settings');

// Strip ANSI escape codes
function stripAnsi(str) {
  return str.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '');
}

// Helper to kill process tree cleanly on Windows/Linux
function killProcess(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { shell: false });
    } catch (_) {
      child.kill('SIGTERM');
    }
  } else {
    child.kill('SIGTERM');
  }
}

class BaseCliAdapter {
  /**
   * @param {string} id - Unique identifier (e.g. 'gemini', 'copilot')
   * @param {string} name - Display name (e.g. 'Gemini CLI')
   * @param {string} command - Binary name in PATH (e.g. 'gemini', 'copilot')
   * @param {string} icon - Emoji or symbol icon
   * @param {string} description - Brief description
   */
  constructor(id, name, command, icon = '🤖', description = '') {
    this.id = id;
    this.name = name;
    this.command = command;
    this.icon = icon;
    this.description = description;
  }

  /**
   * Check if this CLI is installed and accessible in the system PATH
   * @returns {Promise<boolean>}
   */
  checkAvailable() {
    return new Promise((resolve) => {
      const isWin = process.platform === 'win32';
      const checkCmd = isWin ? 'where.exe' : 'which';
      const child = spawn(checkCmd, [this.command], { shell: false });

      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
    });
  }

  /**
   * Build conversation history prompt
   * @param {Array<{role: string, content: string}>} historyMessages
   * @param {string} currentMessage
   * @param {number} maxRounds
   * @returns {string}
   */
  buildPrompt(historyMessages = [], currentMessage, maxRounds = 10) {
    const recent = historyMessages.slice(-maxRounds * 2);
    if (recent.length === 0) {
      return currentMessage;
    }

    let prompt = '以下是我們先前的對話紀錄，請根據上下文繼續回答最後一個問題：\n\n';
    for (const msg of recent) {
      const roleLabel = msg.role === 'user' ? 'User' : 'Assistant';
      prompt += `${roleLabel}: ${msg.content}\n\n`;
    }
    prompt += `User: ${currentMessage}\n\nAssistant:\n`;
    return prompt;
  }

  /**
   * Return spawn command, arguments, and whether to feed prompt via stdin
   * @param {string} promptText
   * @returns {{ cmd: string, args: string[], inputViaStdin: boolean }}
   */
  getSpawnConfig(promptText) {
    throw new Error('Subclasses must implement getSpawnConfig()');
  }

  /**
   * Clean output string
   * @param {string} stdout
   * @param {string} stderr
   * @returns {string}
   */
  cleanOutput(stdout, stderr) {
    return stripAnsi(stdout).trim();
  }

  /**
   * Execute inference against the CLI
   * @param {string} promptText
   * @param {number} timeoutMs
   * @param {{ userId?: string }} options
   * @returns {Promise<string>}
   */
  execute(promptText, timeoutMs = 90000, options = {}) {
    return new Promise((resolve, reject) => {
      const config = this.getSpawnConfig(promptText);
      let stdoutData = '';
      let stderrData = '';
      let timedOut = false;

      const proxyEnv = getProxyEnv(options.userId || 'default');
      const child = spawn(config.cmd, config.args, {
        env: {
          ...process.env,
          ...proxyEnv,
          PYTHONIOENCODING: 'utf-8',
          LANG: 'C.UTF-8'
        }
      });

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');

      child.stdout.on('data', (chunk) => {
        stdoutData += chunk;
      });

      child.stderr.on('data', (chunk) => {
        stderrData += chunk;
      });

      const timer = setTimeout(() => {
        timedOut = true;
        killProcess(child);
        reject(new Error(`${this.name} 執行逾時（超過 ${Math.round(timeoutMs / 1000)} 秒）`));
      }, timeoutMs);

      let isAborted = false;
      if (options.signal) {
        if (options.signal.aborted) {
          isAborted = true;
          clearTimeout(timer);
          killProcess(child);
          return reject(new Error('用戶已停止思考'));
        }
        options.signal.addEventListener('abort', () => {
          isAborted = true;
          clearTimeout(timer);
          killProcess(child);
          reject(new Error('用戶已停止思考'));
        });
      }

      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`無法啟動 ${this.name} (${this.command}): ${err.message}`));
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (timedOut || isAborted) return;

        const cleanStdout = this.cleanOutput(stdoutData, stderrData);
        const cleanStderr = stripAnsi(stderrData).trim();

        if (code !== 0 && !cleanStdout) {
          return reject(new Error(cleanStderr || `${this.name} 異常退出 (代碼 ${code})`));
        }

        resolve(cleanStdout || `(${this.name} 沒有回傳任何文字)`);
      });

      // Provide input via stdin if configured
      if (config.inputViaStdin) {
        try {
          child.stdin.write(promptText, 'utf8');
          child.stdin.end();
        } catch (writeErr) {
          clearTimeout(timer);
          reject(new Error(`寫入 ${this.name} 輸入流失敗: ${writeErr.message}`));
        }
      } else {
        try {
          child.stdin.end();
        } catch (_) {}
      }
    });
  }
}

module.exports = {
  BaseCliAdapter,
  stripAnsi
};

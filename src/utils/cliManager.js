import { spawn } from 'child_process';
import os from 'os';
import stripAnsi from 'strip-ansi';

/**
 * 執行 Gemini CLI 對話 (串流輸出並支援會話延續)
 * @param {string} cliSessionId Gemini 專屬會話 UUID
 * @param {string} prompt 使用者輸入的提問
 * @param {boolean} isResume 是否為接續已存在的會話
 * @param {object} callbacks
 * @param {Function} callbacks.onData 串流輸出片段回呼
 * @param {Function} callbacks.onDone 執行完畢回呼
 * @param {Function} callbacks.onError 發生錯誤回呼
 */
export function runGeminiPrompt(cliSessionId, prompt, isResume, { model, onData, onDone, onError }) {
  const isWindows = os.platform() === 'win32';
  
  // 若為續聊使用 --resume，否則使用 --session-id 建立新會話
  const geminiArgs = isResume
    ? ['--resume', cliSessionId]
    : ['--session-id', cliSessionId];

  // 若使用者指定了大模型 (且不為 auto)，附加 -m 參數
  if (model && model !== 'auto') {
    geminiArgs.push('-m', model);
  }

  geminiArgs.push('-p', prompt);

  const cmd = isWindows ? (process.env.ComSpec || 'cmd.exe') : 'gemini';
  const cmdArgs = isWindows ? ['/c', 'gemini', ...geminiArgs] : geminiArgs;

  console.log(`[CLI Manager] 啟動 Gemini CLI (model: ${model || 'auto'}, isResume: ${isResume}): ${cmd} ${cmdArgs.join(' ')}`);

  const proc = spawn(cmd, cmdArgs, {
    cwd: process.cwd(),
    env: process.env
  });

  let fullOutput = '';
  let errorOutput = '';

  proc.stdout.on('data', (data) => {
    const text = stripAnsi(data.toString('utf8'));
    fullOutput += text;
    if (onData && text) {
      onData(text);
    }
  });

  proc.stderr.on('data', (data) => {
    const text = data.toString('utf8');
    // 過濾非致命性的工具警告日誌
    if (!text.includes('Ripgrep is not available') && !text.includes('True color')) {
      errorOutput += text;
    }
  });

  proc.on('close', (code) => {
    if (code === 0 || fullOutput.trim().length > 0) {
      onDone?.(fullOutput.trim());
    } else {
      console.error(`[CLI Manager] Gemini CLI 退出異常 (code ${code}):`, errorOutput);
      onError?.(new Error(errorOutput.trim() || `Gemini CLI 異常退出 (code: ${code})`));
    }
  });

  proc.on('error', (err) => {
    console.error('[CLI Manager] 進程啟動錯誤:', err);
    onError?.(err);
  });

  return proc;
}

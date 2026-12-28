const { BaseCliAdapter } = require('./base');

class GeminiAdapter extends BaseCliAdapter {
  constructor() {
    super(
      'gemini',
      'Gemini CLI',
      'gemini',
      '✨',
      'Google Gemini 官方命令列介面，支援長上下文與多輪對話'
    );
  }

  getSpawnConfig(promptText) {
    const isWin = process.platform === 'win32';
    const cmd = isWin ? 'cmd.exe' : 'gemini';
    const args = isWin
      ? ['/c', 'gemini', '-p', '請閱讀以下對話上下文並接續回答使用者的最新提問：', '-o', 'text']
      : ['-p', '請閱讀以下對話上下文並接續回答使用者的最新提問：', '-o', 'text'];

    return {
      cmd,
      args,
      inputViaStdin: true
    };
  }

  cleanOutput(stdout, stderr) {
    let text = super.cleanOutput(stdout, stderr);
    // Remove warning prefixes if any
    text = text.replace(/^Warning:[^\n]*\n/gm, '').trim();
    return text;
  }
}

module.exports = { GeminiAdapter };

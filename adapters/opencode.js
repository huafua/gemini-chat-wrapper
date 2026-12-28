const { BaseCliAdapter } = require('./base');

class OpenCodeAdapter extends BaseCliAdapter {
  constructor() {
    super(
      'opencode',
      'OpenCode CLI',
      'opencode',
      '💻',
      '開源代碼解釋器與代理命令列工具，支援多語言程式碼執行與分析'
    );
  }

  getSpawnConfig(promptText) {
    const isWin = process.platform === 'win32';
    const cmd = isWin ? 'cmd.exe' : 'opencode';
    const args = isWin
      ? ['/c', 'opencode', '-p', promptText]
      : ['-p', promptText];

    return {
      cmd,
      args,
      inputViaStdin: false
    };
  }

  cleanOutput(stdout, stderr) {
    return super.cleanOutput(stdout, stderr);
  }
}

module.exports = { OpenCodeAdapter };

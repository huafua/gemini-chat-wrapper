const { BaseCliAdapter } = require('./base');

class CopilotAdapter extends BaseCliAdapter {
  constructor() {
    super(
      'copilot',
      'GitHub Copilot CLI',
      'copilot',
      '🐙',
      'GitHub 官方 Copilot 命令列介面，整合代碼生成與智慧推理'
    );
  }

  getSpawnConfig(promptText) {
    const isWin = process.platform === 'win32';
    const cmd = isWin ? 'cmd.exe' : 'copilot';
    // -p for prompt, -s for silent mode (output only agent response), --no-color to avoid ansi
    const args = isWin
      ? ['/c', 'copilot', '-p', promptText, '-s', '--no-color']
      : ['-p', promptText, '-s', '--no-color'];

    return {
      cmd,
      args,
      inputViaStdin: false
    };
  }

  cleanOutput(stdout, stderr) {
    let text = super.cleanOutput(stdout, stderr);
    return text;
  }
}

module.exports = { CopilotAdapter };

const { BaseCliAdapter } = require('./base');

class ClaudeAdapter extends BaseCliAdapter {
  constructor() {
    super(
      'claude',
      'Claude Code',
      'claude',
      '🎭',
      'Anthropic 官方 Claude Code 命令列工具，專精於代碼理解、架構設計與智慧推理'
    );
  }

  getSpawnConfig(promptText) {
    const isWin = process.platform === 'win32';
    const cmd = isWin ? 'cmd.exe' : 'claude';
    // Use -p - with stdin to safely transmit multiline prompts without CLI argument escaping issues
    const args = isWin
      ? ['/c', 'claude', '-p', '-']
      : ['-p', '-'];

    return {
      cmd,
      args,
      inputViaStdin: true
    };
  }

  cleanOutput(stdout, stderr) {
    let text = super.cleanOutput(stdout, stderr);
    // Strip any debug/sdk prefix lines if present
    text = text.replace(/^\[claude-code:[^\]]+\][^\n]*\n?/gm, '').trim();
    return text;
  }
}

module.exports = { ClaudeAdapter };

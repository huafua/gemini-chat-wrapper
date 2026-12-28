const { GeminiAdapter } = require('./gemini');
const { CopilotAdapter } = require('./copilot');
const { OpenCodeAdapter } = require('./opencode');
const { ClaudeAdapter } = require('./claude');

const adapters = {
  gemini: new GeminiAdapter(),
  claude: new ClaudeAdapter(),
  copilot: new CopilotAdapter(),
  opencode: new OpenCodeAdapter()
};

/**
 * Get adapter by ID (falls back to 'gemini')
 * @param {string} id
 * @returns {import('./base').BaseCliAdapter}
 */
function getAdapter(id = 'gemini') {
  return adapters[id] || adapters.gemini;
}

/**
 * List all registered adapters with real-time availability status
 * @returns {Promise<Array<{ id: string, name: string, command: string, icon: string, description: string, available: boolean }>>}
 */
async function listAdapters() {
  const entries = Object.values(adapters);
  const results = await Promise.all(
    entries.map(async (adapter) => {
      const isAvail = await adapter.checkAvailable();
      return {
        id: adapter.id,
        name: adapter.name,
        command: adapter.command,
        icon: adapter.icon,
        description: adapter.description,
        available: isAvail
      };
    })
  );
  return results;
}

module.exports = {
  adapters,
  getAdapter,
  listAdapters
};

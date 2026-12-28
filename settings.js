const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const DATA_DIR = path.join(__dirname, 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

const DEFAULT_USER_SETTINGS = {
  theme: 'dark', // 'dark' | 'light'
  proxy: {
    enabled: false,
    httpProxy: '',
    httpsProxy: '',
    noProxy: 'localhost,127.0.0.1'
  }
};

const DEFAULT_ROOT_DATA = {
  users: {}
};

let isWriting = false;
const writeQueue = [];

function loadSettingsData() {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      return JSON.parse(JSON.stringify(DEFAULT_ROOT_DATA));
    }
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      users: parsed.users || {},
      proxy: parsed.proxy || undefined
    };
  } catch (err) {
    console.error('[Settings] Error reading settings.json:', err.message);
    return JSON.parse(JSON.stringify(DEFAULT_ROOT_DATA));
  }
}

function saveSettingsData(data) {
  return new Promise((resolve, reject) => {
    writeQueue.push({ data, resolve, reject });
    processWriteQueue();
  });
}

function processWriteQueue() {
  if (isWriting || writeQueue.length === 0) return;
  isWriting = true;
  const { data, resolve, reject } = writeQueue.shift();
  const tmpFile = `${SETTINGS_FILE}.tmp.${Date.now()}`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, SETTINGS_FILE);
    resolve();
  } catch (err) {
    if (fs.existsSync(tmpFile)) {
      try { fs.unlinkSync(tmpFile); } catch (_) {}
    }
    reject(err);
  } finally {
    isWriting = false;
    if (writeQueue.length > 0) {
      setImmediate(processWriteQueue);
    }
  }
}

async function initSettings() {
  if (!fs.existsSync(SETTINGS_FILE)) {
    await saveSettingsData(DEFAULT_ROOT_DATA);
  }
}

/**
 * Get user-level settings (isolated per user)
 */
function getUserSettings(userId = 'default') {
  const data = loadSettingsData();
  const userConf = (data.users && data.users[userId]) || {};
  return {
    theme: userConf.theme === 'light' ? 'light' : 'dark',
    proxy: {
      ...DEFAULT_USER_SETTINGS.proxy,
      ...(userConf.proxy || data.proxy || {})
    }
  };
}

/**
 * Save user theme ('dark' | 'light')
 */
async function saveUserTheme(userId = 'default', theme = 'dark') {
  const cleanTheme = theme === 'light' ? 'light' : 'dark';
  const data = loadSettingsData();
  if (!data.users) data.users = {};
  if (!data.users[userId]) {
    data.users[userId] = JSON.parse(JSON.stringify(DEFAULT_USER_SETTINGS));
  }
  data.users[userId].theme = cleanTheme;
  await saveSettingsData(data);
  return cleanTheme;
}

/**
 * Save user-specific proxy settings
 */
async function saveUserProxy(userId = 'default', proxyConfig = {}) {
  const data = loadSettingsData();
  if (!data.users) data.users = {};
  if (!data.users[userId]) {
    data.users[userId] = JSON.parse(JSON.stringify(DEFAULT_USER_SETTINGS));
  }

  data.users[userId].proxy = {
    enabled: Boolean(proxyConfig.enabled),
    httpProxy: typeof proxyConfig.httpProxy === 'string' ? proxyConfig.httpProxy.trim() : '',
    httpsProxy: typeof proxyConfig.httpsProxy === 'string' ? proxyConfig.httpsProxy.trim() : '',
    noProxy: typeof proxyConfig.noProxy === 'string' ? proxyConfig.noProxy.trim() : 'localhost,127.0.0.1'
  };

  await saveSettingsData(data);
  return data.users[userId].proxy;
}

/**
 * Returns environment variables to inject into spawned CLI agents for a specific user
 */
function getProxyEnv(userId = 'default') {
  const userSettings = getUserSettings(userId);
  const proxy = userSettings.proxy;
  if (!proxy || !proxy.enabled) {
    return {};
  }

  const httpUrl = proxy.httpProxy;
  const httpsUrl = proxy.httpsProxy || proxy.httpProxy;
  const noProxy = proxy.noProxy || 'localhost,127.0.0.1';

  const env = {};
  if (httpUrl) {
    env['HTTP_PROXY'] = httpUrl;
    env['http_proxy'] = httpUrl;
  }
  if (httpsUrl) {
    env['HTTPS_PROXY'] = httpsUrl;
    env['https_proxy'] = httpsUrl;
    env['ALL_PROXY'] = httpsUrl;
    env['all_proxy'] = httpsUrl;
  }
  if (noProxy) {
    env['NO_PROXY'] = noProxy;
    env['no_proxy'] = noProxy;
  }

  return env;
}

/**
 * Test if a proxy URL is reachable
 */
function testProxyConnection(proxyUrl) {
  return new Promise((resolve, reject) => {
    if (!proxyUrl || typeof proxyUrl !== 'string') {
      return reject(new Error('請提供欲測試的代理伺服器網址 (例如 http://127.0.0.1:7890)'));
    }

    let urlObj;
    try {
      urlObj = new URL(proxyUrl);
    } catch (_) {
      return reject(new Error('代理伺服器網址格式無效，請包含通訊協定 (例如 http:// 或 https://)'));
    }

    const isHttps = urlObj.protocol === 'https:';
    const client = isHttps ? https : http;
    const port = urlObj.port || (isHttps ? 443 : 80);

    const req = client.request({
      hostname: urlObj.hostname,
      port: port,
      method: 'GET',
      path: '/',
      timeout: 5000,
      headers: { 'User-Agent': 'LocalWebChat-ProxyTester/1.0' }
    }, (res) => {
      resolve({
        success: true,
        statusCode: res.statusCode,
        message: `代理伺服器已回應 (HTTP ${res.statusCode})`
      });
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`連線代理伺服器 ${urlObj.hostname}:${port} 逾時 (超過 5 秒)`));
    });

    req.on('error', (err) => {
      reject(new Error(`無法連接代理伺服器: ${err.message}`));
    });

    req.end();
  });
}

module.exports = {
  initSettings,
  getUserSettings,
  saveUserTheme,
  saveUserProxy,
  getProxyEnv,
  testProxyConnection
};

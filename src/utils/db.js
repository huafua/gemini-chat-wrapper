import fs from 'fs/promises';
import path from 'path';

// 全域寫入列隊 (Write Queue)，確保同一個檔案不會發生併發寫入衝突
const writeQueues = new Map();

/**
 * 安全讀取 JSON 檔案
 * @param {string} filePath 檔案路徑
 * @param {any} defaultValue 若檔案不存在時的預設值
 * @returns {Promise<any>}
 */
export async function readJson(filePath, defaultValue = []) {
  try {
    const data = await fs.readFile(filePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return defaultValue;
    }
    console.error(`[DB] Error reading ${filePath}:`, error);
    throw error;
  }
}

/**
 * 安全寫入 JSON 檔案 (Atomic Write + Queue)
 * 先寫入 .tmp 暫存檔案，再原子性覆蓋目標檔案，防止斷電或進程崩潰造成資料損毀
 * @param {string} filePath 檔案路徑
 * @param {any} data 要寫入的資料
 * @returns {Promise<void>}
 */
export function writeJson(filePath, data) {
  if (!writeQueues.has(filePath)) {
    writeQueues.set(filePath, Promise.resolve());
  }

  const queue = writeQueues.get(filePath);

  const next = queue.then(async () => {
    const tempPath = `${filePath}.tmp`;
    try {
      const jsonString = JSON.stringify(data, null, 2);
      await fs.writeFile(tempPath, jsonString, 'utf8');
      await fs.rename(tempPath, filePath);
    } catch (error) {
      console.error(`[DB] Error writing to ${filePath}:`, error);
      throw error;
    }
  });

  // 捕獲錯誤以避免阻塞後續隊列
  writeQueues.set(filePath, next.catch(() => {}));

  return next;
}

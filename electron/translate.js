'use strict';

const { fetchJson } = require('./net');

const CACHE_LIMIT = 500;
const cache = new Map();

function decodeEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function polishTranslation(text) {
  return String(text || '')
    .replace(/面料\s*API/gi, 'Fabric API')
    .replace(/面料/g, 'Fabric')
    .replace(/织物\s*装载机/g, 'Fabric Loader')
    .replace(/织物\s*加载器/g, 'Fabric Loader')
    .replace(/织物/g, 'Fabric')
    .replace(/香草/g, '原版')
    .replace(/图形检修/g, '图形增强')
    .replace(/图形大修/g, '光影增强')
    .replace(/优化模块/g, '优化 Mod')
    .replace(/生物群落/g, '生物群系')
    .replace(/改装配件/g, '模组')
    .replace(/改装包/g, '整合包')
    .replace(/虹膜/g, 'Iris')
    .replace(/钠(?=[，。；、\s]|$)/g, 'Sodium');
}

function splitChunks(text, max = 450) {
  const normalized = String(text || '').replace(/\r/g, '').trim();
  if (!normalized) return [];
  const sentences = normalized.split(/(?<=[.!?。！？])\s+|\n+/).filter(Boolean);
  const chunks = [];
  let current = '';
  for (const sentence of sentences) {
    if (!current) {
      current = sentence;
    } else if (current.length + sentence.length + 1 <= max) {
      current += ' ' + sentence;
    } else {
      chunks.push(current);
      current = sentence;
    }
    while (current.length > max) {
      chunks.push(current.slice(0, max));
      current = current.slice(max).trim();
    }
  }
  if (current) chunks.push(current);
  return chunks.filter(Boolean);
}

async function translateMyMemory(text) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|zh-CN`;
  const data = await fetchJson(url, { timeout: 20000, preferElectron: true });
  const translated = data?.responseData?.translatedText;
  if (data?.responseStatus !== 200 || !translated || /MYMEMORY WARNING/i.test(translated)) {
    throw new Error('MyMemory 翻译失败');
  }
  return { text: decodeEntities(translated).trim(), provider: 'MyMemory' };
}

async function translateGoogle(text) {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=zh-CN&q=${encodeURIComponent(text)}`;
  const data = await fetchJson(url, { timeout: 20000, preferElectron: true });
  if (!Array.isArray(data)) throw new Error('Google 翻译失败');
  const translated = data
    .map((part) => (Array.isArray(part) ? part[0] || '' : String(part || '')))
    .join('');
  if (!translated) throw new Error('Google 翻译结果为空');
  return { text: decodeEntities(translated).trim(), provider: 'Google' };
}

async function translateChunk(text) {
  const key = 'zh-CN\0' + text;
  if (cache.has(key)) return cache.get(key);
  let result;
  try {
    result = await translateGoogle(text);
  } catch {
    result = await translateMyMemory(text);
  }
  if (cache.size < CACHE_LIMIT) cache.set(key, result);
  return result;
}

async function translateOne(text) {
  const chunks = splitChunks(text);
  if (!chunks.length) return { text: String(text || ''), provider: '', failed: false };
  const pieces = [];
  let provider = '';
  for (const chunk of chunks) {
    const result = await translateChunk(chunk);
    pieces.push(result.text);
    provider = result.provider;
  }
  return { text: polishTranslation(pieces.join(' ')), provider, failed: false };
}

async function translateTexts(texts, target = 'zh-CN') {
  if (!Array.isArray(texts)) throw new Error('翻译内容格式错误');
  if (target !== 'zh-CN' && target !== 'zh') throw new Error('目前只支持简体中文翻译');
  const list = texts.slice(0, 30).map((text) => String(text || '').trim());
  if (!list.length) return { translations: [], provider: '', partial: false };
  if (list.reduce((sum, text) => sum + text.length, 0) > 30000) {
    throw new Error('文本过长，无法一次汉化');
  }

  const results = new Array(list.length);
  let cursor = 0;
  let failures = 0;
  let provider = '';
  const worker = async () => {
    while (cursor < list.length) {
      const index = cursor++;
      const source = list[index];
      if (!source) {
        results[index] = '';
        continue;
      }
      try {
        const result = await translateOne(source);
        results[index] = result.text;
        provider = result.provider || provider;
      } catch {
        results[index] = source;
        failures += 1;
      }
    }
  };
  await Promise.all([worker(), worker()]);
  if (failures === list.length) throw new Error('翻译服务暂时不可用，请稍后再试');
  return { translations: results, provider, partial: failures > 0 };
}

async function translateQuery(query) {
  const source = String(query || '').trim();
  if (!source) return { text: '', translated: false, provider: '' };
  if (!/[\u4e00-\u9fff]/.test(source)) return { text: source, translated: false, provider: '' };
  const key = 'query-en\0' + source;
  if (cache.has(key)) return cache.get(key);

  const glossary = [
    ['我的世界', 'Minecraft'], ['整合包', 'modpack'], ['模组', 'mod'], ['光影', 'shader'], ['材质包', 'resource pack'],
    ['钠', 'Sodium'], ['铷', 'Rubidium'], ['机械动力', 'Create'], ['农夫乐事', "Farmer's Delight"],
    ['优化', 'optimization'], ['性能', 'performance'], ['家具', 'furniture'], ['科技', 'tech'], ['魔法', 'magic'],
    ['冒险', 'adventure'], ['地牢', 'dungeon'], ['建筑', 'building'], ['实用', 'utility'], ['前置', 'library'],
    ['小地图', 'minimap'], ['地图', 'map'], ['食物', 'food'], ['农业', 'farming'], ['存储', 'storage'],
    ['能源', 'energy'], ['管道', 'pipe'], ['铁路', 'rail'], ['飞机', 'aircraft'], ['汽车', 'car'],
    ['武器', 'weapon'], ['装备', 'equipment'], ['附魔', 'enchantment'], ['村庄', 'village'], ['任务', 'quest'],
    ['联机', 'multiplayer'], ['服务器', 'server'], ['客户端', 'client'], ['界面', 'UI'], ['辅助', 'QoL'],
    ['背包', 'inventory'], ['合成', 'recipe'], ['自动化', 'automation'], ['工业', 'industrial'], ['太空', 'space'],
    ['恐怖', 'horror'], ['音乐', 'music'], ['皮肤', 'skin'], ['披风', 'cape'], ['汉化', 'localization'],
  ];
  let replaced = source;
  for (const [zh, en] of glossary) replaced = replaced.split(zh).join(' ' + en + ' ');
  replaced = replaced.replace(/\s+/g, ' ').trim();
  const specific = /Sodium|Rubidium|Create|Farmer's Delight/i.test(replaced);
  if (specific) replaced = replaced.replace(/\b(optimization|performance)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (!/[\u4e00-\u9fff]/.test(replaced)) {
    const result = { text: replaced, translated: true, provider: '本地术语库' };
    if (cache.size < CACHE_LIMIT) cache.set(key, result);
    return result;
  }

  try {
    let translated;
    try {
      const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=zh-CN&tl=en&q=${encodeURIComponent(source)}`;
      const data = await fetchJson(url, { timeout: 15000, preferElectron: true });
      if (!Array.isArray(data)) throw new Error('Google 搜索翻译失败');
      translated = data.map((part) => (Array.isArray(part) ? part[0] || '' : String(part || ''))).join('');
    } catch {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(source)}&langpair=zh-CN|en`;
      const data = await fetchJson(url, { timeout: 15000, preferElectron: true });
      translated = data?.responseData?.translatedText;
      if (data?.responseStatus !== 200 || !translated || /MYMEMORY WARNING/i.test(translated)) throw new Error('MyMemory 搜索翻译失败');
    }
    let finalText = decodeEntities(String(translated || '')).trim() || replaced;
    if (specific) finalText = finalText.replace(/\b(optimization|performance)\b/gi, '').replace(/\s+/g, ' ').trim();
    const result = { text: finalText, translated: true, provider: '翻译服务' };
    if (cache.size < CACHE_LIMIT) cache.set(key, result);
    return result;
  } catch {
    const result = { text: replaced, translated: false, provider: '本地术语库' };
    if (cache.size < CACHE_LIMIT) cache.set(key, result);
    return result;
  }
}

module.exports = { translateTexts, translateQuery };

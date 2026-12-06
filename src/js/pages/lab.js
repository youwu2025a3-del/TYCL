import { icon } from '../icons.js';
import { toast } from '../components.js';
import { escapeHtml } from '../utils.js';

function downloadText(fileName, text) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function hexToRgb(hex) {
  const value = String(hex || '').replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  return [parseInt(full.slice(0, 2), 16) || 0, parseInt(full.slice(2, 4), 16) || 0, parseInt(full.slice(4, 6), 16) || 0];
}

function rgbToHex(rgb) {
  return `#${rgb.map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')}`;
}

function lerpColor(from, to, t) {
  return from.map((value, index) => value + (to[index] - value) * t);
}

function gradientMinecraft(text, from, to) {
  const source = Array.from(String(text || ''));
  if (!source.length) return '';
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return source.map((char, index) => {
    const t = source.length === 1 ? 0 : index / (source.length - 1);
    const rgb = lerpColor(a, b, t).map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('');
    return `§x${rgb.split('').map((part) => `§${part}`).join('')}${char}`;
  }).join('');
}

async function readProjectionNbt(file) {
  const raw = new Uint8Array(await file.arrayBuffer());
  let data = raw;
  try {
    data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch { /* not gzip */ }
  const view = new DataView(data.buffer);
  let offset = 0;
  const readString = () => {
    const length = view.getUint16(offset);
    offset += 2;
    const text = new TextDecoder().decode(data.subarray(offset, offset + length));
    offset += length;
    return text;
  };
  const readPayload = (type) => {
    switch (type) {
      case 1: { const value = view.getInt8(offset); offset += 1; return value; }
      case 2: { const value = view.getInt16(offset); offset += 2; return value; }
      case 3: { const value = view.getInt32(offset); offset += 4; return value; }
      case 4: { const value = Number(view.getBigInt64(offset)); offset += 8; return value; }
      case 5: { const value = view.getFloat32(offset); offset += 4; return value; }
      case 6: { const value = view.getFloat64(offset); offset += 8; return value; }
      case 7: { const length = view.getInt32(offset); offset += 4 + length; return null; }
      case 8: return readString();
      case 9: {
        const itemType = view.getInt8(offset); offset += 1;
        const length = view.getInt32(offset); offset += 4;
        const list = [];
        for (let i = 0; i < length; i += 1) list.push(readPayload(itemType));
        return list;
      }
      case 10: {
        const compound = {};
        while (offset < data.length) {
          const itemType = view.getInt8(offset); offset += 1;
          if (itemType === 0) break;
          const name = readString();
          compound[name] = readPayload(itemType);
        }
        return compound;
      }
      case 11: {
        const length = view.getInt32(offset); offset += 4;
        const list = [];
        for (let i = 0; i < length; i += 1) { list.push(view.getInt32(offset)); offset += 4; }
        return list;
      }
      case 12: {
        const length = view.getInt32(offset); offset += 4;
        const list = [];
        for (let i = 0; i < length; i += 1) { list.push(Number(view.getBigInt64(offset))); offset += 8; }
        return list;
      }
      default: return null;
    }
  };
  const type = view.getInt8(offset); offset += 1;
  if (type !== 10) throw new Error('不是有效的 NBT 投影文件');
  readString();
  return readPayload(10);
}

export async function render(container, ctx) {
  container.innerHTML = `
    <div class="page lab-page">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">TOOLBOX</div>
          <h1 class="page-title">功能中心</h1>
          <p class="page-subtitle">种子地图、投影预览、配方生成、渐变文字和 Mod 翻译。工具尽量在本地完成。</p>
        </div>
      </div>

      <div class="tool-grid">
        <section class="tool-card">
          <div class="tool-head">
            <div class="tool-icon">${icon('compass', 18)}</div>
            <div><h3>种子地图</h3><p>输入种子，打开结构与群系地图。</p></div>
            <span class="tool-badge">生存</span>
          </div>
          <div class="tool-body">
            <div class="tool-row"><input class="input" data-seed-value placeholder="数字或文字种子，例如 -737191217028293" spellcheck="false"><select class="select" data-seed-version><option value="java_1_21">Java 1.21</option><option value="java_1_20">Java 1.20</option><option value="java_1_19">Java 1.19</option><option value="java_1_18">Java 1.18</option><option value="java_1_16">Java 1.16</option></select></div>
            <div class="tool-hint">支持数字或文字种子。打开 Chunkbase 后可叠加结构、群系、要塞和出生点图层。</div>
            <div class="tool-actions"><button class="btn btn-primary btn-sm" data-seed-go>${icon('search', 13)} 查找结构与群系</button><button class="btn btn-secondary btn-sm" data-seed-copy>${icon('copy', 12)} 复制种子</button></div>
            <div class="tool-result" data-seed-result><span class="tool-muted">会在 Chunkbase 种子地图中打开，可查看结构、群系和出生点。</span></div>
          </div>
        </section>

        <section class="tool-card">
          <div class="tool-head">
            <div class="tool-icon">${icon('box', 18)}</div>
            <div><h3>投影预览</h3><p>读取 litematic / schematic 的尺寸与参数。</p></div>
            <span class="tool-badge">建筑</span>
          </div>
          <div class="tool-body">
            <div class="tool-drop" data-proj-drop tabindex="0"><input type="file" accept=".litematic,.schematic,.schem,.nbt" data-proj-file hidden>${icon('upload', 16)}<strong>拖入投影文件</strong><span>或点击选择</span></div>
            <div class="tool-hint">读取 NBT 尺寸，不会修改投影本体。偏移与旋转只用于生成放置参数摘要。</div>
            <div class="proj-preview" data-proj-preview><span>选择文件后显示尺寸与放置预览</span></div>
            <div class="tool-grid-3">
              <label class="tool-field"><span>X 偏移</span><input class="input" type="number" value="0" data-proj-x></label>
              <label class="tool-field"><span>Z 偏移</span><input class="input" type="number" value="0" data-proj-z></label>
              <label class="tool-field"><span>旋转</span><select class="select" data-proj-rotate><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label>
            </div>
            <div class="tool-actions"><button class="btn btn-secondary btn-sm" data-proj-summary>${icon('activity', 12)} 生成参数摘要</button><button class="btn btn-secondary btn-sm" data-proj-copy>${icon('copy', 12)} 复制参数</button></div>
            <div class="tool-result" data-proj-result><span class="tool-muted">支持 .litematic / .schematic / .schem。</span></div>
          </div>
        </section>

        <section class="tool-card">
          <div class="tool-head">
            <div class="tool-icon">${icon('layers', 18)}</div>
            <div><h3>配方生成器</h3><p>设计 3×3 有序或无序合成配方。</p></div>
            <span class="tool-badge">整合包</span>
          </div>
          <div class="tool-body">
            <div class="recipe-toolbar"><label class="tool-check"><input type="checkbox" data-recipe-shapeless> 无序合成</label><span class="tool-muted">留空表示空槽位</span></div>
            <div class="recipe-grid">${Array.from({ length: 9 }, (_, index) => `<input class="input recipe-cell" data-recipe-cell="${index}" placeholder="${index === 4 ? '中心' : ''}" spellcheck="false">`).join('')}</div>
            <div class="tool-row"><input class="input" data-recipe-output placeholder="输出物品，例如 minecraft:diamond_sword"><input class="input recipe-count" data-recipe-count type="number" min="1" max="64" value="1"></div>
            <div class="tool-hint">材料与输出使用完整 ID（minecraft:...）。空格子会保留为空槽位，无序配方会忽略位置。</div>
            <div class="tool-actions"><button class="btn btn-primary btn-sm" data-recipe-generate>${icon('sparkles', 13)} 生成配方 JSON</button><button class="btn btn-secondary btn-sm" data-recipe-copy>${icon('copy', 12)} 复制</button></div>
            <pre class="tool-code" data-recipe-result>等待生成…</pre>
          </div>
        </section>

        <section class="tool-card">
          <div class="tool-head">
            <div class="tool-icon">${icon('palette', 18)}</div>
            <div><h3>渐变文字</h3><p>生成 Minecraft 十六进制渐变颜色代码。</p></div>
            <span class="tool-badge">聊天</span>
          </div>
          <div class="tool-body">
            <input class="input" data-gradient-text placeholder="输入要渐变的文字" maxlength="120">
            <div class="tool-hint">输入 1–120 个字符，生成 §x 十六进制颜色代码，支持大多数服务端聊天颜色插件。</div>
            <div class="tool-row"><label class="tool-field"><span>起点</span><input class="input color-input" type="color" value="#67e8f9" data-gradient-from></label><label class="tool-field"><span>终点</span><input class="input color-input" type="color" value="#a78bfa" data-gradient-to></label><button class="btn btn-primary btn-sm" data-gradient-generate>${icon('sparkles', 13)} 生成</button></div>
            <div class="gradient-preview" data-gradient-preview>渐变色预览</div>
            <div class="tool-actions"><button class="btn btn-secondary btn-sm" data-gradient-copy>${icon('copy', 12)} 复制颜色代码</button></div>
            <pre class="tool-code" data-gradient-result></pre>
          </div>
        </section>

        <section class="tool-card">
          <div class="tool-head">
            <div class="tool-icon">${icon('languages', 18)}</div>
            <div><h3>Mod 翻译</h3><p>翻译 en_us.json，生成 zh_cn.json。</p></div>
            <span class="tool-badge">汉化</span>
          </div>
          <div class="tool-body">
            <div class="tool-drop" data-lang-drop tabindex="0"><input type="file" accept=".json" data-lang-file hidden>${icon('upload', 16)}<strong>拖入 en_us.json</strong><span>或直接粘贴 JSON</span></div>
            <textarea class="input tool-textarea" data-lang-input placeholder='粘贴语言文件 JSON，例如 {"item.mod.example":"Example Item"}' spellcheck="false"></textarea>
            <div class="tool-hint">文件通常位于 mod.jar/assets/&lt;modid&gt;/lang/en_us.json。翻译只处理字符串值，不修改原 jar。</div>
            <div class="tool-actions"><button class="btn btn-primary btn-sm" data-lang-translate>${icon('languages', 13)} 翻译前 40 条</button><button class="btn btn-secondary btn-sm" data-lang-download>${icon('download', 12)} 导出 zh_cn.json</button></div>
            <div class="tool-result" data-lang-result><span class="tool-muted">只翻译 en_us.json 中的文本值，不修改原始 Mod 文件。</span></div>
          </div>
        </section>
      </div>

      <div class="lab-maintenance-head"><h2>维护工具</h2><span>冲突扫描、服务器整合包和投稿</span></div>
      <div class="lab-grid">
        <section class="settings-card">
          <div class="settings-card-head">
            <div class="settings-icon">${icon('search', 15)}</div>
            <div><h3>自动检索 Mod 冲突</h3><p>扫描所有实例，找出重复 Mod 和文件冲突</p></div>
          </div>
          <div class="settings-card-body">
            <div class="lab-scan-controls">
              <select class="input input-sm" data-lab-instance>
                <option value="">全部实例</option>
                ${(ctx.state?.instances || []).map((instance) => `<option value="${escapeHtml(instance.id)}">${escapeHtml(instance.name)}</option>`).join('')}
              </select>
              <button class="btn btn-primary btn-sm" data-lab-scan>${icon('activity', 13)} 开始扫描</button>
            </div>
            <div class="lab-result" data-lab-scan-result></div>
          </div>
        </section>

        <section class="settings-card">
          <div class="settings-card-head">
            <div class="settings-icon">${icon('server', 15)}</div>
            <div><h3>客户端整合包导出服务器包</h3><p>拖入客户端 .mrpack，自动移除客户端专用内容</p></div>
          </div>
          <div class="settings-card-body">
            <div class="lab-drop" data-lab-drop>
              ${icon('upload', 16)}
              <strong>拖入客户端整合包</strong>
              <span>.mrpack 或 .zip</span>
              <button class="btn btn-secondary btn-sm" data-lab-pick>选择文件</button>
            </div>
            <div class="lab-result" data-lab-export-result></div>
          </div>
        </section>

        <section class="settings-card">
          <div class="settings-card-head">
            <div class="settings-icon">${icon('mail', 15)}</div>
            <div><h3>投稿</h3><p>整合包、Mod、主题或建议</p></div>
          </div>
          <div class="settings-card-body">
            <div class="setting-row">
              <div class="setting-copy"><strong>投稿邮箱</strong><span>tianyi76@yeah.net</span></div>
              <div style="display:flex;gap:6px">
                <button class="btn btn-secondary btn-sm" data-lab-mail>发邮件</button>
                <button class="btn btn-ghost btn-sm" data-lab-copy>复制</button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;

  const q = (selector) => container.querySelector(selector);
  const qa = (selector) => Array.from(container.querySelectorAll(selector));

  /* Seed map */
  const seedUrl = () => {
    const seed = q('[data-seed-value]')?.value.trim() || '';
    const platform = q('[data-seed-version]')?.value || 'java_1_21';
    return `https://www.chunkbase.com/apps/seed-map#seed=${encodeURIComponent(seed)}&platform=${encodeURIComponent(platform)}`;
  };
  q('[data-seed-go]')?.addEventListener('click', () => {
    const seed = q('[data-seed-value]')?.value.trim();
    if (!seed) return toast({ title: '先输入种子', type: 'info' });
    const result = q('[data-seed-result]');
    result.hidden = false;
    result.innerHTML = `${icon('check-circle', 13)} 已打开 Chunkbase 种子地图：<strong>${escapeHtml(seed)}</strong><br><span class="tool-muted">在地图中查看结构、群系、出生点和遗迹。</span>`;
    ctx.api.openExternal(seedUrl());
  });
  q('[data-seed-copy]')?.addEventListener('click', async () => {
    const seed = q('[data-seed-value]')?.value.trim();
    if (!seed) return toast({ title: '先输入种子', type: 'info' });
    await navigator.clipboard.writeText(seed);
    toast({ title: '种子已复制', message: seed });
  });
  q('[data-seed-value]')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') q('[data-seed-go]')?.click();
  });

  /* Projection preview */
  let projectionFile = null;
  let projectionInfo = null;
  const setProjection = async (file) => {
    projectionFile = file;
    const result = q('[data-proj-result]');
    if (!file) return;
    try {
      const nbt = await readProjectionNbt(file);
      const regions = nbt?.Regions && typeof nbt.Regions === 'object' ? Object.values(nbt.Regions) : [];
      const size = regions.find((region) => Array.isArray(region?.Size))?.Size || (nbt?.Width ? [nbt.Width, nbt.Height, nbt.Length] : null);
      projectionInfo = { size };
      result.hidden = false;
      result.innerHTML = `<strong>${escapeHtml(file.name)}</strong><br><span class="tool-muted">${(file.size / 1024).toFixed(1)} KB${size ? ` · 尺寸 ${size.join(' × ')}` : ''}</span>`;
      const preview = q('[data-proj-preview]');
      if (preview && size && size[0] && size[2]) {
        const scale = Math.min(160 / size[0], 120 / size[2], 1);
        preview.innerHTML = `<div class="proj-shape" style="width:${Math.max(32, size[0] * scale)}px;height:${Math.max(32, size[2] * scale)}px"><span>${size[0]} × ${size[2]}</span></div>`;
      } else if (preview) {
        preview.innerHTML = '<span>已读取文件，但未找到尺寸字段</span>';
      }
    } catch (error) {
      result.hidden = false;
      result.innerHTML = `<span class="tool-error">${escapeHtml(error.message || '无法读取投影')}</span>`;
    }
  };
  q('[data-proj-file]')?.addEventListener('change', (event) => setProjection(event.target.files?.[0]));
  const projDrop = q('[data-proj-drop]');
  projDrop?.addEventListener('click', () => q('[data-proj-file]')?.click());
  projDrop?.addEventListener('dragover', (event) => { event.preventDefault(); projDrop.classList.add('dragging'); });
  projDrop?.addEventListener('dragleave', () => projDrop.classList.remove('dragging'));
  projDrop?.addEventListener('drop', (event) => { event.preventDefault(); projDrop.classList.remove('dragging'); setProjection(event.dataTransfer?.files?.[0]); });
  const projectionSummary = () => {
    if (!projectionFile) return '尚未选择投影文件。';
    return `投影：${projectionFile.name}\n尺寸：${projectionInfo?.size ? projectionInfo.size.join(' × ') : '未知'}\n偏移：X ${q('[data-proj-x]')?.value || '0'} / Z ${q('[data-proj-z]')?.value || '0'}\n旋转：${q('[data-proj-rotate]')?.value || '0'}°`;
  };
  q('[data-proj-summary]')?.addEventListener('click', () => {
    q('[data-proj-result]').innerHTML = `<pre class="tool-code">${escapeHtml(projectionSummary())}</pre>`;
  });
  q('[data-proj-copy]')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(projectionSummary());
    toast({ title: '投影参数已复制' });
  });

  /* Recipe generator */
  let recipeJson = '';
  const buildRecipe = () => {
    const cells = qa('[data-recipe-cell]').map((input) => input.value.trim());
    const output = q('[data-recipe-output]')?.value.trim() || '';
    const count = Math.max(1, Math.min(64, Number(q('[data-recipe-count]')?.value) || 1));
    if (!output) throw new Error('请填写输出物品');
    if (!/^[a-z0-9_.-]+:[a-z0-9_./-]+$/i.test(output)) throw new Error('输出物品需要完整 ID，例如 minecraft:diamond_sword');
    if (!cells.some(Boolean)) throw new Error('至少放一个材料');
    if (q('[data-recipe-shapeless]')?.checked) {
      return { type: 'minecraft:crafting_shapeless', ingredients: cells.filter(Boolean).map((item) => ({ item })), result: { id: output, count } };
    }
    const keys = [...new Set(cells.filter(Boolean))];
    const keyed = Object.fromEntries(keys.map((item, index) => [String.fromCharCode(65 + index), { item }]));
    const pattern = Array.from({ length: 3 }, (_, row) => cells.slice(row * 3, row * 3 + 3).map((item) => (item ? String.fromCharCode(65 + keys.indexOf(item)) : ' ')).join(''));
    return { type: 'minecraft:crafting_shaped', pattern, key: keyed, result: { id: output, count } };
  };
  q('[data-recipe-generate]')?.addEventListener('click', () => {
    try {
      recipeJson = JSON.stringify(buildRecipe(), null, 2);
      q('[data-recipe-result]').textContent = recipeJson;
      toast({ title: '配方已生成' });
    } catch (error) {
      q('[data-recipe-result]').textContent = error.message;
    }
  });
  q('[data-recipe-copy]')?.addEventListener('click', async () => {
    if (!recipeJson) return toast({ title: '先点击生成配方', type: 'info' });
    await navigator.clipboard.writeText(recipeJson);
    toast({ title: '配方 JSON 已复制' });
  });

  /* Gradient text */
  let gradientCode = '';
  const renderGradient = () => {
    const text = q('[data-gradient-text]')?.value || '';
    const from = q('[data-gradient-from]')?.value || '#67e8f9';
    const colorTo = q('[data-gradient-to]')?.value || '#a78bfa';
    gradientCode = gradientMinecraft(text, from, colorTo);
    q('[data-gradient-preview]').innerHTML = Array.from(text).map((char, index) => {
      const t = text.length <= 1 ? 0 : index / (text.length - 1);
      const rgb = lerpColor(hexToRgb(from), hexToRgb(colorTo), t);
      return `<span style="color:${rgbToHex(rgb)}">${escapeHtml(char)}</span>`;
    }).join('') || '渐变色预览';
    q('[data-gradient-result]').textContent = gradientCode;
  };
  q('[data-gradient-generate]')?.addEventListener('click', renderGradient);
  q('[data-gradient-text]')?.addEventListener('input', renderGradient);
  q('[data-gradient-from]')?.addEventListener('input', renderGradient);
  q('[data-gradient-to]')?.addEventListener('input', renderGradient);
  q('[data-gradient-copy]')?.addEventListener('click', async () => {
    if (!gradientCode) renderGradient();
    if (!gradientCode) return toast({ title: '先输入文字', type: 'info' });
    await navigator.clipboard.writeText(gradientCode);
    toast({ title: '颜色代码已复制' });
  });

  /* Mod translation */
  let translatedLang = '';
  const setLangFile = async (file) => {
    if (!file) return;
    q('[data-lang-input]').value = await file.text();
    toast({ title: '已读取语言文件', message: file.name });
  };
  q('[data-lang-file]')?.addEventListener('change', (event) => setLangFile(event.target.files?.[0]));
  const langDrop = q('[data-lang-drop]');
  langDrop?.addEventListener('click', () => q('[data-lang-file]')?.click());
  langDrop?.addEventListener('dragover', (event) => { event.preventDefault(); langDrop.classList.add('dragging'); });
  langDrop?.addEventListener('dragleave', () => langDrop.classList.remove('dragging'));
  langDrop?.addEventListener('drop', (event) => { event.preventDefault(); langDrop.classList.remove('dragging'); setLangFile(event.dataTransfer?.files?.[0]); });
  q('[data-lang-translate]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const raw = q('[data-lang-input]')?.value.trim();
    const result = q('[data-lang-result]');
    if (!raw) return toast({ title: '先粘贴或拖入 en_us.json', type: 'info' });
    let data;
    try { data = JSON.parse(raw); } catch (error) {
      result.innerHTML = `<span class="tool-error">JSON 格式错误：${escapeHtml(error.message)}</span>`;
      return;
    }
    const entries = Object.entries(data).filter(([, value]) => typeof value === 'string');
    if (!entries.length) return toast({ title: '没有可翻译的文本', type: 'info' });
    button.disabled = true;
    button.innerHTML = '<span class="spinner" style="width:12px;height:12px"></span> 翻译中';
    result.innerHTML = '<span class="tool-muted">正在调用翻译服务，最多先翻译 40 条…</span>';
    try {
      const limit = entries.slice(0, 40);
      const payload = await ctx.api.translateTexts(limit.map(([, value]) => value), 'zh-CN');
      const translations = payload?.translations || [];
      const next = { ...data };
      limit.forEach(([key], index) => { if (translations[index]) next[key] = translations[index]; });
      translatedLang = JSON.stringify(next, null, 2);
      result.innerHTML = `<span class="tool-ok">${icon('check-circle', 13)} 已翻译 ${translations.length} 条，剩余 ${Math.max(0, entries.length - limit.length)} 条可重复执行。</span><pre class="tool-code">${escapeHtml(translatedLang.slice(0, 2000))}</pre>`;
    } catch (error) {
      result.innerHTML = `<span class="tool-error">${escapeHtml(error.message)}</span>`;
    } finally {
      button.disabled = false;
      button.innerHTML = `${icon('languages', 13)} 翻译前 40 条`;
    }
  });
  q('[data-lang-download]')?.addEventListener('click', () => {
    if (!translatedLang) return toast({ title: '先执行翻译', type: 'info' });
    downloadText('zh_cn.json', translatedLang);
    toast({ title: '已导出 zh_cn.json' });
  });

  /* Existing maintenance tools */
  const scanResult = q('[data-lab-scan-result]');
  q('[data-lab-scan]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.innerHTML = '<span class="spinner" style="width:12px;height:12px"></span> 扫描中';
    scanResult.innerHTML = '<div class="lab-muted">正在扫描实例…</div>';
    try {
      const instanceId = q('[data-lab-instance]')?.value || '';
      const result = await ctx.api.scanModConflicts(instanceId);
      if (!result.results.length) {
        scanResult.innerHTML = `<div class="lab-ok">${icon('check-circle', 14)} 扫描 ${result.scanned} 个实例，没有发现冲突</div>`;
        return;
      }
      scanResult.innerHTML = `<div class="lab-conflicts">${result.results.map((item) => `
        <div class="lab-conflict">
          <strong>${escapeHtml(item.instanceName)} · ${item.modCount} 个 Mod</strong>
          ${item.conflicts.map((conflict) => `<span>${escapeHtml(conflict.name)}：${escapeHtml(conflict.reason)}（${conflict.files.map(escapeHtml).join(', ')}）</span>`).join('')}
        </div>
      `).join('')}</div>`;
    } catch (error) {
      scanResult.innerHTML = `<div class="lab-error">${escapeHtml(error.message)}</div>`;
    } finally {
      button.disabled = false;
      button.innerHTML = `${icon('activity', 13)} 开始扫描`;
    }
  });

  const exportResult = q('[data-lab-export-result]');
  const drop = q('[data-lab-drop]');
  const exportPack = async (filePath = '') => {
    try {
      exportResult.innerHTML = '<div class="lab-muted">正在导出…</div>';
      const result = await ctx.api.exportServerPack(filePath);
      if (result.cancelled) { exportResult.innerHTML = ''; return; }
      exportResult.innerHTML = `<div class="lab-ok">${icon('check-circle', 14)} 已导出 ${result.fileCount} / ${result.total} 个文件：${escapeHtml(result.file)}</div>`;
      toast({ title: '服务器整合包已导出' });
    } catch (error) {
      exportResult.innerHTML = `<div class="lab-error">${escapeHtml(error.message)}</div>`;
    }
  };
  q('[data-lab-pick]')?.addEventListener('click', () => exportPack());
  let dragDepth = 0;
  container.addEventListener('dragenter', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    dragDepth += 1;
    drop?.classList.add('dragging');
  });
  container.addEventListener('dragover', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  });
  container.addEventListener('dragleave', (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) drop?.classList.remove('dragging');
  });
  container.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    dragDepth = 0;
    drop?.classList.remove('dragging');
    const file = event.dataTransfer.files[0];
    const filePath = ctx.api.getPathForFile?.(file) || file.path || '';
    if (!filePath) { exportResult.innerHTML = '<div class="lab-error">无法读取拖入的文件</div>'; return; }
    exportPack(filePath);
  });

  q('[data-lab-mail]')?.addEventListener('click', () => ctx.api.openExternal('mailto:tianyi76@yeah.net?subject=TYCL%20Toolbox%20Submission'));
  q('[data-lab-copy]')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('tianyi76@yeah.net');
      toast({ title: '邮箱已复制' });
    } catch {
      toast({ title: '复制失败', type: 'error' });
    }
  });
}

const grid = document.querySelector('#taskGrid');
const template = document.querySelector('#taskTemplate');
const toast = document.querySelector('#toast');
let taskId = 0;
let toastTimer;
let workflowMode = 'free';
let referenceImage = '';
let apiConfig = null;
try { apiConfig = JSON.parse(sessionStorage.getItem('pixelApiConfig') || 'null'); }
catch { sessionStorage.removeItem('pixelApiConfig'); }
const identityPrompt = '将画面中的模特替换为参考图中的人物，仅参考人物身份与面部特征，保持原图服装、姿势、构图、背景和光线不变，结果自然真实';

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
}

function updateMeta() {
  const cards = [...grid.children];
  const done = cards.filter(card => card.dataset.status === 'done').length;
  const running = cards.filter(card => card.dataset.status === 'generating').length;
  document.querySelector('#taskCount').textContent = `${cards.length} 个任务`;
  document.querySelector('#progressText').textContent = running ? `${running} 个正在生成` : done ? `${done} 个已完成` : '等待开始';
  document.querySelector('#downloadAll').disabled = done === 0;
  cards.forEach((card, index) => card.querySelector('.task-number').textContent = String(index + 1).padStart(2, '0'));
}

function setStatus(card, status, label) {
  card.dataset.status = status;
  const badge = card.querySelector('.status-badge');
  badge.className = `status-badge ${status}`;
  badge.textContent = label;
  updateMeta();
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function loadImage(card, file) {
  if (!file?.type.startsWith('image/')) return notify('请选择图片文件');
  const dataUrl = await readFile(file);
  card.dataset.original = dataUrl;
  card.querySelector('.image-preview img').src = dataUrl;
  card.querySelector('.upload-zone').hidden = true;
  card.querySelector('.image-preview').hidden = false;
  card.querySelector('.result-label').hidden = true;
  card.querySelector('.download-button').disabled = true;
  setStatus(card, 'ready', '待生成');
}

async function editImage(source, prompt, reference) {
  if (apiConfig) {
    const form = new FormData();
    form.append('model', apiConfig.model);
    form.append('prompt', prompt);
    form.append('image', await (await fetch(source)).blob(), 'source.png');
    if (reference) form.append('image', await (await fetch(reference)).blob(), 'reference.png');
    const response = await fetch(apiConfig.endpoint, { method: 'POST', headers: { Authorization: `Bearer ${apiConfig.key}` }, body: form });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error?.message || `API 请求失败 (${response.status})`);
    const result = payload.data?.[0];
    if (result?.b64_json) return `data:image/png;base64,${result.b64_json}`;
    if (result?.url) return result.url;
    throw new Error('API 没有返回图片，请检查接口格式');
  }

  // Local preview fallback when no API is configured.
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      const maxSide = 1800;
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const ctx = canvas.getContext('2d');
      const text = prompt.toLowerCase();
      const filters = [];
      if (/黑白|灰度|black|mono/.test(text)) filters.push('grayscale(1)');
      if (/提亮|明亮|亮一点|白底|bright/.test(text)) filters.push('brightness(1.13)');
      if (/质感|清晰|锐利|高清/.test(text)) filters.push('contrast(1.08)');
      if (/鲜艳|饱和|vivid/.test(text)) filters.push('saturate(1.18)');
      if (/自然|肤色|柔和/.test(text)) filters.push('brightness(1.04)', 'saturate(.96)');
      if (/冷色|清冷|cool/.test(text)) filters.push('hue-rotate(8deg)', 'saturate(.9)');
      if (/暖色|温暖|warm/.test(text)) filters.push('sepia(.12)', 'saturate(1.06)');
      ctx.filter = filters.length ? filters.join(' ') : 'brightness(1.06) contrast(1.05) saturate(1.06)';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', .94));
    };
    image.onerror = reject;
    image.src = source;
  });
}

async function generate(card) {
  if (card.dataset.status === 'generating') return;
  if (!card.dataset.original) {
    setStatus(card, 'error', '缺少图片');
    notify('请先上传原图');
    return;
  }
  if (workflowMode === 'identity' && !referenceImage) {
    setStatus(card, 'error', '缺少参考人物');
    notify('请先上传第 11 张参考模特图片');
    return;
  }
  const prompt = card.querySelector('.prompt-input').value.trim();
  if (!prompt) {
    setStatus(card, 'error', '缺少指令');
    card.querySelector('.prompt-input').focus();
    notify('请先描述你想怎么修改');
    return;
  }

  const loading = card.querySelector('.loading-layer');
  const button = card.querySelector('.generate-button');
  loading.hidden = false;
  button.disabled = true;
  button.textContent = '生成中';
  setStatus(card, 'generating', '生成中');

  try {
    const result = await editImage(card.dataset.original, prompt, workflowMode === 'identity' ? referenceImage : '');
    await new Promise(resolve => setTimeout(resolve, 1100));
    card.dataset.result = result;
    card.querySelector('.image-preview img').src = result;
    card.querySelector('.result-label').hidden = false;
    const count = Number(card.dataset.history || 0) + 1;
    card.dataset.history = count;
    card.querySelector('.history-button').textContent = `历史 ${count}`;
    card.querySelector('.history-button').disabled = false;
    card.querySelector('.download-button').disabled = false;
    setStatus(card, 'done', '已完成');
  } catch (error) {
    setStatus(card, 'error', '生成失败');
    notify(error.message || '图片处理失败，请重试');
  } finally {
    loading.hidden = true;
    button.disabled = false;
    button.textContent = '再次生成';
  }
}

function download(card) {
  if (!card.dataset.result) return;
  const link = document.createElement('a');
  link.href = card.dataset.result;
  link.download = `${card.querySelector('.task-name').value || '修图结果'}.jpg`;
  link.click();
}

function makeTask(file) {
  taskId += 1;
  const card = template.content.firstElementChild.cloneNode(true);
  card.dataset.id = taskId;
  card.dataset.status = 'empty';
  card.querySelector('.task-name').value = `修图任务 ${taskId}`;
  if (workflowMode === 'identity') {
    card.querySelector('.prompt-input').value = identityPrompt;
    card.querySelector('.reference-link').hidden = false;
  }
  const input = card.querySelector('.file-input');
  const upload = card.querySelector('.upload-zone');

  upload.addEventListener('click', () => input.click());
  card.querySelector('.replace-image').addEventListener('click', () => input.click());
  input.addEventListener('change', () => loadImage(card, input.files[0]));
  upload.addEventListener('dragover', event => { event.preventDefault(); upload.classList.add('dragging'); });
  upload.addEventListener('dragleave', () => upload.classList.remove('dragging'));
  upload.addEventListener('drop', event => {
    event.preventDefault();
    upload.classList.remove('dragging');
    const files = [...event.dataTransfer.files].filter(item => item.type.startsWith('image/'));
    if (!files.length) return notify('没有检测到图片');
    loadImage(card, files[0]);
    files.slice(1).forEach(item => makeTask(item));
  });
  card.querySelector('.more-button').addEventListener('click', () => {
    card.remove();
    if (!grid.children.length) makeTask();
    updateMeta();
  });
  card.querySelector('.generate-button').addEventListener('click', () => generate(card));
  card.querySelector('.download-button').addEventListener('click', () => download(card));
  card.querySelector('.history-button').addEventListener('click', () => {
    if (!card.dataset.original) return;
    card.querySelector('.image-preview img').src = card.dataset.original;
    card.querySelector('.result-label').hidden = true;
    setStatus(card, 'ready', '查看原图');
    notify('已切换到原图，再次生成可得到新版本');
  });
  card.querySelectorAll('.prompt-suggestions button').forEach(button => button.addEventListener('click', () => {
    const prompt = card.querySelector('.prompt-input');
    prompt.value = prompt.value ? `${prompt.value}，${button.textContent}` : button.textContent;
    prompt.focus();
  }));

  grid.append(card);
  if (file) loadImage(card, file);
  updateMeta();
  return card;
}

function addTask() {
  const card = makeTask();
  card.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
}

function setMode(mode) {
  workflowMode = mode;
  document.querySelectorAll('.mode-button').forEach(button => button.classList.toggle('active', button.dataset.mode === mode));
  document.querySelector('#identityPanel').hidden = mode !== 'identity';
  [...grid.children].forEach(card => {
    const link = card.querySelector('.reference-link');
    link.hidden = mode !== 'identity';
    if (mode === 'identity' && !card.querySelector('.prompt-input').value.trim()) card.querySelector('.prompt-input').value = identityPrompt;
  });
  notify(mode === 'identity' ? '已切换到统一人物模式' : '已切换到自由修图模式');
}

async function loadReference(file) {
  if (!file?.type.startsWith('image/')) return notify('请选择参考人物图片');
  referenceImage = await readFile(file);
  document.querySelector('#referencePreview img').src = referenceImage;
  document.querySelector('#uploadReference').hidden = true;
  document.querySelector('#referencePreview').hidden = false;
  document.querySelectorAll('.reference-link').forEach(link => link.hidden = false);
  notify('参考人物已绑定到全部任务');
}

function loadSceneFiles(files) {
  const images = [...files].filter(file => file.type.startsWith('image/'));
  if (!images.length) return notify('没有检测到场景图片');
  grid.replaceChildren();
  images.forEach((file, index) => {
    const card = makeTask(file);
    card.querySelector('.task-name').value = `场景图 ${index + 1}`;
  });
  notify(`已创建 ${images.length} 个统一人物任务`);
}

document.querySelectorAll('#addTaskTop, #addTaskBottom').forEach(button => button.addEventListener('click', addTask));
document.querySelectorAll('.mode-button').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
document.querySelector('#uploadScenes').addEventListener('click', () => document.querySelector('#sceneFiles').click());
document.querySelector('#sceneFiles').addEventListener('change', event => loadSceneFiles(event.target.files));
document.querySelector('#uploadReference').addEventListener('click', () => document.querySelector('#referenceFile').click());
document.querySelector('#replaceReference').addEventListener('click', () => document.querySelector('#referenceFile').click());
document.querySelector('#referenceFile').addEventListener('change', event => loadReference(event.target.files[0]));
document.querySelector('#applyGlobal').addEventListener('click', () => {
  const settings = ['Model', 'Ratio', 'Quality'];
  settings.forEach(name => {
    const value = document.querySelector(`#global${name}`).value;
    grid.querySelectorAll(`.${name.toLowerCase()}-select`).forEach(select => select.value = value);
  });
  notify('批量设置已应用');
});
document.querySelector('#clearPrompts').addEventListener('click', () => {
  grid.querySelectorAll('.prompt-input').forEach(input => input.value = '');
  notify('已清空全部文案');
});
document.querySelector('#clearImages').addEventListener('click', () => {
  [...grid.children].forEach(card => {
    delete card.dataset.original;
    delete card.dataset.result;
    card.querySelector('.file-input').value = '';
    card.querySelector('.upload-zone').hidden = false;
    card.querySelector('.image-preview').hidden = true;
    card.querySelector('.download-button').disabled = true;
    setStatus(card, 'empty', '待上传');
  });
  notify('已清空全部图片');
});
document.querySelector('#runAll').addEventListener('click', async () => {
  if (workflowMode === 'identity' && !referenceImage) return notify('请先上传第 11 张参考模特图片');
  const cards = [...grid.children].filter(card => card.dataset.original && card.querySelector('.prompt-input').value.trim());
  if (!cards.length) return notify('请先为任务添加图片和修图指令');
  await Promise.all(cards.map(generate));
  notify('本批任务已完成');
});
document.querySelector('#downloadAll').addEventListener('click', () => {
  const cards = [...grid.children].filter(card => card.dataset.result);
  cards.forEach((card, index) => setTimeout(() => download(card), index * 180));
});
document.querySelector('#themeToggle').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  localStorage.setItem('theme', dark ? 'light' : 'dark');
});

const apiDialog = document.querySelector('#apiDialog');
function updateApiStatus() {
  document.querySelector('#openApiSettings').classList.toggle('configured', Boolean(apiConfig));
  document.querySelector('#apiStatusText').textContent = apiConfig ? `API 已配置 · ${apiConfig.model}` : 'API 未配置';
}
document.querySelector('#openApiSettings').addEventListener('click', () => {
  document.querySelector('#apiEndpoint').value = apiConfig?.endpoint || '';
  document.querySelector('#apiKey').value = apiConfig?.key || '';
  document.querySelector('#apiModel').value = apiConfig?.model || '';
  apiDialog.showModal();
});
document.querySelector('#closeApiSettings').addEventListener('click', () => apiDialog.close());
document.querySelector('#apiForm').addEventListener('submit', event => {
  event.preventDefault();
  apiConfig = {
    endpoint: document.querySelector('#apiEndpoint').value.trim(),
    key: document.querySelector('#apiKey').value.trim(),
    model: document.querySelector('#apiModel').value.trim()
  };
  sessionStorage.setItem('pixelApiConfig', JSON.stringify(apiConfig));
  updateApiStatus();
  apiDialog.close();
  notify('API 已配置，生成任务将调用你的模型');
});
document.querySelector('#clearApiSettings').addEventListener('click', () => {
  apiConfig = null;
  sessionStorage.removeItem('pixelApiConfig');
  document.querySelector('#apiForm').reset();
  updateApiStatus();
  apiDialog.close();
  notify('API 配置已清除，已切回本地演示');
});

const savedTheme = localStorage.getItem('theme');
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
else if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';
updateApiStatus();

makeTask();
makeTask();
makeTask();

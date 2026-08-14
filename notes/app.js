(function () {
  'use strict';

  const PALETTE = ['#4f46e5', '#e5484d', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#64748b'];
  const FKEY = 'shouji_folders_v1';
  const RKEY = 'shouji_records_v1';

  // ---------------- 状态 ----------------
  let state = { folders: [], records: [] };
  let view = { name: 'home', folderId: null, recordId: null };
  let editingFolderId = null, editingRecordId = null, pendingTag = null;

  // ---------------- 存储（浏览器本地，无需服务器） ----------------
  const Store = {
    load() {
      try {
        state.folders = JSON.parse(localStorage.getItem(FKEY) || '[]');
        state.records = JSON.parse(localStorage.getItem(RKEY) || '[]');
        if (!Array.isArray(state.folders)) state.folders = [];
        if (!Array.isArray(state.records)) state.records = [];
      } catch (e) {
        state.folders = []; state.records = [];
      }
    },
    saveFolders() {
      try { localStorage.setItem(FKEY, JSON.stringify(state.folders)); }
      catch (e) { toast('保存失败：本地存储不可用或已满'); }
    },
    saveRecords() {
      try { localStorage.setItem(RKEY, JSON.stringify(state.records)); }
      catch (e) { toast('保存失败：本地存储不可用或已满'); }
    },
    addFolder(f) { state.folders.push(f); this.saveFolders(); },
    updateFolder(id, patch) { const f = state.folders.find(x => x.id === id); if (f) Object.assign(f, patch); this.saveFolders(); },
    deleteFolder(id) {
      state.folders = state.folders.filter(x => x.id !== id);
      state.records = state.records.filter(r => r.folderId !== id);
      this.saveFolders(); this.saveRecords();
    },
    addRecord(r) { state.records.push(r); this.saveRecords(); },
    updateRecord(id, patch) { const r = state.records.find(x => x.id === id); if (r) Object.assign(r, patch); this.saveRecords(); },
    deleteRecord(id) { state.records = state.records.filter(x => x.id !== id); this.saveRecords(); },
    clearAll() { state.folders = []; state.records = []; this.saveFolders(); this.saveRecords(); }
  };

  function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  // ---------------- 工具 ----------------
  const $ = id => document.getElementById(id);
  function getFolder(id) { return state.folders.find(f => f.id === id); }
  function getRecord(id) { return state.records.find(r => r.id === id); }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function getFirstSentence(t) {
    const m = t.match(/^.*?[。？！\n]/);
    if (m) return m[0].trim();
    return t.length > 30 ? t.substring(0, 30) + '...' : t;
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function formatDate(ts) { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function formatDateTime(ts) { const d = new Date(ts); return `${formatDate(ts)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }

  // ---------------- 颜色选择器 ----------------
  function setupColorPicker(input) {
    input.classList.add('picker-hidden');
    input.insertAdjacentHTML('beforebegin',
      `<div class="swatches">${PALETTE.map(c => `<button type="button" class="swatch" data-color="${c}" style="background:${c}"></button>`).join('')}<button type="button" class="swatch-add" aria-label="自定义颜色">+</button></div>`);
    const wrap = input.previousElementSibling;
    function highlight() {
      const cur = input.value.toLowerCase();
      [...wrap.querySelectorAll('.swatch')].forEach(b => b.classList.toggle('selected', b.dataset.color.toLowerCase() === cur));
      const custom = PALETTE.map(p => p.toLowerCase()).indexOf(cur) < 0;
      wrap.querySelector('.swatch-add').classList.toggle('selected', custom);
    }
    wrap.addEventListener('click', e => {
      const b = e.target.closest('.swatch'); if (!b) return;
      input.value = b.dataset.color; highlight();
    });
    wrap.querySelector('.swatch-add').addEventListener('click', () => input.click());
    input.addEventListener('input', highlight);
    highlight();
  }
  function setColor(input, val) {
    input.value = val;
    const wrap = input.previousElementSibling;
    if (wrap && wrap.classList.contains('swatches')) {
      const cur = val.toLowerCase();
      [...wrap.querySelectorAll('.swatch')].forEach(b => b.classList.toggle('selected', b.dataset.color.toLowerCase() === cur));
      const custom = PALETTE.map(p => p.toLowerCase()).indexOf(cur) < 0;
      wrap.querySelector('.swatch-add').classList.toggle('selected', custom);
    }
  }

  // ---------------- 弹层 ----------------
  function openModal(id) { $(id).classList.add('show'); document.body.classList.add('no-scroll'); }
  function closeModal(id) {
    $(id).classList.remove('show');
    if (!document.querySelector('.modal-overlay.show')) document.body.classList.remove('no-scroll');
  }
  function showRecord() { $('recordOverlay').classList.add('show'); document.body.classList.add('no-scroll'); }
  function hideRecord() { $('recordOverlay').classList.remove('show'); document.body.classList.remove('no-scroll'); }

  // ---------------- Toast ----------------
  let tt;
  function toast(m) {
    const t = $('toast');
    t.textContent = m; t.hidden = false; t.classList.add('show');
    clearTimeout(tt);
    tt = setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.hidden = true, 250); }, 1600);
  }

  // ---------------- 渲染 ----------------
  function render() {
    renderHeader();
    if (view.name === 'record') renderRecord();
    else renderMain();
    $('fab').hidden = view.name === 'record';
    $('homeHint').hidden = view.name !== 'home';
    $('clearAll').hidden = view.name !== 'home';
  }
  function renderHeader() {
    const back = $('backBtn'), title = $('viewTitle'), badge = $('countBadge'), act = $('actionBtn');
    if (view.name === 'home') {
      back.hidden = true; title.textContent = '📝 手记';
      title.style.cursor = ''; title.onclick = null;
      badge.hidden = false; badge.textContent = `${state.records.length} 篇`;
      act.hidden = true;
    } else if (view.name === 'folder') {
      const f = getFolder(view.folderId);
      back.hidden = false; title.textContent = f ? f.name : '文件夹';
      title.style.cursor = ''; title.onclick = null; // 取消“点标题编辑文件夹”
      const c = state.records.filter(r => r.folderId === view.folderId).length;
      badge.hidden = false; badge.textContent = `${c} 篇`;
      // 文件夹页：右上角画笔 = 编辑文件夹（保留该功能）
      act.hidden = false; act.textContent = '✎'; act.onclick = () => openFolderModal(view.folderId);
    } else {
      back.hidden = true; act.hidden = true; badge.hidden = true;
      title.style.cursor = ''; title.onclick = null;
    }
  }
  function renderMain() {
    const v = $('view');
    if (view.name === 'home') {
      if (state.folders.length === 0) {
        v.innerHTML = `<div class="empty">还没有文件夹，点右下角 + 创建第一个，例如「灵感」</div>`;
        return;
      }
      v.innerHTML = state.folders.map(f => {
        const c = state.records.filter(r => r.folderId === f.id).length;
        return `<article class="folder-card" data-folder="${f.id}" style="--fc:${f.color}">
          <span class="folder-dot"></span>
          <div class="folder-main"><div class="folder-name">${escapeHtml(f.name)}</div><div class="folder-sub">${c} 篇记录</div></div>
          <span class="chev">›</span></article>`;
      }).join('');
    } else if (view.name === 'folder') {
      const list = state.records.filter(r => r.folderId === view.folderId).sort((a, b) => b.createdAt - a.createdAt);
      if (list.length === 0) {
        v.innerHTML = `<div class="empty">这个文件夹还没有记录，点 + 写下第一篇</div>`;
        return;
      }
      v.innerHTML = list.map(r => `<article class="rec-card" data-record="${r.id}">
        <span class="tag" style="background:${r.tagColor}">${escapeHtml(r.tagName || '未分类')}</span>
        <div class="rec-preview">${escapeHtml(getFirstSentence(r.content))}</div>
        <div class="rec-date">${formatDate(r.createdAt)}</div></article>`).join('');
    }
  }
  function renderRecord() {
    const isNew = !view.recordId && pendingTag;
    const r = view.recordId ? getRecord(view.recordId) : null;
    if (!r && !isNew) { hideRecord(); view = { name: 'folder', folderId: view.folderId }; render(); return; }
    const tag = $('recTag');
    tag.textContent = (r ? r.tagName : pendingTag.tagName) || '未分类';
    tag.style.background = r ? r.tagColor : pendingTag.tagColor;
    $('recDate').textContent = r ? formatDateTime(r.createdAt) : '正在新建…';
    const editEl = $('recContentEdit');
    editEl.value = r ? r.content : '';
    if (isNew) setTimeout(() => editEl.focus(), 50);   // 新建：直接进入编辑态
    $('recEditTag').hidden = !r;   // 改标签：仅已有记录
    $('recDelete').hidden = !r;    // 删除：仅已有记录
    showRecord();
  }

  // ---------------- 导航 ----------------
  function goBack() {
    if (view.name === 'record') { pendingTag = null; hideRecord(); view = { name: 'folder', folderId: view.folderId }; render(); }
    else if (view.name === 'folder') { view = { name: 'home' }; render(); }
  }

  // ---------------- 文件夹弹层 ----------------
  function openFolderModal(id) {
    editingFolderId = id;
    if (id) {
      const f = getFolder(id);
      $('folderModalTitle').textContent = '编辑文件夹';
      $('folderName').value = f.name;
      setColor($('folderColor'), f.color);
      $('folderDelete').hidden = false;
    } else {
      $('folderModalTitle').textContent = '新建文件夹';
      $('folderName').value = '';
      setColor($('folderColor'), PALETTE[0]);
      $('folderDelete').hidden = true;
    }
    openModal('folderModal');
    setTimeout(() => $('folderName').focus(), 50);
  }
  async function saveFolder() {
    const name = $('folderName').value.trim();
    if (!name) { toast('给文件夹起个名字'); return; }
    const color = $('folderColor').value;
    if (editingFolderId) Store.updateFolder(editingFolderId, { name, color });
    else Store.addFolder({ id: genId(), name, color });
    closeModal('folderModal'); render(); toast('已保存');
  }
  async function deleteFolder() {
    if (!editingFolderId) return;
    if (confirm('删除该文件夹会同时删除其中的所有记录，确定？')) {
      Store.deleteFolder(editingFolderId);
      closeModal('folderModal'); view = { name: 'home' }; render(); toast('文件夹已删除');
    }
  }

  // ---------------- 标签弹层 ----------------
  // 已有记录：更改标签
  function openTagModal() {
    const r = getRecord(view.recordId); if (!r) return;
    $('tagModalTitle').textContent = '更改标签';
    $('tagSave').textContent = '保存';
    $('tagNameInput').value = r.tagName || '';
    setColor($('tagColorInput'), r.tagColor);
    editingRecordId = view.recordId;
    pendingTag = null;
    openModal('tagModal');
  }
  // 新建记录：先选标签（不可写内容），确认后转入全屏写内容
  function openNewRecordTag() {
    $('tagModalTitle').textContent = '选择标签';
    $('tagSave').textContent = '下一步 →';
    $('tagNameInput').value = '';
    setColor($('tagColorInput'), PALETTE[0]);
    editingRecordId = null;
    pendingTag = { tagName: '', tagColor: PALETTE[0] };
    openModal('tagModal');
    setTimeout(() => $('tagNameInput').focus(), 50);
  }
  async function saveTag() {
    if (editingRecordId) {
      const r = getRecord(editingRecordId); if (!r) return;
      Store.updateRecord(editingRecordId, { tagName: $('tagNameInput').value.trim() || '未分类', tagColor: $('tagColorInput').value });
      closeModal('tagModal'); renderRecord(); toast('标签已更新');
    } else {
      // 选完标签 → 直接进入记录（编辑）界面开始写内容
      pendingTag = { tagName: $('tagNameInput').value.trim() || '未分类', tagColor: $('tagColorInput').value };
      closeModal('tagModal');
      view = { name: 'record', folderId: view.folderId, recordId: null };
      renderRecord(); toast('开始记录…');
    }
  }
  async function deleteRecord() {
    if (confirm('确定删除这条记录？')) {
      Store.deleteRecord(view.recordId);
      hideRecord(); view = { name: 'folder', folderId: view.folderId }; render(); toast('已删除');
    }
  }

  // ---------------- 记录即编辑：返回时保存 ----------------
  function commitContent() {
    const text = $('recContentEdit').value;
    if (pendingTag && !view.recordId) {
      // 新建记录：返回时才真正写入；空内容返回 false（由调用方放弃）
      if (!text.trim()) return false;
      const nr = { id: genId(), folderId: view.folderId, content: text, tagName: pendingTag.tagName || '未分类', tagColor: pendingTag.tagColor, createdAt: Date.now() };
      Store.addRecord(nr);
      pendingTag = null; view = { name: 'record', folderId: view.folderId, recordId: nr.id };
      renderRecord(); toast('已保存 ✓');
      return true;
    } else if (view.recordId) {
      if (text.trim()) { Store.updateRecord(view.recordId, { content: text }); toast('内容已更新'); }
      else { toast('内容为空，未保存'); }
      renderRecord();
      return true;
    }
    return false;
  }

  // ---------------- 清空 ----------------
  async function clearAll() {
    if (state.folders.length === 0 && state.records.length === 0) { toast('暂无数据'); return; }
    if (confirm('确定清除全部文件夹和记录？数据将永久删除（仅存在于本浏览器）。')) {
      Store.clearAll(); view = { name: 'home' }; render(); toast('已清除');
    }
  }

  // ---------------- 事件 ----------------
  function bindEvents() {
    $('backBtn').addEventListener('click', goBack);
    $('fab').addEventListener('click', () => {
      if (view.name === 'home') openFolderModal(null);
      else if (view.name === 'folder') openNewRecordTag();
    });
    $('folderSave').addEventListener('click', saveFolder);
    $('folderDelete').addEventListener('click', deleteFolder);
    $('tagSave').addEventListener('click', saveTag);
    $('recEditTag').addEventListener('click', openTagModal);
    $('recDelete').addEventListener('click', deleteRecord);
    $('recClose').addEventListener('click', () => {
      const ok = commitContent();              // 返回即保存
      if (pendingTag && !ok) pendingTag = null; // 新建且内容为空：放弃
      hideRecord(); view = { name: 'folder', folderId: view.folderId }; render();
    });
    $('clearAll').addEventListener('click', clearAll);

    $('view').addEventListener('click', e => {
      const fc = e.target.closest('.folder-card');
      if (fc) { view = { name: 'folder', folderId: fc.dataset.folder }; render(); return; }
      const rc = e.target.closest('.rec-card');
      if (rc) { pendingTag = null; view = { name: 'record', folderId: view.folderId, recordId: rc.dataset.record }; render(); }
    });

    document.addEventListener('click', e => {
      const cb = e.target.closest('[data-close]');
      if (cb) { closeModal(cb.dataset.close); return; }
      const ov = e.target.closest('.modal-overlay');
      if (ov && e.target === ov) closeModal(ov.id);
    });
  }

  // ---------------- 初始化 ----------------
  (async function init() {
    setupColorPicker($('folderColor'));
    setupColorPicker($('tagColorInput'));
    bindEvents();
    Store.load();
    render();
  })();
})();

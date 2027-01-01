// ★ここにGASのウェブアプリURLを貼り付けてください
const GAS_URL = 'https://script.google.com/macros/s/AKfycbxYEGHtV1LiFJuvbQfRjMKThOBkP_36DAtAGIvKuSf9vHXBG9MXUoURz3glOYIgwlTZ/exec';

let adminPassword = '';
let resizedBase64 = '';
let editingId = null;
const VIEWER_BASE_URL = window.location.href.replace(/register\.html.*$/, 'index.html');

function switchTab(tabName) {
  document.getElementById('tabCreate').style.display = (tabName === 'create') ? 'block' : 'none';
  document.getElementById('tabList').style.display = (tabName === 'list') ? 'block' : 'none';
  document.getElementById('tabBtnCreate').classList.toggle('active', tabName === 'create');
  document.getElementById('tabBtnList').classList.toggle('active', tabName === 'list');
  if (tabName === 'list') loadItemList();
}

async function loginAdmin() {
  const pass = document.getElementById('adminPassInput').value;
  if (!pass) return;
  document.getElementById('loginError').textContent = '確認中...';

  try {
    const res = await fetch(GAS_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'verifyAdmin', password: pass })
    });
    const data = await res.json();
    if (data.success) {
      adminPassword = pass;
      document.getElementById('loginBox').style.display = 'none';
      document.getElementById('mainBox').style.display = 'block';
    } else {
      document.getElementById('loginError').textContent = 'パスワードが違います';
    }
  } catch (e) {
    document.getElementById('loginError').textContent = '通信エラーが発生しました';
  }
}

const dropZone = document.getElementById('dropZone');
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.style.borderColor = '#2563eb'; });
dropZone.addEventListener('dragleave', () => { dropZone.style.borderColor = '#9ca3af'; });
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.style.borderColor = '#9ca3af';
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});
window.addEventListener('paste', e => {
  for (let item of e.clipboardData.items) {
    if (item.type.indexOf('image') !== -1) handleFile(item.getAsFile());
  }
});

function handleFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const MAX_SIZE = 1200;
      let w = img.width, h = img.height;
      if (w > MAX_SIZE || h > MAX_SIZE) {
        if (w > h) { h = Math.round(h * MAX_SIZE / w); w = MAX_SIZE; }
        else { w = Math.round(w * MAX_SIZE / h); h = MAX_SIZE; }
      }
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      resizedBase64 = canvas.toDataURL('image/jpeg', 0.8);
      const preview = document.getElementById('previewImg');
      preview.src = resizedBase64;
      preview.style.display = 'inline-block';
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function submitData() {
  const message = document.getElementById('messageInput').value;
  if (!message && !resizedBase64 && !editingId) {
    alert('写真またはメッセージを入力してください');
    return;
  }

  const btn = document.getElementById('submitBtn');
  btn.disabled = true;
  btn.textContent = '送信中...';

  const payload = {
    action: editingId ? 'update' : 'register',
    password: adminPassword,
    id: editingId,
    message: message,
    imageBase64: resizedBase64
  };

  try {
    const res = await fetch(GAS_URL, { method: 'POST', body: JSON.stringify(payload) });
    const data = await res.json();
    if (data.success) {
      generateQR(data.id);
      cancelEdit();
    } else {
      alert('エラー: ' + data.message);
    }
  } catch (e) {
    alert('通信エラーが発生しました');
  } finally {
    btn.disabled = false;
    btn.textContent = editingId ? '内容を変更して保存' : '登録してQRコードを作成';
  }
}

function generateQR(id) {
  switchTab('create');
  const targetUrl = `${VIEWER_BASE_URL}?id=${id}`;
  const qrContainer = document.getElementById('qrcode');
  qrContainer.innerHTML = '';
  new QRCode(qrContainer, { text: targetUrl, width: 200, height: 200, correctLevel: QRCode.CorrectLevel.M });
  document.getElementById('shareUrlText').textContent = targetUrl;
  document.getElementById('qrResult').style.display = 'block';
}

async function copyQrImage() {
  const canvas = document.querySelector('#qrcode canvas');
  if (!canvas) return;
  try {
    canvas.toBlob(async blob => {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      alert('QR画像をコピーしました！そのまま貼り付けできます。');
    });
  } catch (e) {
    alert('直接コピー非対応のブラウザのため「ダウンロード」をご利用ください。');
  }
}

function downloadQrImage() {
  const canvas = document.querySelector('#qrcode canvas');
  if (!canvas) return;
  const link = document.createElement('a');
  link.download = `qrcode_${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

async function loadItemList() {
  const listEl = document.getElementById('itemList');
  listEl.innerHTML = '読み込み中...';
  try {
    const res = await fetch(GAS_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'list', password: adminPassword })
    });
    const data = await res.json();
    if (!data.success || data.items.length === 0) {
      listEl.innerHTML = '登録データはまだありません。';
      return;
    }
    listEl.innerHTML = data.items.map(item => `
      <div class="item-row">
        <div class="item-info">
          <div class="item-msg">${escapeHtml(item.message || '（画像のみ）')}</div>
          <div class="item-meta">ID: ${item.id} | ${item.updatedAt} ${item.hasImage ? '📷' : ''}</div>
        </div>
        <button class="btn btn-outline btn-sm" onclick="generateQR('${item.id}')">QR</button>
        <button class="btn btn-primary btn-sm" onclick="startEdit('${item.id}', '${encodeURIComponent(item.message || '')}')">編集</button>
      </div>
    `).join('');
  } catch (e) {
    listEl.innerHTML = '一覧の取得に失敗しました';
  }
}

function startEdit(id, encodedMsg) {
  switchTab('create');
  editingId = id;
  resizedBase64 = '';
  document.getElementById('qrResult').style.display = 'none';
  document.getElementById('previewImg').style.display = 'none';
  document.getElementById('messageInput').value = decodeURIComponent(encodedMsg);
  document.getElementById('editingIdDisplay').textContent = id;
  document.getElementById('editBadge').style.display = 'flex';
  document.getElementById('submitBtn').textContent = '内容を変更して保存（QRはそのまま）';
}

function cancelEdit() {
  editingId = null;
  resizedBase64 = '';
  document.getElementById('messageInput').value = '';
  document.getElementById('previewImg').style.display = 'none';
  document.getElementById('fileInput').value = '';
  document.getElementById('editBadge').style.display = 'none';
  document.getElementById('submitBtn').textContent = '登録してQRコードを作成';
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '\x27' }[m]));
}







// --- 状態管理・定数 ---
let MAX_STUDENTS = parseInt(localStorage.getItem('class_size'), 10) || 35;
let hwOptions = JSON.parse(localStorage.getItem('hw_options')) || ["音読", "漢字", "計算", "その他"];
let students = []; // { id: number, name: string, submitted: boolean, time: string | null }
let html5QrCode;
let lastScannedId = null;

// 音声設定 (7音階 × 5音色 = 35パターン)
const NOTES = [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88]; // C4, D4, E4, F4, G4, A4, B4
const WAVEFORMS = ['sine', 'square', 'sawtooth', 'triangle', 'sine2']; // 5番目は1オクターブ高いsine
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

// --- 初期化 ---
document.addEventListener('DOMContentLoaded', () => {
  loadStudents();
  renderHwOptions();
  renderRoster();
  renderSettings();
  initDate();
  initScanner();
  setupEventListeners();
});

// プルダウンの初期化
function renderHwOptions() {
  const select = document.getElementById('homeworkName');
  select.innerHTML = '';
  hwOptions.forEach(opt => {
    const option = document.createElement('option');
    option.value = opt;
    option.textContent = opt;
    select.appendChild(option);
  });
  handleHwSelectChange();
}

function handleHwSelectChange() {
  const select = document.getElementById('homeworkName');
  const otherInput = document.getElementById('homeworkNameOther');
  if (select.value === 'その他') {
    otherInput.style.display = 'block';
  } else {
    otherInput.style.display = 'none';
  }
}

// 日付の初期化
function initDate() {
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('submitDate').value = today;
}

// 児童データのロード (LocalStorage)
function loadStudents() {
  const saved = localStorage.getItem('qr_roster');
  if (saved) {
    students = JSON.parse(saved);
    // 未提出にリセット
    students.forEach(s => {
      s.submitted = false;
      s.time = null;
    });
    // 初回ダミーデータ生成（多めに生成しておく）
    students = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      name: `児童${i + 1}`,
      submitted: false,
      time: null
    }));
    saveStudents();
  } else {
    // 万が一データが足りない場合の補完
    if (students.length < 100) {
      for (let i = students.length; i < 100; i++) {
        students.push({
          id: i + 1,
          name: `児童${i + 1}`,
          submitted: false,
          time: null
        });
      }
    }
  }
}

function saveStudents() {
  // 提出状態をリセットしたものを保存
  const toSave = students.map(s => ({ id: s.id, name: s.name, submitted: false, time: null }));
  localStorage.setItem('qr_roster', JSON.stringify(toSave));
}

// --- UI レンダリング ---
function renderRoster() {
  const grid = document.getElementById('rosterGrid');
  grid.innerHTML = '';
  
  // CSS Gridの行数を動的計算
  const rows = Math.ceil(MAX_STUDENTS / 3);
  grid.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  
  // 常に3の倍数になるようにマスを作成
  const totalCells = rows * 3;
  for (let i = 0; i < totalCells; i++) {
    const s = students[i];
    const card = document.createElement('div');
    if (i < MAX_STUDENTS && s) {
      card.className = `student-card ${s.submitted ? 'submitted' : ''}`;
      card.id = `student-card-${s.id}`;
      card.innerHTML = `
        <span class="student-number">${s.id}</span>
        <span class="student-name" title="${s.name}">${s.name}</span>
      `;
      // クリックでもチェックできるように追加
      card.addEventListener('click', () => processSubmission(s.id));
    } else {
      card.className = 'student-card empty';
      card.style.visibility = 'hidden';
    }
    grid.appendChild(card);
  }
}

// --- カメラ・QRスキャナー処理 ---
async function initScanner() {
  try {
    const devices = await Html5Qrcode.getCameras();
    const select = document.getElementById('cameraSelect');
    select.innerHTML = '';
    if (devices && devices.length) {
      devices.forEach(device => {
        const option = document.createElement('option');
        option.value = device.id;
        option.text = device.label || `Camera ${device.id}`;
        select.appendChild(option);
      });
      // 最初のカメラで開始
      startScanner(devices[0].id);

      select.addEventListener('change', (e) => {
        startScanner(e.target.value);
      });
    } else {
      select.innerHTML = '<option>カメラが見つかりません</option>';
    }
  } catch (err) {
    console.error('Camera initialization failed:', err);
    document.getElementById('cameraSelect').innerHTML = '<option>カメラアクセスエラー</option>';
  }
}

function startScanner(cameraId) {
  if (html5QrCode) {
    html5QrCode.stop().then(() => {
      runScanner(cameraId);
    }).catch(err => {
      console.error(err);
      runScanner(cameraId);
    });
  } else {
    html5QrCode = new Html5Qrcode("reader");
    runScanner(cameraId);
  }
}

function runScanner(cameraId) {
  html5QrCode.start(
    cameraId, 
    { fps: 10 },
    (decodedText) => {
      handleQrCode(decodedText);
    },
    (err) => { /* 無視 (継続的スキャンエラー) */ }
  ).catch(err => console.error("Scanner error:", err));
}

// QRコード読み取り時の処理
function handleQrCode(text) {
  // textフォーマット例: "student:1"
  if (text.startsWith('student:')) {
    const id = parseInt(text.split(':')[1], 10);
    if (id >= 1 && id <= MAX_STUDENTS) {
      if (lastScannedId === id) return; // 重複防止
      lastScannedId = id;
      processSubmission(id);
    }
  }
}

// 共通のチェック処理 (QR & クリック)
function processSubmission(id) {
  const student = students.find(s => s.id === id);
  if (student && !student.submitted) {
    student.submitted = true;
    const now = new Date();
    student.time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    
    // UI更新
    const card = document.getElementById(`student-card-${id}`);
    if (card) {
      card.classList.add('submitted');
    }
    
    // 音を鳴らす
    playSoundForStudent(id);
  }
}

// 連続読み取りリセット
document.getElementById('resetScanBtn').addEventListener('click', () => {
  lastScannedId = null;
});

// --- 個別音生成ロジック (Web Audio API) ---
function playSoundForStudent(id) {
  // id: 1〜35
  const index = id - 1;
  const noteIndex = index % 7;
  const waveIndex = Math.floor(index / 7);

  const freq = NOTES[noteIndex];
  let waveform = WAVEFORMS[waveIndex];
  let multiplier = 1;

  if (waveform === 'sine2') {
    waveform = 'sine';
    multiplier = 2; // 1オクターブ上
  }

  const osc = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();

  osc.type = waveform;
  osc.frequency.setValueAtTime(freq * multiplier, audioCtx.currentTime);

  // エンベロープ（音の立ち上がりと減衰）
  gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
  gainNode.gain.linearRampToValueAtTime(0.5, audioCtx.currentTime + 0.05); // Attack
  gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5); // Decay

  osc.connect(gainNode);
  gainNode.connect(audioCtx.destination);

  osc.start();
  osc.stop(audioCtx.currentTime + 0.5);
}

// --- CSV エクスポート ---
document.getElementById('exportCsvBtn').addEventListener('click', () => {
  const hwSelect = document.getElementById('homeworkName').value;
  let hwName = hwSelect;
  if (hwSelect === 'その他') {
    hwName = document.getElementById('homeworkNameOther').value || 'その他';
  }
  const submitDate = document.getElementById('submitDate').value || '日付未定';

  let csv = '児童番号,児童名,提出状態,提出時刻,提出物名,日付\n';
  for (let i = 0; i < MAX_STUDENTS; i++) {
    const s = students[i];
    if (s) {
      const status = s.submitted ? '〇' : '×';
      const time = s.time || '-';
      csv += `${s.id},${s.name},${status},${time},${hwName},${submitDate}\n`;
    }
  }

  const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csv], { type: 'text/csv;charset=utf-8;' }); // BOM for Excel
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `宿題提出_${submitDate}.csv`);
  link.click();
});

// --- 設定・モーダル処理 ---
const modal = document.getElementById('settingsModal');
document.getElementById('settingsBtn').addEventListener('click', () => {
  modal.classList.add('active');
  renderSettings();
});
document.getElementById('closeModalBtn').addEventListener('click', () => {
  modal.classList.remove('active');
});

function renderSettings() {
  document.getElementById('classSizeInput').value = MAX_STUDENTS;
  document.getElementById('hwOptionsInput').value = hwOptions.join(',');

  const namesList = document.getElementById('namesList');
  const qrList = document.getElementById('qrList');
  namesList.innerHTML = '';
  qrList.innerHTML = '';

  for (let i = 0; i < MAX_STUDENTS; i++) {
    const s = students[i];
    if (!s) continue;
    // 名前入力欄
    const row = document.createElement('div');
    row.className = 'name-input-row';
    row.innerHTML = `
      <span>${s.id}.</span>
      <input type="text" id="edit-name-${s.id}" value="${s.name}" />
    `;
    namesList.appendChild(row);

    // QRコードプレビュー
    const qrItem = document.createElement('div');
    qrItem.className = 'qr-item';
    qrItem.innerHTML = `<div id="qr-canvas-${s.id}"></div><p>${s.name}</p>`;
    qrList.appendChild(qrItem);
    
    // QRコード描画 (ライブラリの書き方)
    setTimeout(() => {
      const container = document.getElementById(`qr-canvas-${s.id}`);
      if(container) {
        QRCode.toCanvas(`student:${s.id}`, { width: 90, margin: 2 }, function (err, canvas) {
          if (err) console.error(err);
          else container.appendChild(canvas);
        });
      }
    }, 10);
  }
}

document.getElementById('saveNamesBtn').addEventListener('click', () => {
  // 全体設定の保存
  const newSize = parseInt(document.getElementById('classSizeInput').value, 10);
  if (newSize > 0 && newSize <= 100) {
    MAX_STUDENTS = newSize;
    localStorage.setItem('class_size', MAX_STUDENTS);
  }

  const newHwStr = document.getElementById('hwOptionsInput').value;
  if (newHwStr) {
    hwOptions = newHwStr.split(',').map(str => str.trim()).filter(str => str);
    localStorage.setItem('hw_options', JSON.stringify(hwOptions));
    renderHwOptions();
  }

  // 児童名の保存
  for (let i = 0; i < MAX_STUDENTS; i++) {
    const s = students[i];
    if (s) {
      const input = document.getElementById(`edit-name-${s.id}`);
      if (input) {
        s.name = input.value;
      }
    }
  }
  saveStudents();
  renderRoster();
  renderSettings();
  alert('保存しました');
});

document.getElementById('printQrBtn').addEventListener('click', () => {
  window.print();
});

function setupEventListeners() {
  document.getElementById('homeworkName').addEventListener('change', handleHwSelectChange);
  
  // モーダル外クリックで閉じる
  window.addEventListener('click', (e) => {
    if (e.target === modal) {
      modal.classList.remove('active');
    }
  });
}

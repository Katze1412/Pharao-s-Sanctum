/* ============================================================
   Kartenscanner
   Reihenfolge: 1) Kartencode (8 Ziffern unten links) -> exakte Karte über die ID
                2) Titelzeile oben -> Namenssuche mit Ähnlichkeits-Ranking
                3) ganzes Foto als letzte Möglichkeit
   Danach: Set-Dropdown (füllt Set-Kürzel, Kartennummer, Rarität)
   ============================================================ */
let scanErrorMsg = '';

function renderScanForm(){
  let preview = '';
  if(scanImagePreview){
    preview = '<img class="scan-preview" src="' + scanImagePreview + '">';
  }

  let status = '';
  if(scanBusy){
    status = '<div class="scan-status">' + escapeHtml(scanProgress || 'Karte wird gelesen…') + '</div>';
  } else if(scanErrorMsg){
    status = '<div class="scan-status">' + escapeHtml(scanErrorMsg) + '</div>';
  } else if(scanResult){
    status = '<div class="scan-status">' + (scanResult.via === 'code'
      ? 'Erkannt über den Kartencode ' + escapeHtml(scanResult.passcode) + ': ' + escapeHtml(scanResult.name)
      : 'Erkannt über den Namen: ' + escapeHtml(scanResult.name)) + '</div>';
  } else if(scanCandidates.length > 0){
    status = '<div class="scan-status">' + (scanCandidates.length > 1 ? 'Mehrere mögliche Treffer — bitte auswählen:' : 'Möglicher Treffer — bitte bestätigen:') + '</div>';
  } else if(scanAttempted){
    status = '<div class="scan-status">Keine passende Karte gefunden. Bitte manuell eintragen oder ein schärferes Foto versuchen.</div>';
  }

  let candidateList = '';
  if(scanCandidates.length > 0 && !scanResult){
    candidateList = '<div class="scan-candidates">' + scanCandidates.map(function(c, idx){
      return '<button type="button" class="scan-candidate-btn" data-candidate="' + idx + '">' + escapeHtml(c.name) + '</button>';
    }).join('') + '</div>';
  }

  let confirmForm = '';
  if(scanResult){
    let setPick = '';
    if(scanResult.sets && scanResult.sets.length){
      const opts = '<option value="">– Set wählen –</option>' + scanResult.sets.map(function(o, i){
        const label = o.setName + ' · ' + o.enCode + (o.rarity ? ' · ' + o.rarity : '');
        return '<option value="' + i + '"' + (scanResult.selected === i ? ' selected' : '') + '>' + escapeHtml(label) + '</option>';
      }).join('');
      const langs = YGO_LANGS.map(function(l){
        return '<option value="' + l + '"' + (scanResult.lang === l ? ' selected' : '') + '>' + l + '</option>';
      }).join('');
      setPick = '<div class="field"><label>Set wählen (füllt Set-Kürzel, Nummer und Rarität)</label>' +
        '<div style="display:flex;gap:8px;">' +
          '<select id="s-setpick" style="flex:1;min-width:0;">' + opts + '</select>' +
          '<select id="s-setlang" style="width:84px;" aria-label="Sprache der Karte">' + langs + '</select>' +
        '</div></div>';
    }
    confirmForm = '' +
    '<div class="field"><label>Kartenname</label><input id="s-name" type="text" value="' + escapeAttr(scanResult.name) + '"></div>' +
    setPick +
    '<div class="field-row">' +
      '<div class="field"><label>Set-Kürzel</label><input id="s-setcode" type="text" class="mono" value="' + escapeAttr(scanResult.setCode || '') + '" placeholder="z. B. PHHY"></div>' +
      '<div class="field"><label>Kartennummer</label><input id="s-cardnumber" type="text" class="mono" value="' + escapeAttr(scanResult.cardNumber || '') + '" placeholder="z. B. DE043"></div>' +
    '</div>' +
    '<div class="field"><label>Rarität</label><input id="s-rarity" type="text" value="' + escapeAttr(scanResult.rarity || '') + '" placeholder="aus dem Set oder von der Karte"></div>' +
    '<button class="btn btn-primary" id="btn-scan-confirm" type="button">Übernehmen & weiter ausfüllen</button>';
  }

  return '' +
  '<div class="scan-drop" id="scan-drop">' +
    (preview || 'Foto einer Karte aufnehmen oder auswählen') +
    '<input type="file" id="scan-input" accept="image/*" capture="environment" style="display:none">' +
  '</div>' +
  '<div class="hint">Der Scanner liest zuerst den Kartencode unten links (am genauesten), danach den Namen oben. Am besten die Karte gerade und fast formatfüllend fotografieren, scharf und ohne Spiegelung. Beim ersten Mal lädt die Texterkennung einmalig Sprachdaten (Internet nötig).</div>' +
  status +
  candidateList +
  confirmForm;
}

function makeScanResult(card, via){
  return {
    name: card.name || '',
    archetype: card.archetype || '',
    passcode: card.id ? String(card.id) : '',
    card: card,
    sets: ygoBuildSetOptions(card),
    lang: 'DE',
    selected: -1,
    setCode: '',
    cardNumber: '',
    rarity: '',
    via: via
  };
}

function attachScanListeners(){
  const drop = document.getElementById('scan-drop');
  const input = document.getElementById('scan-input');
  drop.onclick = function(){ input.click(); };
  input.onchange = function(){
    const file = input.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = async function(){
      scanImagePreview = reader.result;
      scanBusy = true;
      scanResult = null;
      scanCandidates = [];
      scanAttempted = false;
      scanErrorMsg = '';
      scanProgress = 'Karte wird gelesen…';
      renderModal();
      await runCardScan(reader.result);
      scanBusy = false;
      scanAttempted = true;
      renderModal();
    };
    reader.readAsDataURL(file);
  };
  document.querySelectorAll('[data-candidate]').forEach(function(el){
    el.onclick = function(){
      const idx = parseInt(el.getAttribute('data-candidate'), 10);
      const chosen = scanCandidates[idx];
      if(chosen){
        scanResult = makeScanResult(chosen, 'name');
        renderModal();
      }
    };
  });

  // Set-Dropdown: füllt die Felder direkt (kein Neuaufbau, damit Eingaben erhalten bleiben)
  function applyScanSet(idx){
    const o = scanResult && scanResult.sets[idx];
    if(!o) return;
    scanResult.selected = idx;
    scanResult.setCode = o.setCode;
    scanResult.cardNumber = o.raw ? o.number : (scanResult.lang + o.number);
    scanResult.rarity = ygoMapRarity(o.rarity) || '';
    document.getElementById('s-setcode').value = scanResult.setCode;
    document.getElementById('s-cardnumber').value = scanResult.cardNumber;
    document.getElementById('s-rarity').value = scanResult.rarity;
  }
  const pick = document.getElementById('s-setpick');
  if(pick){
    pick.onchange = function(){
      if(pick.value === ''){ scanResult.selected = -1; return; }
      applyScanSet(parseInt(pick.value, 10));
    };
  }
  const lang = document.getElementById('s-setlang');
  if(lang){
    lang.onchange = function(){
      scanResult.lang = lang.value;
      if(scanResult.selected >= 0) applyScanSet(scanResult.selected);
    };
  }

  const confirmBtn = document.getElementById('btn-scan-confirm');
  if(confirmBtn){
    confirmBtn.onclick = function(){
      draft = Object.assign(emptyDraft(), {
        name: document.getElementById('s-name').value,
        passcode: scanResult ? scanResult.passcode : '',
        setCode: document.getElementById('s-setcode').value,
        cardNumber: document.getElementById('s-cardnumber').value,
        rarity: document.getElementById('s-rarity').value,
        archetype: (scanResult && scanResult.archetype) ? scanResult.archetype : ''
      });
      // Set-Auswahl auch im Formular anbieten
      setPickerData = (scanResult && scanResult.sets && scanResult.sets.length)
        ? { sets: scanResult.sets, lang: scanResult.lang, selected: scanResult.selected }
        : null;
      modalTab = 'manuell';
      renderModal();
    };
  }
}

/* ---------- Bildaufbereitung ---------- */
function scanLoadImage(dataUrl){
  return new Promise(function(resolve, reject){
    const im = new Image();
    im.onload = function(){ resolve(im); };
    im.onerror = function(){ reject(new Error('Bild konnte nicht gelesen werden')); };
    im.src = dataUrl;
  });
}

// Schneidet einen Bereich aus (Anteile 0..1), skaliert hoch und spreizt den Kontrast (Graustufen)
function scanCropCanvas(img, box, targetW){
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const sx = Math.max(0, Math.round(box.x * W)), sy = Math.max(0, Math.round(box.y * H));
  const sw = Math.max(8, Math.min(W - sx, Math.round(box.w * W))), sh = Math.max(8, Math.min(H - sy, Math.round(box.h * H)));
  const scale = Math.max(1, Math.min(3, (targetW || 1400) / sw));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale);
  c.height = Math.round(sh * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const px = d.data, n = px.length / 4;
  const gray = new Uint8ClampedArray(n);
  const hist = new Uint32Array(256);
  for(let i = 0; i < n; i++){
    const g = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) | 0;
    gray[i] = g; hist[g]++;
  }
  let lo = 0, hi = 255, acc = 0;
  for(let v = 0; v < 256; v++){ acc += hist[v]; if(acc >= n * 0.01){ lo = v; break; } }
  acc = 0;
  for(let v = 255; v >= 0; v--){ acc += hist[v]; if(acc >= n * 0.01){ hi = v; break; } }
  const span = Math.max(1, hi - lo);
  for(let i = 0; i < n; i++){
    const v = Math.max(0, Math.min(255, ((gray[i] - lo) * 255 / span) | 0));
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v;
    px[i * 4 + 3] = 255;
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

/* ---------- Texterkennung (Tesseract-Arbeiter, pro Scan neu, danach freigegeben) ---------- */
let scanWorkers = {};

function scanSetStatus(msg){
  scanProgress = msg;
  const el = document.querySelector('.scan-status');
  if(el) el.textContent = msg;
}

async function scanGetWorker(kind){
  if(typeof Tesseract === 'undefined') throw new Error('Texterkennung nicht geladen (Internet nötig).');
  if(!scanWorkers[kind]){
    scanWorkers[kind] = (async function(){
      const langs = (kind === 'digits') ? 'eng' : 'eng+deu';
      const w = await Tesseract.createWorker(langs, 1, {});
      if(kind === 'digits') await w.setParameters({ tessedit_char_whitelist: '0123456789' });
      return w;
    })();
  }
  return scanWorkers[kind];
}

async function scanRecognize(kind, canvas, psm){
  const w = await scanGetWorker(kind);
  await w.setParameters({ tessedit_pageseg_mode: String(psm) });
  const r = await w.recognize(canvas);
  return (r && r.data && r.data.text) ? r.data.text : '';
}

async function scanTerminateWorkers(){
  const list = Object.keys(scanWorkers).map(function(k){ return scanWorkers[k]; });
  scanWorkers = {};
  for(let i = 0; i < list.length; i++){
    try { const w = await list[i]; await w.terminate(); } catch(e){}
  }
}

/* ---------- 1) Kartencode ---------- */
const SCAN_CODE_BOXES = [
  { x: 0.02, y: 0.905, w: 0.50, h: 0.075, psm: 7 },
  { x: 0.00, y: 0.880, w: 0.62, h: 0.120, psm: 6 },
  { x: 0.00, y: 0.840, w: 0.70, h: 0.160, psm: 11 }
];

// Ziffernfolgen aus dem erkannten Text; bevorzugt 8-stellig, dann 7-stellig, dann andere
function scanExtractCodes(text){
  const t = String(text || '').replace(/(\d)[ .,\-]+(?=\d)/g, '$1');
  const found = t.match(/\d{5,10}/g) || [];
  const seen = {};
  const list = found.filter(function(s){ if(seen[s]) return false; seen[s] = true; return true; });
  const rank = function(s){ return s.length === 8 ? 0 : (s.length === 7 ? 1 : 2); };
  list.sort(function(a, b){ return rank(a) - rank(b); });
  return list.slice(0, 4);
}

async function scanTryPasscode(img){
  for(let i = 0; i < SCAN_CODE_BOXES.length; i++){
    const b = SCAN_CODE_BOXES[i];
    scanSetStatus('Kartencode wird gelesen… (' + (i + 1) + '/' + SCAN_CODE_BOXES.length + ')');
    const canvas = scanCropCanvas(img, b, 1400);
    const text = await scanRecognize('digits', canvas, b.psm);
    const codes = scanExtractCodes(text);
    for(let j = 0; j < codes.length; j++){
      scanSetStatus('Prüfe Kartencode ' + codes[j] + '…');
      const card = await fetchYgoCardById(codes[j]);
      if(card) return card;
    }
  }
  return null;
}

/* ---------- 2) Titelzeile ---------- */
const SCAN_TITLE_BOXES = [
  { x: 0.03, y: 0.02, w: 0.78, h: 0.12, psm: 7 },
  { x: 0.00, y: 0.00, w: 1.00, h: 0.20, psm: 6 }
];

function scanNormalize(s){
  return String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}

function scanLevenshtein(a, b){
  if(a === b) return 0;
  if(!a.length) return b.length;
  if(!b.length) return a.length;
  let prev = new Array(b.length + 1), cur = new Array(b.length + 1);
  for(let j = 0; j <= b.length; j++) prev[j] = j;
  for(let i = 1; i <= a.length; i++){
    cur[0] = i;
    for(let j = 1; j <= b.length; j++){
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev; prev = cur; cur = tmp;
  }
  return prev[b.length];
}

function scanSimilarity(a, b){
  const x = scanNormalize(a), y = scanNormalize(b);
  if(!x.length || !y.length) return 0;
  return 1 - scanLevenshtein(x, y) / Math.max(x.length, y.length);
}

function scanCleanTitle(t){
  const lines = String(t || '').split(/\r?\n/).map(function(l){
    let s = l.replace(/[^\p{L}\p{N}\s\-'!.,:&"]/gu, ' ').replace(/\s+/g, ' ').trim();
    // einzelne Zeichen am Rand (Symbole, Attribut-Icon) entfernen
    s = s.replace(/^(\S\s)+/, function(m){ return /\d/.test(m) ? m : ''; }).replace(/(\s\S)+$/, function(m){ return /\d/.test(m) ? m : ''; });
    return s.trim();
  }).filter(function(l){ return l.length >= 3; });
  if(!lines.length) return '';
  if(lines.length > 1 && lines[0].length < 5) return lines.slice(0, 2).sort(function(a, b){ return b.length - a.length; })[0];
  return lines[0];
}

async function scanApi(url){
  try{
    const res = await fetch(url);
    const data = JSON.parse(await res.text());
    return (data && Array.isArray(data.data)) ? data.data : [];
  } catch(e){
    return [];
  }
}

// Sucht Karten zum erkannten Titel und sortiert nach Ähnlichkeit. Gibt {list:[{card,score}], exact:bool} zurück.
async function scanFindByTitle(text){
  const clean = scanCleanTitle(text);
  if(clean.length < 3) return { list: [], exact: false };
  const base = 'https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=';
  const pool = {};
  let exact = false;
  async function add(q){
    let n = (await scanApi(base + encodeURIComponent(q) + '&language=de'));
    if(!n.length) n = await scanApi(base + encodeURIComponent(q));
    n.forEach(function(c){ if(c && c.id && !pool[c.id]) pool[c.id] = c; });
    return n.length;
  }
  // a) ganzer Text
  if(await add(clean)) exact = true;
  // b) sonst: längste Wörter einzeln (verzeiht einzelne Lesefehler in den anderen Wörtern)
  if(Object.keys(pool).length === 0){
    const words = clean.split(/[\s\-:,.!&"]+/).filter(function(w){ return w.length >= 4; })
      .sort(function(a, b){ return b.length - a.length; }).slice(0, 3);
    for(let i = 0; i < words.length; i++) await add(words[i]);
    // c) Anfang und Ende des längsten Wortes (verzeiht Fehler in der Mitte)
    if(Object.keys(pool).length === 0 && words.length && words[0].length >= 9){
      await add(words[0].slice(0, 6));
      await add(words[0].slice(-6));
    }
  }
  const list = Object.keys(pool).map(function(id){
    return { card: pool[id], score: scanSimilarity(clean, pool[id].name) };
  }).sort(function(a, b){ return b.score - a.score; }).slice(0, 8);
  return { list: list, exact: exact };
}

// Entscheidet, ob der beste Treffer sicher genug ist, um ihn direkt zu übernehmen
function scanPickBest(res){
  const l = res.list;
  if(!l.length) return null;
  if(res.exact && l.length === 1) return l[0].card;
  const second = l.length > 1 ? l[1].score : 0;
  if(l[0].score >= 0.85 && (l[0].score - second) >= 0.08) return l[0].card;
  return null;
}

async function scanTryTitle(img){
  let best = { list: [] };
  for(let i = 0; i < SCAN_TITLE_BOXES.length; i++){
    const b = SCAN_TITLE_BOXES[i];
    scanSetStatus('Titel wird gelesen… (' + (i + 1) + '/' + SCAN_TITLE_BOXES.length + ')');
    const canvas = scanCropCanvas(img, b, 1600);
    const text = await scanRecognize('title', canvas, b.psm);
    const clean = scanCleanTitle(text);
    if(!clean) continue;
    scanSetStatus('Suche Karte: "' + clean + '"…');
    const res = await scanFindByTitle(text);
    const pick = scanPickBest(res);
    if(pick) return { accepted: pick, list: res.list };
    if(res.list.length && (!best.list.length || res.list[0].score > best.list[0].score)) best = res;
  }
  return { accepted: null, list: best.list };
}

/* ---------- 3) ganzes Foto (letzte Möglichkeit) ---------- */
async function scanTryWholeImage(img){
  scanSetStatus('Ganzes Foto wird gelesen…');
  const canvas = scanCropCanvas(img, { x: 0, y: 0, w: 1, h: 1 }, 1600);
  const text = await scanRecognize('title', canvas, 3);
  const lines = text.split(/\r?\n/).map(function(l){ return l.trim(); }).filter(function(l){ return l.length >= 4 && l.length <= 45; }).slice(0, 4);
  for(let i = 0; i < lines.length; i++){
    const res = await scanFindByTitle(lines[i]);
    const pick = scanPickBest(res);
    if(pick) return { accepted: pick, list: res.list };
    if(res.list.length) return { accepted: null, list: res.list };
  }
  return { accepted: null, list: [] };
}

/* ---------- Ablauf ---------- */
async function runCardScan(imageDataUrl){
  try{
    const img = await scanLoadImage(imageDataUrl);
    // 1) Kartencode
    const byCode = await scanTryPasscode(img);
    if(byCode){ scanResult = makeScanResult(byCode, 'code'); scanCandidates = []; return; }
    // 2) Titelzeile
    const byTitle = await scanTryTitle(img);
    if(byTitle.accepted){ scanResult = makeScanResult(byTitle.accepted, 'name'); scanCandidates = []; return; }
    if(byTitle.list.length){ scanCandidates = byTitle.list.map(function(x){ return x.card; }); return; }
    // 3) ganzes Foto
    const whole = await scanTryWholeImage(img);
    if(whole.accepted){ scanResult = makeScanResult(whole.accepted, 'name'); scanCandidates = []; return; }
    scanCandidates = whole.list.map(function(x){ return x.card; });
  } catch(e){
    console.error('Scan-Fehler', e);
    scanCandidates = [];
    scanErrorMsg = 'Scan fehlgeschlagen: ' + ((e && e.message) ? e.message : 'unbekannter Fehler');
  } finally {
    await scanTerminateWorkers();
  }
}

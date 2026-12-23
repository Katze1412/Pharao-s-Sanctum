function restoreFocus(id){
  const el = document.getElementById(id);
  if(el){ el.focus(); const v = el.value; el.value=''; el.value=v; }
}
/* ============================================================
   MODAL — Hinzufügen / Bearbeiten
   ============================================================ */
function openModalForNew(presetBox){
  setPickerData = null;
  setTabReset();
  draft = emptyDraft();
  if(presetBox) draft.box = presetBox;
  editingId = null;
  modalTab = 'manuell';
  scanResult = null;
  scanImagePreview = null;
  duplicateMatch = null;
  modalOpen = true;
  renderModal();
}

function openModalForEdit(id){
  const c = cards.find(function(x){ return x.id===id; });
  if(!c) return;
  setPickerData = null;
  draft = Object.assign({}, c);
  editingId = id;
  modalTab = 'manuell';
  duplicateMatch = null;
  modalOpen = true;
  renderModal();
}

function closeModal(){
  modalOpen = false;
  document.getElementById('modal-root').innerHTML = '';
  if(typeof window.__afterEditCallback === 'function'){
    const cb = window.__afterEditCallback;
    window.__afterEditCallback = null;
    cb();
  }
}

function renderModal(){
  const root = document.getElementById('modal-root');
  if(!modalOpen){ root.innerHTML=''; return; }

  const tabsHtml = '' +
  '<div class="modal-tabs">' +
    '<button data-mtab="manuell" class="' + (modalTab==='manuell'?'active':'') + '">Manuell</button>' +
    '<button data-mtab="csv" class="' + (modalTab==='csv'?'active':'') + '" ' + (editingId?'disabled':'') + '>CSV-Import</button>' +
    '<button data-mtab="scan" class="' + (modalTab==='scan'?'active':'') + '" ' + (editingId?'disabled':'') + '>Foto-Scan</button>' +
    '<button data-mtab="sets" class="' + (modalTab==='sets'?'active':'') + '" ' + (editingId?'disabled':'') + '>Sets</button>' +
  '</div>';

  let body = '';
  if(modalTab==='manuell') body = renderManualForm();
  else if(modalTab==='csv') body = renderCsvImport();
  else if(modalTab==='sets') body = renderSetsForm();
  else body = renderScanForm();

  root.innerHTML = '' +
  '<div class="modal-overlay" id="modal-overlay">' +
    '<div class="modal">' +
      '<div class="modal-head"><h2>' + (editingId?'Karte bearbeiten':'Karte hinzufügen') + '</h2><button class="modal-close" id="modal-close">×</button></div>' +
      tabsHtml +
      body +
    '</div>' +
  '</div>';

  document.getElementById('modal-overlay').onclick = function(e){ if(e.target.id==='modal-overlay') closeModal(); };
  document.getElementById('modal-close').onclick = closeModal;
  document.querySelectorAll('[data-mtab]').forEach(function(el){
    el.onclick = function(){
      if(el.disabled) return;
      modalTab = el.getAttribute('data-mtab');
      renderModal();
    };
  });

  if(modalTab==='manuell') attachManualListeners();
  if(modalTab==='csv') attachCsvListeners();
  if(modalTab==='scan') attachScanListeners();
  if(modalTab==='sets') attachSetsListeners();
}

function renderManualForm(){
  const rarityPool = RARITIES.slice();
  if(draft.rarity && rarityPool.indexOf(draft.rarity)===-1) rarityPool.push(draft.rarity);
  const rarityOptions = rarityPool.map(function(r){
    return '<option value="' + escapeAttr(r) + '" ' + (draft.rarity===r?'selected':'') + '>' + escapeHtml(r) + '</option>';
  }).join('');
  const conditionPool = CONDITIONS.slice();
  if(draft.condition && conditionPool.indexOf(draft.condition)===-1) conditionPool.push(draft.condition);
  const conditionOptions = conditionPool.map(function(c){
    return '<option value="' + escapeAttr(c) + '" ' + (draft.condition===c?'selected':'') + '>' + escapeHtml(c) + '</option>';
  }).join('');
  const locationPool = locations.slice();
  if(draft.box && locationPool.indexOf(draft.box)===-1) locationPool.push(draft.box);
  const boxOptions = '<option value="">– kein Lagerort –</option>' + locationPool.map(function(loc){
    return '<option value="' + escapeAttr(loc) + '" ' + (draft.box===loc?'selected':'') + '>' + escapeHtml(loc) + '</option>';
  }).join('');

  return '' +
  '<div class="field"><label>Kartenname</label><input id="f-name" type="text" value="' + escapeAttr(draft.name) + '" placeholder="z.B. Blue-Eyes White Dragon"></div>' +
  '<div class="field"><label>Kartencode (8-stellig, optional)</label>' +
    '<div style="display:flex;gap:8px;">' +
      '<input id="f-passcode" type="text" inputmode="numeric" class="mono" maxlength="10" style="flex:1;min-width:0;" value="' + escapeAttr(draft.passcode || '') + '" placeholder="z.B. 48348921">' +
      '<button type="button" id="btn-load-card" class="btn btn-secondary" style="width:auto;padding:0 14px;">Daten laden</button>' +
    '</div>' +
    '<div id="load-status" class="hint" style="margin-top:6px;"></div>' +
  '</div>' +
  renderSetPicker() +
  '<div class="field-row">' +
    '<div class="field"><label>Set-Kürzel</label><input id="f-setcode" type="text" class="mono" value="' + escapeAttr(draft.setCode) + '" placeholder="LOB"></div>' +
    '<div class="field"><label>Kartennummer</label><input id="f-cardnumber" type="text" class="mono" value="' + escapeAttr(draft.cardNumber) + '" placeholder="DE001"></div>' +
  '</div>' +
  '<div class="field-row">' +
    '<div class="field"><label>Rarität</label><select id="f-rarity"><option value="">– wählen –</option>' + rarityOptions + '</select></div>' +
    '<div class="field"><label>Zustand</label><select id="f-condition"><option value="">– wählen –</option>' + conditionOptions + '</select></div>' +
  '</div>' +
  '<div class="field-row">' +
    '<div class="field"><label>Anzahl</label><input id="f-quantity" type="number" min="1" value="' + (draft.quantity||1) + '"></div>' +
    '<div class="field"><label>Geschätzter Wert (€/Stk.)</label><input id="f-value" type="number" min="0" step="0.01" value="' + escapeAttr(draft.value) + '"></div>' +
  '</div>' +
  '<div class="field"><button class="btn btn-secondary" id="btn-fetch-price" type="button">Preis suchen (YGOPRODeck/Cardmarket)</button>' +
    '<div id="price-status" class="hint" style="margin-top:6px;"></div>' +
  '</div>' +

  '<div class="field"><label>Deck-Thema / Archetyp</label><input id="f-archetype" type="text" value="' + escapeAttr(draft.archetype) + '" placeholder="z.B. Sky Striker"></div>' +
  '<div class="field"><button class="btn btn-secondary" id="btn-fetch-archetype" type="button">Archetyp ermitteln (YGOPRODeck)</button>' +
    '<div id="archetype-status" class="hint" style="margin-top:6px;"></div>' +
  '</div>' +

  '<div class="field"><label>Lagerort</label>' +
    '<div style="display:flex;gap:8px;">' +
      '<select id="f-box" style="flex:1;">' + boxOptions + '</select>' +
      '<button type="button" id="btn-manage-locations" class="btn btn-secondary" style="width:auto;padding:0 14px;">Verwalten</button>' +
    '</div>' +
  '</div>' +

  '<div class="field"><label>Verliehen</label></div>' +
  '<div class="toggle-row">' +
    '<button id="f-lent-no" class="' + (!draft.isLent?'active':'') + '">Nein</button>' +
    '<button id="f-lent-yes" class="' + (draft.isLent?'active':'') + '">Ja</button>' +
  '</div>' +
  '<div id="lent-fields" style="' + (draft.isLent?'':'display:none') + '">' +
    '<div class="field-row">' +
      '<div class="field"><label>Verliehen an</label><input id="f-lentto" type="text" value="' + escapeAttr(draft.lentTo) + '"></div>' +
      '<div class="field"><label>Seit</label><input id="f-lentsince" type="date" value="' + escapeAttr(draft.lentSince) + '"></div>' +
    '</div>' +
  '</div>' +

  '<div class="field"><label>Verkaufsstatus</label></div>' +
  '<div class="toggle-row">' +
    '<button id="f-sale-frei" class="' + (draft.saleStatus==='frei'?'active':'') + '">Frei</button>' +
    '<button id="f-sale-verkaufen" class="' + (draft.saleStatus==='verkaufen'?'active':'') + '">Soll verkauft werden</button>' +
    '<button id="f-sale-verkauft" class="' + (draft.saleStatus==='verkauft'?'active':'') + '">Verkauft</button>' +
  '</div>' +
  '<div class="field" id="saleprice-field" style="' + (draft.saleStatus!=='frei'?'':'display:none') + '">' +
    '<label>Verkaufspreis (€)</label><input id="f-saleprice" type="number" min="0" step="0.01" value="' + escapeAttr(draft.salePrice) + '">' +
  '</div>' +

  renderFormActions();
}

function renderFormActions(){
  if(duplicateMatch !== null && cards[duplicateMatch]){
    const existing = cards[duplicateMatch];
    return '' +
    '<div class="hint" style="color:var(--gold-bright);font-size:13px;">Diese Karte gibt es schon: ' + (existing.quantity||1) + '× im Lagerort "' + escapeHtml(existing.box||'kein Lagerort') + '". Was möchtest du tun?</div>' +
    '<div class="btn-row">' +
      '<button class="btn btn-secondary" id="btn-dup-cancel" type="button">Zurück</button>' +
      '<button class="btn btn-primary" id="btn-dup-merge" type="button">Anzahl erhöhen</button>' +
    '</div>' +
    '<button class="btn btn-secondary" id="btn-dup-forcenew" type="button" style="margin-top:8px;">Trotzdem als neuen Eintrag anlegen</button>';
  }
  if(editingId){
    return '' +
    '<div class="btn-row">' +
      '<button class="btn btn-danger" id="btn-delete" type="button">Löschen</button>' +
      '<button class="btn btn-primary" id="btn-save" type="button">Speichern</button>' +
    '</div>';
  }
  return '' +
  '<div class="btn-row">' +
    '<button class="btn btn-secondary" id="btn-done" type="button">Fertig</button>' +
    '<button class="btn btn-primary" id="btn-save" type="button">Hinzufügen</button>' +
  '</div>';
}

function attachManualListeners(){
  const ids = ['f-name','f-passcode','f-setcode','f-cardnumber','f-rarity','f-condition','f-quantity','f-value','f-archetype','f-box','f-lentto','f-lentsince','f-saleprice'];
  ids.forEach(function(id){
    const el = document.getElementById(id);
    if(el){ el.oninput = function(){ syncDraftField(id, el.value); }; }
  });

  document.getElementById('f-lent-no').onclick = function(){ draft.isLent=false; renderModal(); };
  document.getElementById('f-lent-yes').onclick = function(){ draft.isLent=true; renderModal(); };

  document.getElementById('f-sale-frei').onclick = function(){ draft.saleStatus='frei'; renderModal(); };
  document.getElementById('f-sale-verkaufen').onclick = function(){ draft.saleStatus='verkaufen'; renderModal(); };
  document.getElementById('f-sale-verkauft').onclick = function(){ draft.saleStatus='verkauft'; renderModal(); };

  const saveBtn = document.getElementById('btn-save');
  if(saveBtn){ saveBtn.onclick = function(){ saveDraft(false); }; }
  const delBtn = document.getElementById('btn-delete');
  if(delBtn){ delBtn.onclick = deleteCurrentCard; }
  const doneBtn = document.getElementById('btn-done');
  if(doneBtn){ doneBtn.onclick = closeModal; }
  const dupCancel = document.getElementById('btn-dup-cancel');
  if(dupCancel){ dupCancel.onclick = function(){ duplicateMatch = null; renderModal(); }; }
  const dupMerge = document.getElementById('btn-dup-merge');
  if(dupMerge){ dupMerge.onclick = mergeDuplicateAndContinue; }
  const dupForceNew = document.getElementById('btn-dup-forcenew');
  if(dupForceNew){ dupForceNew.onclick = function(){ saveDraft(true); }; }
  const priceBtn = document.getElementById('btn-fetch-price');
  if(priceBtn){ priceBtn.onclick = fetchCardmarketPrice; }
  const archBtn = document.getElementById('btn-fetch-archetype');
  if(archBtn){ archBtn.onclick = fetchArchetype; }
  const loadBtn = document.getElementById('btn-load-card');
  if(loadBtn){ loadBtn.onclick = loadCardData; }
  attachSetPickerListeners();
  const locBtn = document.getElementById('btn-manage-locations');
  if(locBtn){ locBtn.onclick = openLocManager; }
}
function syncDraftField(id, value){
  const map = {
    'f-name':'name','f-passcode':'passcode','f-setcode':'setCode','f-cardnumber':'cardNumber','f-rarity':'rarity',
    'f-condition':'condition','f-quantity':'quantity','f-value':'value','f-archetype':'archetype','f-box':'box',
    'f-lentto':'lentTo','f-lentsince':'lentSince','f-saleprice':'salePrice'
  };
  const key = map[id];
  if(key) draft[key] = value;
}

function findDuplicateIndex(){
  const name = draft.name.trim().toLowerCase();
  const set = (draft.setCode||'').trim().toLowerCase();
  const num = (draft.cardNumber||'').trim().toLowerCase();
  for(let i=0;i<cards.length;i++){
    const c = cards[i];
    if((c.name||'').trim().toLowerCase()===name &&
       (c.setCode||'').trim().toLowerCase()===set &&
       (c.cardNumber||'').trim().toLowerCase()===num){
      return i;
    }
  }
  return -1;
}

async function mergeDuplicateAndContinue(){
  const existing = cards[duplicateMatch];
  if(!existing){ duplicateMatch = null; renderModal(); return; }
  existing.quantity = (parseInt(existing.quantity)||1) + (parseInt(draft.quantity)||1);
  const ok = await persist(existing.id);
  duplicateMatch = null;
  render();
  draft = emptyDraft();
  renderModal();
  showToast(ok ? 'Anzahl erhöht — nächste Karte?' : 'Aktualisiert im Browser, Sync fehlgeschlagen — bitte erneut versuchen');
  const nameInput = document.getElementById('f-name');
  if(nameInput) nameInput.focus();
}

async function saveDraft(forceNew){
  if(!draft.name || !draft.name.trim()){
    showToast('Bitte einen Kartennamen eingeben');
    return;
  }
  if(!editingId && !forceNew){
    const dupIdx = findDuplicateIndex();
    if(dupIdx !== -1){
      duplicateMatch = dupIdx;
      renderModal();
      return;
    }
  }
  let savedId;
  if(editingId){
    const idx = cards.findIndex(function(c){ return c.id===editingId; });
    if(idx!==-1) cards[idx] = Object.assign({}, draft, {id: editingId});
    savedId = editingId;
  } else {
    const newCard = Object.assign({}, draft, {id: uid()});
    cards.push(newCard);
    savedId = newCard.id;
  }
  const ok = await persist(savedId);
  duplicateMatch = null;

  if(editingId){
    closeModal();
    render();
    showToast(ok ? 'Karte aktualisiert' : 'Gespeichert im Browser, aber Sync fehlgeschlagen — bitte Seite nicht schließen und nochmal versuchen');
  } else {
    // Falls wir aus einem Ordner heraus hinzugefügt haben: Ordner-Kontext merken
    const wasInFolder = openFolderId;
    render();
    draft = emptyDraft();
    if(wasInFolder) draft.box = wasInFolder;
    renderModal();
    showToast(ok ? 'Karte hinzugefügt — nächste Karte?' : 'Gespeichert im Browser, aber Sync fehlgeschlagen — bitte erneut versuchen');
    const nameInput = document.getElementById('f-name');
    if(nameInput) nameInput.focus();
  }
}

async function deleteCurrentCard(){
  const idToDelete = editingId;
  cards = cards.filter(function(c){ return c.id!==idToDelete; });
  await DataLayer.deleteCard(idToDelete);
  closeModal();
  render();
  showToast('Karte gelöscht');
}

/* ----- CSV Import ----- */


/* ============================================================
   SETS — Karten eines Sets auswählen und der Sammlung hinzufügen
   ============================================================ */
const setTab = {
  list: null, listError: '', query: '', results: [],
  chosen: null, rows: [], picks: {}, filter: '',
  lang: 'DE', box: '', condition: 'Near Mint',
  busy: '', error: '', prefsLoaded: false, listRequested: false
};

function setTabInitPrefs(){
  if(setTab.prefsLoaded) return;
  setTab.prefsLoaded = true;
  try{
    const p = JSON.parse(localStorage.getItem('ps_set_prefs') || '{}');
    if(p.lang && YGO_LANGS.indexOf(p.lang) !== -1) setTab.lang = p.lang;
    if(typeof p.box === 'string') setTab.box = p.box;
    if(p.condition) setTab.condition = p.condition;
  } catch(e){}
}
function setTabSavePrefs(){
  try{ localStorage.setItem('ps_set_prefs', JSON.stringify({ lang: setTab.lang, box: setTab.box, condition: setTab.condition })); } catch(e){}
}
function setTabReset(){
  setTab.query = ''; setTab.results = []; setTab.chosen = null; setTab.rows = [];
  setTab.picks = {}; setTab.filter = ''; setTab.busy = ''; setTab.error = '';
}

async function setTabApi(url){
  try{
    const res = await fetch(url);
    const data = JSON.parse(await res.text());
    return (data && Array.isArray(data.data)) ? data.data : [];
  } catch(e){ return []; }
}

async function setTabLoadList(){
  if(setTab.list || setTab.busy === 'list') return;
  try{
    const raw = JSON.parse(localStorage.getItem('ps_setlist_v1') || 'null');
    if(raw && raw.t && (Date.now() - raw.t) < 7 * 86400000 && Array.isArray(raw.l) && raw.l.length){
      setTab.list = raw.l;
      if(modalTab === 'sets') renderModal();
      return;
    }
  } catch(e){}
  setTab.busy = 'list'; setTab.listError = '';
  if(modalTab === 'sets') renderModal();
  try{
    const res = await fetch('https://db.ygoprodeck.com/api/v7/cardsets.php');
    const data = JSON.parse(await res.text());
    if(!Array.isArray(data) || !data.length) throw new Error('unerwartete Antwort');
    setTab.list = data.map(function(x){ return { name: x.set_name || '', code: x.set_code || '', num: x.num_of_cards || 0, date: x.tcg_date || '' }; });
    try{ localStorage.setItem('ps_setlist_v1', JSON.stringify({ t: Date.now(), l: setTab.list })); } catch(e){}
  } catch(e){
    setTab.listError = 'Die Set-Liste konnte nicht geladen werden (Internet?).';
  }
  setTab.busy = '';
  if(modalTab === 'sets') renderModal();
}

function setTabSearch(q){
  const n = String(q || '').trim().toLowerCase();
  if(!setTab.list || n.length < 2){ setTab.results = []; return; }
  const hits = setTab.list.filter(function(s){
    return s.name.toLowerCase().indexOf(n) !== -1 || s.code.toLowerCase().indexOf(n) !== -1;
  });
  const score = function(s){
    const c = s.code.toLowerCase(), nm = s.name.toLowerCase();
    if(c === n) return 0;
    if(c.indexOf(n) === 0) return 1;
    if(nm.indexOf(n) === 0) return 2;
    return 3;
  };
  hits.sort(function(a, b){ return (score(a) - score(b)) || String(b.date).localeCompare(String(a.date)); });
  setTab.results = hits.slice(0, 40);
}

function setResultsHtml(){
  if(setTab.busy === 'list') return '<div class="hint">Set-Liste wird geladen …</div>';
  if(setTab.listError) return '<div class="hint">' + escapeHtml(setTab.listError) + '</div>';
  if(String(setTab.query).trim().length < 2) return '<div class="hint">Mindestens 2 Zeichen eingeben.</div>';
  if(!setTab.results.length) return '<div class="hint">Kein Set gefunden.</div>';
  return setTab.results.map(function(s, i){
    return '<div class="card-row" data-stset="' + i + '" style="cursor:pointer;">' +
      '<div class="info" style="flex:1;min-width:0;"><div style="font-weight:600;word-break:break-word;">' + escapeHtml(s.name) + '</div>' +
      '<div style="font-size:12px;color:var(--text-muted);">' + escapeHtml(s.code) + (s.date ? ' · ' + escapeHtml(s.date) : '') + (s.num ? ' · ' + s.num + ' Karten' : '') + '</div></div>' +
    '</div>';
  }).join('');
}

function setRowDisplay(r){
  const name = (setTab.lang === 'DE') ? (r.nameDe || r.nameEn) : r.nameEn;
  const number = r.opt.raw ? r.opt.number : (setTab.lang + r.opt.number);
  return { name: name, number: number };
}

// Rarität für die Sammlung: bekannte Namen wie in der Liste, sonst der Originaltext (damit Varianten nicht verschmelzen)
function setStoredRarity(raw){
  const mapped = ygoMapRarity(raw);
  return (mapped === 'Andere') ? (String(raw || '').trim() || 'Andere') : mapped;
}

function setOwnedCount(r){
  const d = setRowDisplay(r);
  const rar = setStoredRarity(r.rarity).toLowerCase();
  let n = 0;
  cards.forEach(function(c){
    if((c.setCode || '').toLowerCase() === r.opt.setCode.toLowerCase() &&
       (c.cardNumber || '').toLowerCase() === d.number.toLowerCase() &&
       (c.rarity || '').toLowerCase() === rar){
      n += parseInt(c.quantity, 10) || 1;
    }
  });
  return n;
}

function setRowHtml(i){
  const r = setTab.rows[i];
  const d = setRowDisplay(r);
  const q = setTab.picks[i] || 0;
  const owned = setOwnedCount(r);
  return '<div class="card-row" data-strow="' + i + '" style="cursor:pointer;' + (q ? 'border-color:var(--gold);' : '') + '">' +
    '<div class="info" style="flex:1;min-width:0;">' +
      '<div style="font-weight:600;word-break:break-word;">' + escapeHtml(d.name) + '</div>' +
      '<div style="font-size:12px;color:var(--text-muted);">' + escapeHtml(d.number) + ' · ' + escapeHtml(r.rarity || '–') +
        (owned ? ' · <span style="color:var(--gold-bright);">' + owned + ' vorhanden</span>' : '') + '</div>' +
    '</div>' +
    '<div class="binder-stepper">' +
      '<button type="button" data-stminus="' + i + '">−</button><b>' + q + '</b><button type="button" data-stplus="' + i + '">+</button>' +
    '</div>' +
  '</div>';
}

function setVisibleRows(){
  const f = String(setTab.filter || '').trim().toLowerCase();
  const out = [];
  setTab.rows.forEach(function(r, i){
    if(f){
      const d = setRowDisplay(r);
      const hay = (d.name + ' ' + r.nameEn + ' ' + d.number + ' ' + (r.rarity || '')).toLowerCase();
      if(hay.indexOf(f) === -1) return;
    }
    out.push(i);
  });
  return out;
}

function setListHtml(){
  if(setTab.busy === 'cards') return '<div class="hint">Karten des Sets werden geladen …</div>';
  if(setTab.error) return '<div class="hint">' + escapeHtml(setTab.error) + '</div>';
  const vis = setVisibleRows();
  if(!vis.length) return '<div class="hint">Keine Treffer.</div>';
  return vis.map(setRowHtml).join('');
}

function setPickedTotal(){
  let n = 0;
  Object.keys(setTab.picks).forEach(function(k){ n += setTab.picks[k] || 0; });
  return n;
}

function setFooterUpdate(){
  const btn = document.getElementById('st-add');
  if(!btn) return;
  const n = setPickedTotal();
  btn.disabled = n === 0;
  btn.textContent = n ? (n + (n === 1 ? ' Karte' : ' Karten') + ' hinzufügen') : 'Karten auswählen';
}

function renderSetsForm(){
  setTabInitPrefs();
  if(!setTab.list && !setTab.listRequested){
    setTab.listRequested = true;
    setTimeout(setTabLoadList, 0);
  }
  if(!setTab.chosen){
    return '' +
    '<div class="field"><label>Set suchen (Name oder Kürzel)</label>' +
      '<input id="st-query" type="text" autocomplete="off" placeholder="z. B. Photon Hypernova oder PHHY" value="' + escapeAttr(setTab.query) + '"></div>' +
    '<div id="st-results" style="max-height:48vh;overflow-y:auto;">' + setResultsHtml() + '</div>' +
    '<div class="hint" style="margin-top:8px;">Wähle ein Set, hake dann die Karten an, die du besitzt, und füge sie auf einmal deiner Sammlung hinzu.</div>';
  }
  const s = setTab.chosen;
  const langOpts = YGO_LANGS.map(function(l){ return '<option value="' + l + '"' + (setTab.lang === l ? ' selected' : '') + '>' + l + '</option>'; }).join('');
  const locPool = locations.slice();
  if(setTab.box && locPool.indexOf(setTab.box) === -1) locPool.push(setTab.box);
  const boxOpts = '<option value="">– kein Lagerort –</option>' + locPool.map(function(l){ return '<option value="' + escapeAttr(l) + '"' + (setTab.box === l ? ' selected' : '') + '>' + escapeHtml(l) + '</option>'; }).join('');
  const condOpts = CONDITIONS.map(function(c){ return '<option value="' + escapeAttr(c) + '"' + (setTab.condition === c ? ' selected' : '') + '>' + escapeHtml(c) + '</option>'; }).join('');
  return '' +
  '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
    '<div style="min-width:0;"><div style="font-weight:700;word-break:break-word;">' + escapeHtml(s.name) + '</div><div class="hint" style="margin:0;">' + escapeHtml(s.code) + '</div></div>' +
    '<button type="button" id="st-back" class="btn btn-secondary" style="width:auto;padding:6px 12px;font-size:12px;">Anderes Set</button>' +
  '</div>' +
  '<div class="field-row">' +
    '<div class="field"><label>Lagerort</label><select id="st-box">' + boxOpts + '</select></div>' +
    '<div class="field"><label>Zustand</label><select id="st-cond">' + condOpts + '</select></div>' +
    '<div class="field" style="max-width:90px;"><label>Sprache</label><select id="st-lang">' + langOpts + '</select></div>' +
  '</div>' +
  '<div class="field"><input id="st-filter" type="text" autocomplete="off" placeholder="In diesem Set filtern (Name, Nummer, Rarität)" value="' + escapeAttr(setTab.filter) + '"></div>' +
  '<div style="display:flex;gap:8px;margin-bottom:8px;">' +
    '<button type="button" id="st-all" class="btn btn-secondary" style="width:auto;padding:5px 10px;font-size:12px;">Alle sichtbaren +1</button>' +
    '<button type="button" id="st-none" class="btn btn-secondary" style="width:auto;padding:5px 10px;font-size:12px;">Auswahl leeren</button>' +
  '</div>' +
  '<div id="st-list" style="max-height:40vh;overflow-y:auto;">' + setListHtml() + '</div>' +
  '<button type="button" id="st-add" class="btn btn-primary" style="margin-top:10px;" disabled>Karten auswählen</button>';
}

async function setTabChoose(idx){
  const s = setTab.results[idx];
  if(!s) return;
  setTab.chosen = s; setTab.rows = []; setTab.picks = {}; setTab.filter = '';
  setTab.busy = 'cards'; setTab.error = '';
  renderModal();
  try{
    const base = 'https://db.ygoprodeck.com/api/v7/cardinfo.php?cardset=' + encodeURIComponent(s.name);
    const both = await Promise.all([setTabApi(base), setTabApi(base + '&language=de')]);
    const en = both[0], de = both[1];
    const deName = {};
    de.forEach(function(c){ deName[c.id] = c.name; });
    const rows = [];
    en.forEach(function(c){
      (c.card_sets || []).forEach(function(cs){
        if(String(cs.set_name || '').toLowerCase() !== s.name.toLowerCase()) return;
        const o = ygoSetOption(cs);
        if(!o) return;
        rows.push({
          id: c.id, nameEn: c.name,
          nameDe: (deName[c.id] && deName[c.id] !== c.name) ? deName[c.id] : '',
          archetype: c.archetype || '', opt: o, rarity: cs.set_rarity || ''
        });
      });
    });
    rows.sort(function(a, b){
      return a.opt.number.localeCompare(b.opt.number, undefined, { numeric: true }) || String(a.rarity).localeCompare(String(b.rarity));
    });
    setTab.rows = rows;
    if(!rows.length) setTab.error = 'Zu diesem Set wurden keine Karten gefunden.';
  } catch(e){
    setTab.error = 'Karten des Sets konnten nicht geladen werden.';
  }
  setTab.busy = '';
  if(modalTab === 'sets') renderModal();
}

async function setTabAdd(){
  const keys = Object.keys(setTab.picks).filter(function(k){ return setTab.picks[k] > 0; });
  if(!keys.length) return;
  let added = 0, bumped = 0;
  const ids = [];
  keys.forEach(function(k){
    const r = setTab.rows[k];
    const qty = setTab.picks[k];
    const d = setRowDisplay(r);
    const rarity = setStoredRarity(r.rarity);
    const ex = cards.find(function(c){
      return (c.setCode || '').toLowerCase() === r.opt.setCode.toLowerCase() &&
             (c.cardNumber || '').toLowerCase() === d.number.toLowerCase() &&
             (c.rarity || '').toLowerCase() === rarity.toLowerCase();
    });
    if(ex){
      ex.quantity = (parseInt(ex.quantity, 10) || 1) + qty;
      if(!ex.passcode) ex.passcode = String(r.id);
      if(ids.indexOf(ex.id) === -1) ids.push(ex.id);
      bumped++;
    } else {
      const c = Object.assign(emptyDraft(), {
        id: uid(), name: d.name, passcode: String(r.id),
        setCode: r.opt.setCode, cardNumber: d.number, rarity: rarity,
        condition: setTab.condition, quantity: qty, box: setTab.box, archetype: r.archetype
      });
      cards.push(c);
      ids.push(c.id);
      added++;
    }
  });
  const ok = await persist(ids);
  setTab.picks = {};
  render();
  renderModal();
  const parts = [];
  if(added) parts.push(added + ' neu');
  if(bumped) parts.push(bumped + ' erhöht');
  showToast(ok ? ('Hinzugefügt: ' + parts.join(', ')) : 'Gespeichert im Browser, aber Sync fehlgeschlagen — bitte erneut versuchen');
}

function attachSetsListeners(){
  if(!setTab.chosen){
    const q = document.getElementById('st-query');
    const box = document.getElementById('st-results');
    if(q){
      q.oninput = function(){
        setTab.query = q.value;
        setTabSearch(q.value);
        box.innerHTML = setResultsHtml();
      };
    }
    if(box){
      box.onclick = function(e){
        const row = e.target.closest('[data-stset]');
        if(row) setTabChoose(parseInt(row.getAttribute('data-stset'), 10));
      };
    }
    if(q && setTab.query){ setTabSearch(setTab.query); box.innerHTML = setResultsHtml(); }
    return;
  }
  document.getElementById('st-back').onclick = function(){ setTab.chosen = null; setTab.rows = []; setTab.picks = {}; renderModal(); };
  document.getElementById('st-box').onchange = function(e){ setTab.box = e.target.value; setTabSavePrefs(); };
  document.getElementById('st-cond').onchange = function(e){ setTab.condition = e.target.value; setTabSavePrefs(); };
  document.getElementById('st-lang').onchange = function(e){
    setTab.lang = e.target.value; setTabSavePrefs();
    document.getElementById('st-list').innerHTML = setListHtml();
  };
  document.getElementById('st-filter').oninput = function(e){
    setTab.filter = e.target.value;
    document.getElementById('st-list').innerHTML = setListHtml();
  };
  document.getElementById('st-all').onclick = function(){
    setVisibleRows().forEach(function(i){ setTab.picks[i] = Math.min(99, (setTab.picks[i] || 0) + 1); });
    document.getElementById('st-list').innerHTML = setListHtml();
    setFooterUpdate();
  };
  document.getElementById('st-none').onclick = function(){
    setTab.picks = {};
    document.getElementById('st-list').innerHTML = setListHtml();
    setFooterUpdate();
  };
  document.getElementById('st-add').onclick = setTabAdd;
  document.getElementById('st-list').onclick = function(e){
    const plus = e.target.closest('[data-stplus]');
    const minus = e.target.closest('[data-stminus]');
    const row = e.target.closest('[data-strow]');
    let i = null, delta = 0;
    if(plus){ i = plus.getAttribute('data-stplus'); delta = 1; }
    else if(minus){ i = minus.getAttribute('data-stminus'); delta = -1; }
    else if(row){ i = row.getAttribute('data-strow'); delta = 1; }
    if(i === null) return;
    const q = Math.max(0, Math.min(99, (setTab.picks[i] || 0) + delta));
    if(q) setTab.picks[i] = q; else delete setTab.picks[i];
    const el = document.querySelector('[data-strow="' + i + '"]');
    if(el) el.outerHTML = setRowHtml(parseInt(i, 10));
    setFooterUpdate();
  };
  setFooterUpdate();
}

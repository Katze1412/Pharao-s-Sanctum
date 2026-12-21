async function fetchYgoCard(name, setInfo){
  // 0. Kartencode vorhanden: genau diese Karte direkt abrufen (unabhängig von Sprache und Schreibweise)
  const pcode = setInfo ? ygoCleanPasscode(setInfo.passcode) : '';
  if(pcode){
    const byId = await fetchYgoCardById(pcode);
    if(byId) return byId;
  }
  const cleanName = (name || '').trim().replace(/\s+/g, ' ');
  if(!cleanName){
    return setInfo ? await fetchYgoCardBySet(setInfo) : null;
  }
  async function tryUrl(url){
    try{
      const res = await fetch(url);
      const raw = await res.text();
      let data;
      try{ data = JSON.parse(raw); } catch(e){ return null; }
      if(!data || !data.data || data.data.length===0) return null;
      const exact = data.data.find(function(c){ return c.name.toLowerCase() === cleanName.toLowerCase(); });
      return exact || data.data[0];
    } catch(e){
      return null;
    }
  }

  // 1. Exakte Suche auf Deutsch
  let card = await tryUrl('https://db.ygoprodeck.com/api/v7/cardinfo.php?name=' + encodeURIComponent(cleanName) + '&language=de');
  if(card && card.archetype) return card;

  // 2. Fuzzy-Suche auf Deutsch
  if(!card) card = await tryUrl('https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=' + encodeURIComponent(cleanName) + '&language=de');

  // 3. Falls DE-Suche die Karte gefunden hat aber kein Archetyp vorhanden:
  //    englischen Namen aus dem DE-Ergebnis holen und damit EN-Datenbank anfragen
  if(card && !card.archetype && card.name){
    const enName = card.name;
    const enCard = await tryUrl('https://db.ygoprodeck.com/api/v7/cardinfo.php?name=' + encodeURIComponent(enName));
    if(enCard && enCard.archetype) return enCard;
    if(!enCard){
      const enFuzzy = await tryUrl('https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=' + encodeURIComponent(enName));
      if(enFuzzy) return enFuzzy;
    }
  }

  // 4. DE-Suche hat gar nichts gefunden: direkt englisch versuchen (letzter Fallback)
  if(!card){
    card = await tryUrl('https://db.ygoprodeck.com/api/v7/cardinfo.php?name=' + encodeURIComponent(cleanName));
    if(!card) card = await tryUrl('https://db.ygoprodeck.com/api/v7/cardinfo.php?fname=' + encodeURIComponent(cleanName));
  }

  // 5. Notausgang: Namenssuche ohne Treffer (z. B. neue Karte fehlt in der DE-Datenbank)
  //    -> über den Set-Code suchen (DE/FR/... wird zu EN getauscht)
  if(!card && setInfo){
    card = await fetchYgoCardBySet(setInfo);
  }

  return card || null;
}

// Ein Treffer darf als Kartencode gemerkt werden, wenn er sicher zur Karte gehört:
// über Code oder Set-Code gefunden oder Name identisch. Unscharfe Namenstreffer nicht.
function ygoTrustedMatch(card, name){
  if(!card || !card.id) return false;
  if(card.__via === 'id' || card.__via === 'set') return true;
  return String(card.name || '').trim().toLowerCase() === String(name || '').trim().toLowerCase();
}

// Set-Code der Sammlung (setCode 'PHHY' + cardNumber 'DE043') -> englischer Set-Code 'PHHY-EN043'
function ygoEnglishSetCode(setInfo){
  const sc = ((setInfo && setInfo.setCode) || '').trim().toUpperCase();
  const cn = ((setInfo && setInfo.cardNumber) || '').trim().toUpperCase();
  const full = (sc && cn) ? (sc + '-' + cn) : (sc || cn);
  const m = full.match(/^([A-Z0-9]+)-([A-Z]{1,2})(\d+)$/);
  if(!m) return null;
  return m[1] + '-EN' + m[3];
}

async function fetchYgoCardBySet(setInfo){
  const enCode = ygoEnglishSetCode(setInfo);
  if(!enCode) return null;
  try{
    const res = await fetch('https://db.ygoprodeck.com/api/v7/cardsetsinfo.php?setcode=' + encodeURIComponent(enCode));
    const raw = await res.text();
    let data;
    try{ data = JSON.parse(raw); } catch(e){ return null; }
    // cardsetsinfo.php liefert id, name, set_name, set_code, set_rarity, set_price (bei Fehler {error:...})
    // Antwort kann ein einzelnes Objekt, eine Liste oder {data:[...]} sein
    let hit = Array.isArray(data) ? data[0] : (data && data.data ? data.data[0] : data);
    if(!hit || !hit.id) return null;
    // Vollständige Kartendaten (Archetyp, Preise, Bilder, Sets) über die ID nachladen
    const full = await fetchYgoCardById(hit.id);
    const out = full || { id: hit.id, name: hit.name || '' };
    out.__via = 'set';
    return out;
  } catch(e){
    return null;
  }
}

/* ============================================================
   Kartencode (Passwort, meist 8-stellig)
   ============================================================ */
function ygoCleanPasscode(v){
  const s = String(v == null ? '' : v).replace(/\D/g, '');
  return (s.length >= 5 && s.length <= 10) ? s : '';
}

async function fetchYgoCardById(id){
  const pc = ygoCleanPasscode(id);
  if(!pc) return null;
  async function get(url){
    try{
      const res = await fetch(url);
      const data = JSON.parse(await res.text());
      return (data && data.data && data.data.length) ? data.data[0] : null;
    } catch(e){ return null; }
  }
  // Gedruckte Codes beginnen oft mit 0 (z. B. 04179255): zuerst so, dann ohne führende Nullen versuchen
  const variants = [pc];
  const stripped = pc.replace(/^0+/, '');
  if(stripped && stripped !== pc) variants.push(stripped);
  for(let i = 0; i < variants.length; i++){
    const base = 'https://db.ygoprodeck.com/api/v7/cardinfo.php?id=' + variants[i];
    let card = await get(base + '&language=de');
    if(!card) card = await get(base);     // keine deutsche Daten: englisch
    if(card){ card.__via = 'id'; return card; }
  }
  return null;
}

/* ---- Set-Auswahl: Sets, in denen die Karte erschienen ist ---- */
let setPickerData = null;   // { sets: [...], lang: 'DE', selected: -1 }
const YGO_LANGS = ['DE','EN','FR','IT','ES','PT'];

function ygoMapRarity(r){
  const s = String(r || '').trim();
  if(!s) return '';
  const hit = RARITIES.filter(function(x){ return x.toLowerCase() === s.toLowerCase(); })[0];
  return hit || 'Andere';
}

function ygoSetOption(set){
  const code = String(set.set_code || '').toUpperCase();
  if(!code) return null;
  let m = code.match(/^([A-Z0-9]+)-([A-Z]{2})([A-Z0-9]+)$/);
  if(!m) m = code.match(/^([A-Z0-9]+)-([A-Z])(\d+)$/);
  if(m){
    return { setName: set.set_name || '', enCode: code, setCode: m[1], number: m[3], rarity: set.set_rarity || '', raw: false };
  }
  // Ungewohntes Format: trotzdem anbieten, Nummer unverändert übernehmen
  const dash = code.indexOf('-');
  return {
    setName: set.set_name || '',
    enCode: code,
    setCode: dash > 0 ? code.slice(0, dash) : code,
    number: dash > 0 ? code.slice(dash + 1) : '',
    rarity: set.set_rarity || '',
    raw: true
  };
}

function ygoBuildSetOptions(card){
  const out = [];
  (card && card.card_sets ? card.card_sets : []).forEach(function(s){
    const o = ygoSetOption(s);
    if(o) out.push(o);
  });
  return out;
}

function renderSetPicker(){
  if(!setPickerData || !setPickerData.sets.length) return '';
  const opts = '<option value="">– Set wählen –</option>' + setPickerData.sets.map(function(o, i){
    const label = o.setName + ' · ' + o.enCode + (o.rarity ? ' · ' + o.rarity : '');
    return '<option value="' + i + '" ' + (setPickerData.selected === i ? 'selected' : '') + '>' + escapeHtml(label) + '</option>';
  }).join('');
  const langs = YGO_LANGS.map(function(l){
    return '<option value="' + l + '" ' + (setPickerData.lang === l ? 'selected' : '') + '>' + l + '</option>';
  }).join('');
  return '<div class="field"><label>Set wählen (füllt Set-Kürzel, Kartennummer und Rarität)</label>' +
    '<div style="display:flex;gap:8px;">' +
      '<select id="f-setpick" style="flex:1;min-width:0;">' + opts + '</select>' +
      '<select id="f-setlang" style="width:84px;" aria-label="Sprache der Karte">' + langs + '</select>' +
    '</div>' +
    '<div class="hint" style="margin-top:6px;">Die Datenbank führt englische Set-Codes. Die Nummer wird für die gewählte Sprache umgesetzt, bitte kurz mit deiner Karte vergleichen.</div>' +
  '</div>';
}

function applySetPick(idx){
  if(!setPickerData) return;
  const o = setPickerData.sets[idx];
  if(!o) return;
  setPickerData.selected = idx;
  draft.setCode = o.setCode;
  draft.cardNumber = o.raw ? o.number : (setPickerData.lang + o.number);
  const r = ygoMapRarity(o.rarity);
  if(r) draft.rarity = r;
  renderModal();
}

function attachSetPickerListeners(){
  const pick = document.getElementById('f-setpick');
  if(pick){
    pick.onchange = function(){
      if(pick.value === ''){ setPickerData.selected = -1; return; }
      applySetPick(parseInt(pick.value, 10));
    };
  }
  const lang = document.getElementById('f-setlang');
  if(lang){
    lang.onchange = function(){
      setPickerData.lang = lang.value;
      if(setPickerData.selected >= 0) applySetPick(setPickerData.selected);
    };
  }
}

async function loadCardData(){
  const setStatus = function(msg){ const el = document.getElementById('load-status'); if(el) el.textContent = msg; };
  const pc = ygoCleanPasscode(draft.passcode);
  const nm = (draft.name || '').trim();
  if(!pc && !nm){ setStatus('Bitte Kartencode oder Kartennamen eingeben.'); return; }
  setStatus('Lade Kartendaten …');
  try{
    let card = null;
    if(pc) card = await fetchYgoCardById(pc);
    if(!card && nm) card = await fetchYgoCard(nm, { setCode: draft.setCode, cardNumber: draft.cardNumber });
    if(!card){
      setStatus(pc ? 'Kein Treffer für diesen Kartencode. Prüfe die Ziffern oder suche über den Namen.' : 'Karte nicht gefunden (DE/EN). Bitte manuell eintragen.');
      return;
    }
    draft.passcode = String(card.id);
    if(card.archetype) draft.archetype = card.archetype;
    if(card.__via === 'id' && card.name){
      if(!nm){
        draft.name = card.name;
      } else if(nm.toLowerCase() !== card.name.toLowerCase()){
        if(window.confirm('Kartenname "' + nm + '" durch "' + card.name + '" ersetzen?')) draft.name = card.name;
      }
    }
    const sets = ygoBuildSetOptions(card);
    setPickerData = { sets: sets, lang: 'DE', selected: -1 };
    renderModal();
    setStatus('Gefunden: ' + card.name + (sets.length ? ' · ' + sets.length + ' Sets zur Auswahl' : ' · keine Set-Angaben in der Datenbank'));
  } catch(e){
    console.error('Kartendaten laden fehlgeschlagen', e);
    setStatus('Kartendaten konnten nicht geladen werden.');
  }
}

// Merkt den Kartencode im offenen Formular, wenn der Treffer sicher zur Karte gehört
function rememberPasscodeInDraft(card, name){
  if(draft.passcode || !ygoTrustedMatch(card, name)) return;
  draft.passcode = String(card.id);
  const el = document.getElementById('f-passcode');
  if(el) el.value = draft.passcode;
}

async function fetchArchetype(){
  const setStatus = function(msg){ const el=document.getElementById('archetype-status'); if(el) el.textContent=msg; };
  const lookupName = draft.name.trim();
  if(!lookupName){ setStatus('Bitte zuerst einen Kartennamen eingeben.'); return; }
  setStatus('Archetyp wird gesucht für "' + lookupName + '"…');
  try{
    const card = await fetchYgoCard(lookupName, { setCode: draft.setCode, cardNumber: draft.cardNumber, passcode: draft.passcode });
    if(!card){ setStatus('Karte nicht gefunden (DE/EN). Bitte manuell eintragen.'); return; }
    rememberPasscodeInDraft(card, lookupName);
    if(!card.archetype){ setStatus('Kein offizieller Archetyp gefunden.'); return; }
    draft.archetype = card.archetype;
    setStatus('Übernommen: ' + card.archetype);
    const el = document.getElementById('f-archetype');
    if(el) el.value = draft.archetype;
  } catch(e){
    console.error('Archetyp-Suche fehlgeschlagen', e);
    setStatus('Archetyp konnte nicht ermittelt werden. Bitte manuell eintragen.');
  }
}

async function fetchCardmarketPrice(){
  const setStatus = function(msg){ const el=document.getElementById('price-status'); if(el) el.textContent=msg; };
  const lookupName = draft.name.trim();
  if(!lookupName){ setStatus('Bitte zuerst einen Kartennamen eingeben.'); return; }
  setStatus('Preis wird gesucht für "' + lookupName + '"…');
  try{
    const card = await fetchYgoCard(lookupName, { setCode: draft.setCode, cardNumber: draft.cardNumber, passcode: draft.passcode });
    if(!card){ setStatus('Karte nicht gefunden (DE/EN). Bitte manuell eintragen.'); return; }
    rememberPasscodeInDraft(card, lookupName);
    const prices = card.card_prices && card.card_prices[0];
    const price = prices ? parseFloat(prices.cardmarket_price) : NaN;
    if(!prices || isNaN(price) || price===0){ setStatus('Kein Cardmarket-Preis verfügbar.'); return; }
    draft.value = price.toFixed(2);
    setStatus('Übernommen: ' + price.toFixed(2) + ' € (' + card.name + ')');
    const el = document.getElementById('f-value');
    if(el) el.value = draft.value;
  } catch(e){
    console.error('Preisabruf-Fehler', e);
    setStatus('Preis konnte nicht abgerufen werden. Bitte manuell eintragen.');
  }
}

async function batchFetchArchetypes(onProgress){
  const DELAY_MS = 300; // API-Rate-Limit schonen
  const todo = cards.filter(function(c){ return c.name && c.name.trim(); });
  let updated = 0;
  let notFound = 0;
  const updatedIds = [];

  for(let i=0; i<todo.length; i++){
    const c = todo[i];
    if(onProgress) onProgress(i+1, todo.length, updated);
    try{
      const apiCard = await fetchYgoCard(c.name.trim(), { setCode: c.setCode, cardNumber: c.cardNumber, passcode: c.passcode });
      if(apiCard && !c.passcode && ygoTrustedMatch(apiCard, c.name)){
        const pi = cards.findIndex(function(x){ return x.id===c.id; });
        if(pi!==-1){
          cards[pi].passcode = String(apiCard.id);
          if(updatedIds.indexOf(c.id) === -1) updatedIds.push(c.id);
        }
      }
      if(apiCard && apiCard.archetype){
        const newArchetype = apiCard.archetype;
        // Nur updaten wenn leer ODER abweichend (normalisiert auf englisch)
        if(!c.archetype || c.archetype.trim() !== newArchetype){
          const idx = cards.findIndex(function(x){ return x.id===c.id; });
          if(idx!==-1){
            cards[idx].archetype = newArchetype;
            updatedIds.push(c.id);
            updated++;
          }
        }
      } else {
        notFound++;
      }
    } catch(e){
      notFound++;
    }
    // Kurze Pause um API nicht zu überlasten
    await new Promise(function(r){ setTimeout(r, DELAY_MS); });
  }

  // Alle geänderten Karten in Batches speichern
  if(updatedIds.length > 0){
    await persist(updatedIds);
  }
  return { updated, notFound, total: todo.length };
}



/* ============================================================
   DATENSCHICHT — zentrale Stelle für Speicherung.
   Aktuell: Claude Artifact Storage. Später einfach durch
   Supabase-Calls ersetzen (gleiche Funktionssignaturen behalten!).
   ============================================================ */
// Spalte "passcode" in Supabase: true = vorhanden, false = fehlt, null = noch unbekannt
let passcodeColumn = null;

function cardToRow(c){
  const row = {
    id: c.id,
    user_id: currentUserId,
    name: c.name || '',
    set_code: c.setCode || null,
    card_number: c.cardNumber || null,
    rarity: c.rarity || null,
    condition: c.condition || null,
    quantity: parseInt(c.quantity, 10) || 1,
    value: (c.value !== '' && c.value !== null && c.value !== undefined) ? parseFloat(c.value) : null,
    archetype: c.archetype || null,
    box: c.box || null,
    is_lent: !!c.isLent,
    lent_to: c.lentTo || null,
    lent_since: c.lentSince || null,
    sale_status: c.saleStatus || 'frei',
    sale_price: (c.salePrice !== '' && c.salePrice !== null && c.salePrice !== undefined) ? parseFloat(c.salePrice) : null
  };
  // Kartencode nur mitschicken, wenn die Spalte existiert (oder noch unbekannt ist und ein Code vorliegt),
  // damit Speichern auch ohne die neue Spalte weiter funktioniert.
  const pc = String(c.passcode || '').trim();
  if(passcodeColumn === true) row.passcode = pc || null;
  else if(passcodeColumn === null && pc) row.passcode = pc;
  return row;
}

function rowToCard(r){
  return {
    id: r.id,
    name: r.name || '',
    passcode: r.passcode || '',
    setCode: r.set_code || '',
    cardNumber: r.card_number || '',
    rarity: r.rarity || '',
    condition: r.condition || '',
    quantity: r.quantity || 1,
    value: (r.value !== null && r.value !== undefined) ? String(r.value) : '',
    archetype: r.archetype || '',
    box: r.box || '',
    isLent: !!r.is_lent,
    lentTo: r.lent_to || '',
    lentSince: r.lent_since || '',
    saleStatus: r.sale_status || 'frei',
    salePrice: (r.sale_price !== null && r.sale_price !== undefined) ? String(r.sale_price) : ''
  };
}

const DataLayer = {
  async loadAll() {
    try {
      const PAGE_SIZE = 1000;
      let allRows = [];
      let from = 0;
      while(true){
        const { data, error } = await supabaseClient.from('cards').select('*').order('created_at', { ascending: true }).range(from, from + PAGE_SIZE - 1);
        if (error) { console.error('Ladefehler (Karten)', error); break; }
        if (!data || data.length === 0) break;
        allRows = allRows.concat(data);
        if (data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
      if(allRows.length > 0) passcodeColumn = ('passcode' in allRows[0]);
      return allRows.map(rowToCard);
    } catch (e) {
      console.error('Ladefehler (Karten)', e);
      return [];
    }
  },
  async saveAll(cardsArr) {
    if (!cardsArr || cardsArr.length === 0) return true;
    try {
      let rows = cardsArr.map(cardToRow);
      let { error } = await supabaseClient.from('cards').upsert(rows, { onConflict: 'id' });
      if (error && /passcode/i.test(error.message || '')) {
        // Spalte fehlt in Supabase: ohne Kartencode erneut speichern, damit nichts verloren geht
        passcodeColumn = false;
        showToast('Kartencode nicht gespeichert – Spalte "passcode" in Supabase anlegen (siehe schema.sql)');
        rows = cardsArr.map(cardToRow);
        ({ error } = await supabaseClient.from('cards').upsert(rows, { onConflict: 'id' }));
      }
      if (error) { console.error('Speicherfehler', error); return false; }
      return true;
    } catch (e) {
      console.error('Speicherfehler', e);
      return false;
    }
  },
  async deleteCard(id) {
    try {
      const { error } = await supabaseClient.from('cards').delete().eq('id', id);
      if (error) { console.error('Löschfehler', error); return false; }
      return true;
    } catch (e) {
      console.error('Löschfehler', e);
      return false;
    }
  },
  async deleteCards(ids) {
    if (!ids || ids.length === 0) return [];
    const CHUNK_SIZE = 150;
    const deletedIds = [];
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      const batch = ids.slice(i, i + CHUNK_SIZE);
      try {
        const { error } = await supabaseClient.from('cards').delete().in('id', batch);
        if (!error) {
          deletedIds.push.apply(deletedIds, batch);
        } else {
          console.error('Löschfehler (Batch)', error);
        }
      } catch (e) {
        console.error('Löschfehler (Batch)', e);
      }
    }
    return deletedIds;
  },
  async loadLocations() {
    try {
      const { data, error } = await supabaseClient.from('locations').select('*').order('name', { ascending: true });
      if (error) { console.error('Ladefehler (Lagerorte)', error); return []; }
      return (data || []).map(function(r){ return r.name; });
    } catch (e) {
      console.error('Ladefehler (Lagerorte)', e);
      return [];
    }
  },
  async saveLocations(locs) {
    try {
      await supabaseClient.from('locations').delete().eq('user_id', currentUserId);
      if (locs.length > 0) {
        const rows = locs.map(function(name){ return { user_id: currentUserId, name: name }; });
        const { error } = await supabaseClient.from('locations').insert(rows);
        if (error) { console.error('Speicherfehler (Lagerorte)', error); return false; }
      }
      return true;
    } catch (e) {
      console.error('Speicherfehler (Lagerorte)', e);
      return false;
    }
  },
  async loadSettings() {
    try {
      const { data, error } = await supabaseClient.from('settings').select('*').eq('user_id', currentUserId).maybeSingle();
      if (error || !data) return null;
      return {
        lentWarningDays: data.lent_warning_days,
        offlineNoteText: data.offline_note_text || '',
        offlineNoteSavedAt: data.offline_note_saved_at || null,
        folderOrder: data.folder_order ? JSON.parse(data.folder_order) : [],
        folderVisible: data.folder_visible ? JSON.parse(data.folder_visible) : [],
        folderCardOrder: data.folder_card_order ? JSON.parse(data.folder_card_order) : {},
        folderBinder: data.folder_binder ? JSON.parse(data.folder_binder) : {}
      };
    } catch (e) {
      return null;
    }
  },
  async saveSettings(settingsObj) {
    try {
      const payload = { user_id: currentUserId, lent_warning_days: settingsObj.lentWarningDays };
      if(settingsObj.offlineNoteText !== undefined) payload.offline_note_text = settingsObj.offlineNoteText || null;
      if(settingsObj.offlineNoteSavedAt !== undefined) payload.offline_note_saved_at = settingsObj.offlineNoteSavedAt || null;
      if(settingsObj.folderOrder !== undefined) payload.folder_order = JSON.stringify(settingsObj.folderOrder || []);
      if(settingsObj.folderVisible !== undefined) payload.folder_visible = JSON.stringify(settingsObj.folderVisible || []);
      if(settingsObj.folderCardOrder !== undefined) payload.folder_card_order = JSON.stringify(settingsObj.folderCardOrder || {});
      const { error } = await supabaseClient.from('settings').upsert(payload, { onConflict: 'user_id' });
      if (error) { console.error('Speicherfehler (Einstellungen)', error); return false; }
      return true;
    } catch (e) {
      console.error('Speicherfehler (Einstellungen)', e);
      return false;
    }
  },
  // Binder-Konfiguration getrennt speichern, damit eine fehlende Spalte
  // die übrigen Einstellungen nie beeinträchtigt.
  async saveBinder(binderObj) {
    try {
      const payload = { user_id: currentUserId, folder_binder: JSON.stringify(binderObj || {}) };
      const { error } = await supabaseClient.from('settings').upsert(payload, { onConflict: 'user_id' });
      if (error) { console.error('Speicherfehler (Binder)', error); return false; }
      return true;
    } catch (e) {
      console.error('Speicherfehler (Binder)', e);
      return false;
    }
  }
};
async function persist(ids){
  let toSave;
  if(ids){
    const idSet = new Set(Array.isArray(ids) ? ids : [ids]);
    toSave = cards.filter(function(c){ return idSet.has(c.id); });
  } else {
    toSave = cards; // Fallback: volle Sammlung (nur falls ohne IDs aufgerufen)
  }
  const ok = await DataLayer.saveAll(toSave);
  if(ok) saveOfflineSnapshot();
  return ok;
}

function csvEscape(value){
  const s = (value===undefined || value===null) ? '' : String(value);
  if(/[",\n]/.test(s)){
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function exportCsv(){
  const headers = ['name','passcode','setCode','cardNumber','rarity','condition','quantity','value','archetype','box','isLent','lentTo','lentSince','saleStatus','salePrice'];
  const lines = [headers.join(',')];
  cards.forEach(function(c){
    lines.push(headers.map(function(h){ return csvEscape(c[h]); }).join(','));
  });
  const csv = lines.join('\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ygo-kartenarchiv-' + new Date().toISOString().slice(0,10) + '.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('CSV-Export gestartet');
}

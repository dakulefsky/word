'use strict';

const PORT = 43127;
const API = `http://127.0.0.1:${PORT}`;
const $ = (id) => document.getElementById(id);
let savedToken = null;
let pendingSelection = null;
let latestBooks = [];

function setText(id, text) { $(id).textContent = text || ''; }
function showSelection(item) {
  pendingSelection = item;
  $('selection').textContent = item?.text || 'עדיין לא נבחר טקסט.';
  $('selection').classList.toggle('muted', !item?.text);
  setText('selection-source', [item?.bookTitle, item?.reference].filter(Boolean).join(' · '));
  $('send').disabled = !item?.text;
}

async function readStream(stream) {
  let meta = null, body = '';
  for await (const chunk of stream) {
    if (chunk.type === 'response') meta = chunk;
    else if (chunk.type === 'data') body += chunk.body;
  }
  let data = {};
  try { data = body ? JSON.parse(body) : {}; } catch { throw new Error('Ktav returned an invalid response.'); }
  if (!meta?.ok) throw new Error(data.error || `Ktav connection failed (${meta?.status ?? 'no response'}).`);
  return data;
}

async function localRequest(path, payload, token, method = 'POST') {
  return readStream(Otzaria.call('network.fetchStream', {
    url: API + path,
    method,
    headers: {
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(method === 'POST' ? { body: JSON.stringify(payload) } : {}),
    timeoutMs: 12000
  }));
}

async function pair() {
  const code = $('pair-code').value.trim();
  if (!/^\d{6}$/.test(code)) { setText('pair-status', 'הזן קוד בן 6 ספרות.'); return; }
  setText('pair-status', 'מתחבר…');
  try {
    const result = await localRequest('/pair', { code });
    if (!result.token) throw new Error('לא התקבל אסימון חיבור.');
    savedToken = result.token;
    await Otzaria.call('storage.set', { key: 'ktavBridgeToken', value: savedToken });
    $('pair-code').value = '';
    setText('pair-status', 'החיבור לכתב הושלם בהצלחה.');
    $('connection').textContent = 'מחובר לכתב';
    if (pendingSelection?.text) await sendSelection();
  } catch (error) {
    setText('pair-status', error.message || 'החיבור נכשל. ודא שכתב פתוח ונסה שוב.');
  }
}

async function sendSelection() {
  if (!pendingSelection?.text) return;
  if (!savedToken) { setText('send-status', 'תחילה יש לחבר את כתב באמצעות קוד החיבור.'); return; }
  $('send').disabled = true;
  setText('send-status', 'שולח לכתב…');
  try {
    await localRequest('/v1/selection', {
      text: pendingSelection.text,
      bookTitle: pendingSelection.bookTitle || '',
      bookId: pendingSelection.bookId || '',
      reference: pendingSelection.reference || '',
      sourceApp: 'Otzaria'
    }, savedToken);
    setText('send-status', 'נשלח לכתב.');
  } catch (error) {
    setText('send-status', error.message || 'לא ניתן לשלוח לכתב.');
    if (/401|403|unauthorized/i.test(error.message || '')) {
      savedToken = null;
      await Otzaria.call('storage.remove', { key: 'ktavBridgeToken' });
      $('connection').textContent = 'נדרש חיבור מחדש';
    }
  } finally {
    $('send').disabled = !pendingSelection?.text;
  }
}

async function searchBooks() {
  const query = $('book-query').value.trim();
  if (query.length < 2) { setText('books', 'הקלד לפחות שתי אותיות.'); return; }
  $('search').disabled = true;
  setText('books', 'מחפש בספריית אוצריא…');
  try {
    const res = await Otzaria.call('library.findBooks', { query, limit: 15 });
    if (!res.success) throw new Error(res.error?.message || 'החיפוש נכשל.');
    latestBooks = Array.isArray(res.data) ? res.data : [];
    $('books').replaceChildren();
    if (!latestBooks.length) { setText('books', 'לא נמצאו ספרים.'); return; }
    latestBooks.forEach((book) => {
      const button = document.createElement('button');
      button.className = 'book';
      const title = document.createElement('span');
      title.textContent = book.title || book.bookId || 'ספר';
      const hint = document.createElement('small');
      hint.textContent = 'פתח באוצריא';
      button.append(title, hint);
      button.addEventListener('click', async () => {
        const opened = await Otzaria.call('reader.openBook', { bookId: book.bookId, index: 0 });
        setText('books', opened.success && opened.data ? 'הספר נפתח באוצריא.' : 'לא ניתן לפתוח את הספר.');
      });
      $('books').append(button);
    });
  } catch (error) { setText('books', error.message || 'החיפוש נכשל.'); }
  finally { $('search').disabled = false; }
}

async function boot() {
  try {
    const stored = await Otzaria.call('storage.get', { key: 'ktavBridgeToken' });
    savedToken = stored.success ? stored.data : null;
    $('connection').textContent = savedToken ? 'מחובר לכתב' : 'לא מחובר';
    if (savedToken) {
      try {
        await localRequest('/health', {}, null, 'GET');
      } catch {
        $('connection').textContent = 'כתב אינו פועל';
      }
    }
  } catch (error) {
    $('connection').textContent = 'שגיאת חיבור';
  }

  await Otzaria.call('reader.addContextMenuItem', {
    id: 'send-to-ktav',
    label: 'שלח לכתב',
    icon: 'document_24_regular',
    openPlugin: true,
    contexts: ['reader-selection', 'reader-page-shape-selection', 'reader-commentary-selection', 'reader-pdf-selection']
  });
}

Otzaria.on('plugin.boot', boot);
Otzaria.on('reader.context_menu_item_clicked', async (payload) => {
  const selection = payload?.selection || {};
  const text = payload?.selectedText || selection.selectedText || selection.text || '';
  if (!text.trim()) return;
  showSelection({
    text,
    bookTitle: payload?.currentBook || payload?.bookTitle || selection.currentBook || '',
    bookId: payload?.currentBookId || payload?.bookId || selection.bookId || '',
    reference: payload?.currentRef || selection.currentRef || ''
  });
  if (savedToken) await sendSelection();
});

$('pair').addEventListener('click', pair);
$('send').addEventListener('click', sendSelection);
$('search').addEventListener('click', searchBooks);
$('book-query').addEventListener('keydown', (event) => { if (event.key === 'Enter') searchBooks(); });

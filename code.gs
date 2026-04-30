const CONFIG = {
  SENDER_EMAIL: 'gemini-notes@google.com',
  PROCESSED_LABEL: 'GAS/MtgNotes/Processed',
  WARN_THRESHOLD: 0.8,
};

function aggregateMeetingNotes() {
  const yesterday = getYesterdayRange();
  const threads = searchMeetingEmails(yesterday.start, yesterday.end);

  if (threads.length === 0) {
    console.log('No meeting notes found for yesterday.');
    return;
  }

  const notes = extractNotesFromThreads(threads);
  appendToDoc(notes, yesterday.label);
  markAsProcessed(threads);
  checkDocSizeAndNotify();
  console.log(`Done. Appended ${notes.length} note(s) to Doc.`);
}

function getYesterdayRange() {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);

  const fmt = (d) =>
    `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;

  return { start, end, label: fmt(start) };
}

function getDocId() {
  const docId = PropertiesService.getScriptProperties().getProperty('TARGET_DOC_ID');
  if (!docId) throw new Error('TARGET_DOC_ID not set. Set it in Project Settings > Script Properties.');
  return docId;
}

function searchMeetingEmails(start, end) {
  const fmt = (d) =>
    `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  const query = `from:${CONFIG.SENDER_EMAIL} after:${fmt(start)} before:${fmt(end)} -label:${CONFIG.PROCESSED_LABEL}`;
  console.log('Gmail query:', query);
  return GmailApp.search(query);
}

function extractNotesFromThreads(threads) {
  const notes = [];
  threads.forEach((thread) => {
    thread.getMessages().forEach((message) => {
      notes.push({
        subject: message.getSubject(),
        receivedAt: message.getDate(),
        docsLinks: extractDocsLinks(message.getPlainBody()),
        body: sanitizeBody(message.getPlainBody()),
      });
    });
  });
  return notes.sort((a, b) => a.receivedAt - b.receivedAt);
}

function extractDocsLinks(body) {
  const regex = /https:\/\/docs\.google\.com\/document\/d\/[a-zA-Z0-9_-]+[^\s]*/g;
  return body.match(regex) || [];
}

function sanitizeBody(body) {
  return body
    .replace(/[-]{3,}/g, '')
    .replace(/このメールはGoogle Meet.*$/ms, '')
    .replace(/You received this email.*$/ms, '')
    .trim();
}

function appendToDoc(notes, dateLabel) {
  const doc = DocumentApp.openById(getDocId());
  const body = doc.getBody();

  const heading = body.appendParagraph(`📅 ${dateLabel}`);
  heading.setHeading(DocumentApp.ParagraphHeading.HEADING1);

  notes.forEach((note, index) => {
    const titlePara = body.appendParagraph(`【${index + 1}】${note.subject}`);
    titlePara.setHeading(DocumentApp.ParagraphHeading.HEADING2);

    body.appendParagraph(
      `受信: ${Utilities.formatDate(note.receivedAt, Session.getScriptTimeZone(), 'HH:mm')}`
    ).setItalic(true);

    if (note.docsLinks.length > 0) {
      body.appendParagraph('📄 議事録リンク:').setBold(true);
      note.docsLinks.forEach((link) => body.appendParagraph(link).setLinkUrl(link));
    }

    if (note.body.length > 100) {
      body.appendParagraph('📝 内容:').setBold(true);
      body.appendParagraph(note.body);
    }

    body.appendParagraph('─'.repeat(30)).setForegroundColor('#cccccc');
  });

  doc.saveAndClose();
}

function markAsProcessed(threads) {
  console.log('Getting label...');
  let label = GmailApp.getUserLabelByName(CONFIG.PROCESSED_LABEL);
  console.log('Label:', label);
  
  if (!label) {
    console.log('Creating label...');
    label = GmailApp.createLabel(CONFIG.PROCESSED_LABEL); // ← ここ？
  }
  
  console.log('Adding label to threads...');
  threads.forEach((thread) => label.addToThread(thread)); // ← それともここ？
}

function importAllPastNotes() {
  const threads = GmailApp.search(
    `from:${CONFIG.SENDER_EMAIL} -label:${CONFIG.PROCESSED_LABEL}`
  );

  if (threads.length === 0) {
    console.log('No past notes found.');
    return;
  }

  // 日付ごとにグループ化
  const byDate = {};
  threads.forEach((thread) => {
    thread.getMessages().forEach((message) => {
      const label = formatDateLabel(message.getDate());
      if (!byDate[label]) byDate[label] = [];
      byDate[label].push({
        subject: message.getSubject(),
        receivedAt: message.getDate(),
        docsLinks: extractDocsLinks(message.getPlainBody()),
        body: sanitizeBody(message.getPlainBody()),
      });
    });
  });

  // 日付昇順で書き込み
  Object.keys(byDate)
    .sort()
    .forEach((dateLabel) => {
      const notes = byDate[dateLabel].sort((a, b) => a.receivedAt - b.receivedAt);
      appendToDoc(notes, dateLabel);
    });

  markAsProcessed(threads);
  console.log(`Done. Imported ${threads.length} thread(s).`);
}

function formatDateLabel(date) {
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}`;
}

function clearDoc() {
  const doc = DocumentApp.openById(getDocId());
  doc.getBody().clear();
  doc.saveAndClose();
  console.log('Doc cleared.');
}

function checkDocSize() {
  const doc = DocumentApp.openById(getDocId());
  const count = doc.getBody().getText().length;
  console.log(`Current char count: ${count} / 1,000,000 (${(count / 10000).toFixed(1)}%)`);
}

function checkDocSizeAndNotify() {
  const doc = DocumentApp.openById(getDocId());
  const count = doc.getBody().getText().length;
  const ratio = count / 1000000;

  console.log(`Char count: ${count} / 1,000,000 (${(ratio * 100).toFixed(1)}%)`);

  if (ratio >= CONFIG.WARN_THRESHOLD) {
    notifySlackDM(
      `⚠️ 議事録まとめDocの文字数が ${(ratio * 100).toFixed(1)}% に達しました。\n` +
      `現在: ${count.toLocaleString()} / 1,000,000 文字\n` +
      `<https://docs.google.com/document/d/${getDocId()}|Docを開く>`
    );
  }
}

function notifySlackDM(text) {
  const token = PropertiesService.getScriptProperties().getProperty('SLACK_BOT_TOKEN');
  const userId = PropertiesService.getScriptProperties().getProperty('SLACK_USER_ID');

  if (!token || !userId) throw new Error('SLACK_BOT_TOKEN or SLACK_USER_ID not set.');

  const res = UrlFetchApp.fetch('https://slack.com/api/chat.postMessage', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: `Bearer ${token}` },
    payload: JSON.stringify({ channel: userId, text }),
  });

  const json = JSON.parse(res.getContentText());
  if (!json.ok) throw new Error(`Slack API error: ${json.error}`);
  console.log('Slack DM sent.');
}

function setupTrigger() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'aggregateMeetingNotes')
    .forEach((t) => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('aggregateMeetingNotes')
    .timeBased()
    .everyDays(1)
    .atHour(7)
    .create();

  console.log('Trigger set: aggregateMeetingNotes runs daily at 7am.');
}

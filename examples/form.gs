// Bound to the Google Form. Script Properties: ENDPOINT, FORM_SECRET, START_AT.
// Run install() once to create this integration's triggers without duplicates.
function install() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ENDPOINT') || !props.getProperty('FORM_SECRET') || isNaN(Date.parse(props.getProperty('START_AT')))) throw new Error('Cần ENDPOINT, FORM_SECRET và START_AT hợp lệ');
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (['receiveOrder', 'reconcile'].indexOf(trigger.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('receiveOrder').forForm(FormApp.getActiveForm()).onFormSubmit().create();
  ScriptApp.newTrigger('reconcile').timeBased().everyMinutes(5).create();
  syncCatalog();
}
function catalog() {
  return FormApp.getActiveForm().getItems().map(function(item) {
    const type = String(item.getType());
    let choices = [];
    if (type === 'MULTIPLE_CHOICE') choices = item.asMultipleChoiceItem().getChoices().map(function(c) { return c.getValue(); });
    if (type === 'LIST') choices = item.asListItem().getChoices().map(function(c) { return c.getValue(); });
    if (type === 'CHECKBOX') choices = item.asCheckboxItem().getChoices().map(function(c) { return c.getValue(); });
    return {itemId: String(item.getId()), title: item.getTitle(), type: type, choices: choices};
  });
}
function post(suffix, payload) {
  const config = PropertiesService.getScriptProperties();
  const response = UrlFetchApp.fetch(config.getProperty('ENDPOINT').replace(/\/$/, '') + suffix, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: {Authorization: 'Bearer ' + config.getProperty('FORM_SECRET')}, payload: JSON.stringify(payload)
  });
  if (response.getResponseCode() !== 200) throw new Error('Đồng bộ chưa thành công: ' + response.getResponseCode());
  return JSON.parse(response.getContentText());
}
function syncCatalog() {
  const form = FormApp.getActiveForm();
  post('/catalog', {formId: form.getId(), formTitle: form.getTitle(), catalog: catalog()});
}
function receiveOrder(event) { sendResponse(event.response); }
function sendResponse(response) {
  const form = FormApp.getActiveForm(), config = PropertiesService.getScriptProperties();
  const answers = response.getItemResponses().map(function(answer) {
    const item = answer.getItem(), value = answer.getResponse();
    return {itemId: String(item.getId()), title: item.getTitle(), type: String(item.getType()), value: Array.isArray(value) ? value.map(String) : String(value)};
  });
  post('', {schemaVersion: 1, formId: form.getId(), formTitle: form.getTitle(), responseId: response.getId(), submittedAt: response.getTimestamp().toISOString(), answers: answers, catalog: catalog()});
  // Preserve private Drive originals; copy supported images into the private web bucket.
  answers.filter(function(a) { return a.type === 'FILE_UPLOAD'; }).forEach(function(a) {
    const ids = Array.isArray(a.value) ? a.value : [a.value];
    ids.filter(Boolean).forEach(function(fileId) {
      const file = DriveApp.getFileById(fileId), blob = file.getBlob(), mime = blob.getContentType();
      if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mime) < 0 || file.getSize() > 3 * 1024 * 1024) {
        console.warn('Minh chứng chưa sao chép: định dạng không hỗ trợ hoặc vượt 3 MB. Phản hồi gốc vẫn được giữ.');
        return;
      }
      const url = config.getProperty('ENDPOINT').replace(/\/$/, '') + '/evidence?formId=' + encodeURIComponent(form.getId()) + '&responseId=' + encodeURIComponent(response.getId()) + '&fileId=' + encodeURIComponent(fileId);
      const result = UrlFetchApp.fetch(url, {method: 'post', contentType: mime, payload: blob, muteHttpExceptions: true, headers: {Authorization: 'Bearer ' + config.getProperty('FORM_SECRET')}});
      if (result.getResponseCode() !== 200) throw new Error('Chưa sao chép được minh chứng: ' + result.getResponseCode());
    });
  });
}
function reconcile() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const config = PropertiesService.getScriptProperties(), start = config.getProperty('START_AT');
    if (!start || isNaN(Date.parse(start))) throw new Error('Cần START_AT hợp lệ');
    syncCatalog();
    // Full rotating sweep detects missed submissions AND customer edits. Advance only
    // after a response and its supported evidence have been acknowledged.
    const responses = FormApp.getActiveForm().getResponses(new Date(start)).sort(function(a,b) {
      return a.getTimestamp().getTime() - b.getTimestamp().getTime() || String(a.getId()).localeCompare(String(b.getId()));
    });
    let offset = Number(config.getProperty('SWEEP_OFFSET') || 0);
    if (offset >= responses.length) offset = 0;
    const deadline = Date.now() + 240000;
    let sent = 0;
    while (offset < responses.length && sent < 25 && Date.now() < deadline) {
      sendResponse(responses[offset]); offset++; sent++;
      config.setProperty('SWEEP_OFFSET', String(offset));
    }
    if (offset >= responses.length) config.setProperty('SWEEP_OFFSET', '0');
  } finally { lock.releaseLock(); }
}

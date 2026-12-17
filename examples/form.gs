function receiveOrder(event) {
  const properties = PropertiesService.getScriptProperties();
  const fields = Object.fromEntries(event.response.getItemResponses().map(item =>
    [item.getItem().getTitle(), item.getResponse()]));
  const mode = {'Đến lấy':'pickup','Nội thành TP.HCM':'local','Ngoại thành / liên tỉnh':'carrier'}[fields['Hình thức nhận']];
  UrlFetchApp.fetch(properties.getProperty('ENDPOINT'), {
    method:'post',contentType:'application/json',
    headers:{Authorization:'Bearer '+properties.getProperty('FORM_SECRET')},
    payload:JSON.stringify({r:event.response.getId(),n:fields['Người nhận'],p:String(fields['Số điện thoại']),q:Number(fields['Số quyển']),m:mode,a:fields['Địa chỉ']||'',proof_url:fields['Minh chứng']?String(fields['Minh chứng']):null})
  });
}

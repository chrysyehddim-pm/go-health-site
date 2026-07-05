const CMS = Object.freeze({
  sourceSheets: [
    '01_網站設定',
    '02_頁面區塊',
    '03_服務特色',
    '04_活動場次',
    '05_注意事項',
    '06_活動步驟',
    '07_人物介紹'
  ],
  snapshotPrefix: '__PUBLISHED_',
  infoSheet: '__PUBLISH_INFO',
  logSheet: '90_發布紀錄',
  publishableStatus: '可發布',
  timezone: 'Asia/Taipei'
});

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('GO HEALTH CMS')
    .addItem('檢查草稿', 'checkDraft')
    .addItem('發布正式版本', 'publishSite')
    .addSeparator()
    .addItem('查看最後發布資訊', 'showPublishInfo')
    .addToUi();
}

function checkDraft() {
  const result = validateDraft_();
  const message = result.errors.length
    ? `無法發布，共 ${result.errors.length} 項需處理：\n\n${result.errors.slice(0, 20).join('\n')}`
    : `檢查通過，共 ${result.rowCount} 筆內容可建立正式版本。`;
  SpreadsheetApp.getUi().alert('GO HEALTH CMS 檢查結果', message, SpreadsheetApp.getUi().ButtonSet.OK);
  return result;
}

function publishSite() {
  const ui = SpreadsheetApp.getUi();
  const validation = validateDraft_();
  if (validation.errors.length) {
    ui.alert(
      '發布已取消',
      `請先處理以下問題：\n\n${validation.errors.slice(0, 20).join('\n')}`,
      ui.ButtonSet.OK
    );
    return;
  }

  const response = ui.alert(
    '確認發布',
    `即將建立 ${validation.rowCount} 筆內容的正式快照。\n這不會自動上傳 AWS S3。`,
    ui.ButtonSet.OK_CANCEL
  );
  if (response !== ui.Button.OK) return;

  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.getActive();
    const version = nextVersion_(ss);
    CMS.sourceSheets.forEach(name => snapshotSheet_(ss, name));

    const publishedAt = new Date();
    const publisher = Session.getActiveUser().getEmail() || '未提供';
    writePublishInfo_(ss, version, publishedAt, publisher, validation.rowCount);
    appendPublishLog_(ss, version, publishedAt, publisher, validation.rowCount, '通過');

    ui.alert(
      '發布完成',
      `已建立正式內容快照 ${version}。\n下一階段將由 GitHub 產生部署壓縮檔。`,
      ui.ButtonSet.OK
    );
  } finally {
    lock.releaseLock();
  }
}

function showPublishInfo() {
  const ss = SpreadsheetApp.getActive();
  const sheet = ss.getSheetByName(CMS.infoSheet);
  if (!sheet || sheet.getLastRow() < 2) {
    SpreadsheetApp.getUi().alert('尚未建立任何正式版本。');
    return;
  }
  const values = sheet.getRange(2, 1, 1, 5).getDisplayValues()[0];
  SpreadsheetApp.getUi().alert(
    '最後發布資訊',
    `版本：${values[0]}\n發布時間：${values[1]}\n發布人：${values[2]}\n內容筆數：${values[3]}\n狀態：${values[4]}`,
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function doGet() {
  const ss = SpreadsheetApp.getActive();
  const info = getPublishInfo_(ss);
  if (!info) {
    return jsonResponse_({ ok: false, error: 'No published version' });
  }
  return jsonResponse_({
    ok: true,
    version: info.version,
    publishedAt: info.publishedAt,
    publisher: info.publisher,
    content: buildPublishedPayload_(ss)
  });
}

function validateDraft_() {
  const ss = SpreadsheetApp.getActive();
  const errors = [];
  let rowCount = 0;

  CMS.sourceSheets.forEach(sheetName => {
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      errors.push(`缺少工作表：${sheetName}`);
      return;
    }
    const table = readTable_(sheet);
    const ids = new Set();
    table.rows.forEach((row, index) => {
      const rowNo = index + 2;
      const firstValue = String(row[table.headers[0]] || '').trim();
      if (!firstValue) return;
      rowCount += 1;

      if (ids.has(firstValue)) errors.push(`${sheetName} 第 ${rowNo} 列：代碼重複 ${firstValue}`);
      ids.add(firstValue);

      const status = String(row['內容狀態'] || '').trim();
      const enabled = row['顯示開關'];
      if (enabled === true && status !== CMS.publishableStatus) {
        errors.push(`${sheetName} 第 ${rowNo} 列：已開啟顯示，但內容狀態不是「可發布」`);
      }

      Object.keys(row).forEach(header => {
        const value = String(row[header] == null ? '' : row[header]).trim();
        if (value.toUpperCase() === 'TBD') {
          errors.push(`${sheetName} 第 ${rowNo} 列「${header}」：不可保留 TBD`);
        }
      });
    });
  });

  const settings = ss.getSheetByName('01_網站設定');
  if (settings) {
    const table = readTable_(settings);
    const values = Object.fromEntries(table.rows.map(row => [row['設定項目'], row['設定值']]));
    // 正式網址與分享圖可在網站正式上線前補齊，不阻擋 CMS 先建立內容快照。
    ['site_name', 'language', 'timezone', 'default_seo_title', 'default_meta_description']
      .forEach(key => {
        if (!String(values[key] || '').trim()) errors.push(`01_網站設定：${key} 尚未填寫`);
      });
  }

  return { errors: Array.from(new Set(errors)), rowCount };
}

function snapshotSheet_(ss, sourceName) {
  const source = ss.getSheetByName(sourceName);
  const targetName = `${CMS.snapshotPrefix}${sourceName}`;
  let target = ss.getSheetByName(targetName);
  if (!target) target = ss.insertSheet(targetName);

  target.clear({ contentsOnly: true });
  const rows = source.getLastRow();
  const columns = source.getLastColumn();
  if (rows && columns) {
    const values = source.getRange(1, 1, rows, columns).getValues();
    target.getRange(1, 1, rows, columns).setValues(values);
  }
  target.hideSheet();
}

function nextVersion_(ss) {
  const info = getPublishInfo_(ss);
  const current = info ? Number(String(info.version).replace(/^v/, '')) || 0 : 0;
  return `v${current + 1}`;
}

function writePublishInfo_(ss, version, date, publisher, rowCount) {
  let sheet = ss.getSheetByName(CMS.infoSheet);
  if (!sheet) sheet = ss.insertSheet(CMS.infoSheet);
  sheet.clear({ contentsOnly: true });
  sheet.getRange(1, 1, 2, 5).setValues([
    ['version', 'published_at', 'publisher', 'row_count', 'status'],
    [version, date, publisher, rowCount, 'published']
  ]);
  sheet.hideSheet();
}

function getPublishInfo_(ss) {
  const sheet = ss.getSheetByName(CMS.infoSheet);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const row = sheet.getRange(2, 1, 1, 5).getValues()[0];
  return { version: row[0], publishedAt: row[1], publisher: row[2], rowCount: row[3], status: row[4] };
}

function appendPublishLog_(ss, version, date, publisher, rowCount, result) {
  const sheet = ss.getSheetByName(CMS.logSheet);
  if (!sheet) throw new Error(`缺少工作表：${CMS.logSheet}`);
  sheet.appendRow([version, date, '', publisher, rowCount, result, '', '', '']);
}

function buildPublishedPayload_(ss) {
  const settingsRows = publishedTable_(ss, '01_網站設定');
  const settings = Object.fromEntries(
    settingsRows
      .filter(row => row['內容狀態'] === CMS.publishableStatus)
      .map(row => [row['設定項目'], row['設定值']])
  );

  return {
    meta: settings,
    sections: mapRows_(publishedTable_(ss, '02_頁面區塊'), {
      section_id: '區塊代碼', section_name: '區塊名稱', enabled: '顯示開關',
      display_order: '排序', title: '主標題', subtitle: '副標題', body: '內文',
      cta_text: '按鈕文字', cta_url: '按鈕連結', desktop_image: '桌機圖片',
      mobile_image: '手機圖片', status: '內容狀態', publish_at: '預約上架', expire_at: '預約下架'
    }),
    features: mapRows_(publishedTable_(ss, '03_服務特色'), {
      feature_id: '特色代碼', title: '標題', subtitle: '副標題', body: '說明',
      icon: '圖示', enabled: '顯示開關', display_order: '排序', status: '內容狀態'
    }),
    events: mapRows_(publishedTable_(ss, '04_活動場次'), {
      event_id: '活動代碼', event_type: '活動類型', title: '活動標題', date: '顯示日期',
      start_date: '開始日期', end_date: '結束日期', time: '時間說明', location: '地點名稱',
      address: '地址', map_url: '地圖連結', description: '活動說明', cta_text: '按鈕文字',
      cta_url: '按鈕連結', enabled: '顯示開關', display_order: '排序', status: '內容狀態'
    }),
    notices: mapRows_(publishedTable_(ss, '05_注意事項'), {
      notice_id: '注意事項代碼', category: '分類', title: '標題', content: '內容',
      display_order: '排序', status: '內容狀態', enabled: '顯示開關'
    }),
    campaign_steps: mapRows_(publishedTable_(ss, '06_活動步驟'), {
      step_id: '步驟代碼', step_label: '步驟標示', title: '標題', subtitle: '副標題', body: '說明',
      cta_text: '按鈕文字', cta_url: '按鈕連結', icon: '圖示', display_order: '排序',
      enabled: '顯示開關', status: '內容狀態'
    }),
    kol_profiles: mapRows_(publishedTable_(ss, '07_人物介紹'), {
      kol_id: '人物代碼', name: '姓名', title: '身分／頭銜', description: '介紹',
      cta_text: '按鈕文字', cta_url: '按鈕連結', image: '圖片', display_order: '排序',
      enabled: '顯示開關', status: '內容狀態'
    })
  };
}

function publishedTable_(ss, sourceName) {
  const sheet = ss.getSheetByName(`${CMS.snapshotPrefix}${sourceName}`);
  if (!sheet) return [];
  return readTable_(sheet).rows.filter(row => row['內容狀態'] === CMS.publishableStatus);
}

function mapRows_(rows, mapping) {
  return rows.map(row => {
    const output = {};
    Object.keys(mapping).forEach(key => output[key] = row[mapping[key]] == null ? '' : row[mapping[key]]);
    if (output.status === CMS.publishableStatus) output.status = 'live';
    return output;
  });
}

function readTable_(sheet) {
  const rows = sheet.getLastRow();
  const columns = sheet.getLastColumn();
  if (!rows || !columns) return { headers: [], rows: [] };
  const values = sheet.getRange(1, 1, rows, columns).getValues();
  const headers = values[0].map(value => String(value).trim());
  return {
    headers,
    rows: values.slice(1).map(valuesRow => Object.fromEntries(headers.map((header, i) => [header, valuesRow[i]])))
  };
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

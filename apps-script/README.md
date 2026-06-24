# GO HEALTH CMS Apps Script

這個程式為 `GO HEALTH_SITE` Google Sheet 提供：

- 草稿檢查
- 正式發布確認
- 版本化的已發布快照
- 發布紀錄
- 只讀的正式內容 JSON 端點

Google Sheet 自動儲存不會更改已發布快照。只有執行「GO HEALTH CMS → 發布正式版本」才會建立新版本。

網站端會優先讀取 Published API；若端點暫時無法連線，則使用網站包內的 `content.json`，避免頁面變成空白。

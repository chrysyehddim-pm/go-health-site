# GO HEALTH 活動網站測試工作區

這是 GO HEALTH 活動網站的 Codex 測試用工作區。

目前網站內容：
- 活動頁 HTML / CSS / JS
- 文案優先讀取 Google Sheet CMS 的 Published API
- API 無法連線時，自動改用專案內的 `content.json`
- 圖片素材放在 `assets` 資料夾

內容更新流程：
1. 在 Google Sheet 編輯草稿。
2. 執行「GO HEALTH CMS → 檢查草稿」。
3. 執行「GO HEALTH CMS → 發布正式版本」。
4. 網站重新載入後讀取新的 Published 快照；不需要重新產生 `content.json`。

重要原則：
1. 網站文案以 Google Sheet CMS 為主要來源。
2. 若需要調整文案，優先調整對應的 Google Sheet 欄位，不要硬寫死在 HTML。
3. 修改前請先列出計畫。
4. 修改後請列出改了哪些檔案、為什麼改。
5. 不要直接 push 到 GitHub，除非我明確要求。

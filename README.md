# AI 网页翻译

Chrome/Edge 浏览器插件：手动触发，AI 翻译网页正文，可一键切换原文/译文。

## 开发

- `npm test`：单元测试
- `npx playwright test`：端到端测试（需先 `npm i -D @playwright/test` 与 `npx playwright install chromium`）

## 加载扩展

1. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
2. 开启"开发者模式"
3. 点击"加载已解压的扩展程序"，选择本项目目录
4. 在扩展设置页配置 API 地址、Key、模型

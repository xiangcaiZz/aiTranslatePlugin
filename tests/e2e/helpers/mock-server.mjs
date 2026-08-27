import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 8787);
let requestCount = 0;
let lastTexts = [];
const markerCounts = {};

function fixture(paragraphs) {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>文章</title></head>
<body>
  <nav>导航栏</nav>
  <article id="main">
    <h1>标题</h1>
    ${paragraphs}
    <pre><code>const x = 1;</code></pre>
    <img alt="图片说明" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
    <p style="display:none">隐藏文本</p>
    <p translate="no">不翻译的段落</p>
  </article>
</body></html>`;
}

const FIXTURES = {
  '/article': fixture('<p>第一段正常文本。</p><p>第二段正常文本。</p><p>重复段落内容。</p><p>重复段落内容。</p>'),
  '/article429': fixture('<p>第一段 TRIGGER_429。</p><p>第二段正常文本。</p>'),
  '/article-badjson': fixture('<p>第一段正常文本。</p><p>第二段正常文本。</p><p>第三段 TRIGGER_BAD_JSON ' + '甲'.repeat(2400) + '</p>')
};

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && FIXTURES[req.url]) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(FIXTURES[req.url]);
    return;
  }
  if (req.method === 'GET' && req.url === '/count') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ count: requestCount, lastTexts }));
    return;
  }
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    requestCount++;
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const parsed = JSON.parse(body);
      const jsonMatch = parsed.messages[1].content.match(/\[[\s\S]*\]/);
      const texts = JSON.parse(jsonMatch[0]);
      lastTexts = texts;
      const auth = req.headers.authorization;
      if (auth !== 'Bearer sk-test-valid') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'invalid key' } }));
        return;
      }
      if (texts.some((t) => t.includes('TRIGGER_429'))) {
        markerCounts['429'] = (markerCounts['429'] || 0) + 1;
        if (markerCounts['429'] <= 2) {
          res.writeHead(429, { 'Retry-After': '1', 'Content-Type': 'application/json' });
          res.end('{}');
          return;
        }
      }
      if (texts.some((t) => t.includes('TRIGGER_BAD_JSON'))) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: '这不是 JSON' } }] }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(texts.map((t) => `【译】${t}`)) } }]
      }));
    });
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(PORT, '127.0.0.1', () => console.log(`mock server on ${PORT}`));

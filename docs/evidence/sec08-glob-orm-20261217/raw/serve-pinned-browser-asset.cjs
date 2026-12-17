const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');

const { resolve } = require('node:path');
const [directory, assetPath] = process.argv.slice(2);
const portFile = resolve(directory, 'port');
const host = 'cdn.jsdelivr.net';
const script = '/npm/@tabler/core@1.5.1/dist/js/tabler.min.js';
const asset = fs.readFileSync(assetPath);
const digest = createHash('sha256').update(asset).digest('hex');
let served = 0;
const tls = https.createServer({
  key: fs.readFileSync(resolve(directory, 'key.pem')),
  cert: fs.readFileSync(resolve(directory, 'cert.pem')),
}, (req, res) => {
  if (req.method === 'GET' && req.headers.host === host && req.url === script) {
    served++;
    res.writeHead(200, { 'content-type': 'application/javascript', 'content-length': asset.length });
    res.end(asset);
  } else {
    res.writeHead(403).end();
  }
});
const proxy = http.createServer((_req, res) => res.writeHead(403).end());
proxy.on('connect', (req, client, head) => {
  client.on('error', () => client.destroy());
  if (req.url !== host + ':443') {
    client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }
  const agent = net.connect(tls.address().port, '127.0.0.1', () => {
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length) agent.write(head);
    client.pipe(agent);
    agent.pipe(client);
  });
  agent.on('error', () => client.destroy());
});
tls.listen(0, '127.0.0.1', () => proxy.listen(0, '127.0.0.1', () => {
  fs.writeFileSync(portFile, String(proxy.address().port));
  console.log('tabler_asset_sha256=' + digest);
}));
process.on('SIGTERM', () => {
  console.log('pinned_local_asset_requests=' + served);
  assert.ok(served > 0);
  process.exit(0);
});

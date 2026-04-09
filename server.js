const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 7001);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = __dirname;
const APP_DIR = process.env.APP_DIR || 'cryptpad';
const APP_ROOT = path.resolve(ROOT, APP_DIR);
const SHARE_ROOT = path.resolve(ROOT, 'appshare');
const KNOWN_APP_PORTS = {
  cryptpad: Number(process.env.CRYPTPAD_PORT || 7001),
  webmail: Number(process.env.WEBMAIL_PORT || 7002),
  xwiki: Number(process.env.XWIKI_PORT || 7003)
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function send(res, statusCode, body, contentType) {
  res.writeHead(statusCode, { 'Content-Type': contentType || 'text/plain; charset=utf-8' });
  res.end(body);
}

function resolvePath(urlPath) {
  const clean = decodeURIComponent((urlPath || '/').split('?')[0]);
  const requested = clean === '/' ? '/index.html' : clean;

  if (requested.startsWith('/appshare/')) {
    const sharedRelativePath = requested.slice('/appshare/'.length);
    const sharedAbsolutePath = path.resolve(SHARE_ROOT, sharedRelativePath);
    if (!sharedAbsolutePath.startsWith(SHARE_ROOT)) {
      return null;
    }
    return sharedAbsolutePath;
  }

  const appRelativePath = requested.replace(/^\//, '');
  const appAbsolutePath = path.resolve(APP_ROOT, appRelativePath);

  if (!appAbsolutePath.startsWith(APP_ROOT)) {
    return null;
  }

  return appAbsolutePath;
}

const server = http.createServer((req, res) => {
  const filePath = resolvePath(req.url || '/');
  if (!filePath) {
    send(res, 400, 'Bad Request');
    return;
  }

  fs.stat(filePath, (statErr, stats) => {
    if (statErr) {
      send(res, 404, 'Not Found');
      return;
    }

    const targetPath = stats.isDirectory() ? path.join(filePath, 'index.html') : filePath;
    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(targetPath, (readErr, data) => {
      if (readErr) {
        send(res, 404, 'Not Found');
        return;
      }

      send(res, 200, data, contentType);
    });
  });
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`Server running at http://${HOST}:${PORT}/\n`);
  process.stdout.write('Serving app at /: ' + APP_DIR + '\n');
  process.stdout.write('Shared protocol at /appshare/\n');
  process.stdout.write('Known app ports:\n');
  Object.keys(KNOWN_APP_PORTS).forEach((appId) => {
    process.stdout.write(`- ${appId}: http://localhost:${KNOWN_APP_PORTS[appId]}/\n`);
  });
});

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import lyricsHandler from './api/lyrics.js';
import spotifyPlaylistHandler from './api/spotify/playlist.js';
import ytArtistHandler from './api/yt/artist.js';
import ytPlaylistHandler from './api/yt/playlist.js';
import ytSearchMultiHandler from './api/yt/search-multi.js';
import ytSearchHandler from './api/yt/search.js';
import ytStreamHandler from './api/yt/stream.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;

const API_ROUTES = new Map([
  ['/api/lyrics', { handler: lyricsHandler, ttlMs: 86400_000 }],
  ['/api/spotify/playlist', { handler: spotifyPlaylistHandler, ttlMs: 3600_000 }],
  ['/api/yt/artist', { handler: ytArtistHandler, ttlMs: 21600_000 }],
  ['/api/yt/playlist', { handler: ytPlaylistHandler, ttlMs: 21600_000 }],
  ['/api/yt/search-multi', { handler: ytSearchMultiHandler, ttlMs: 3600_000 }],
  ['/api/yt/search', { handler: ytSearchHandler, ttlMs: 3600_000 }],
  ['/api/yt/stream', { handler: ytStreamHandler, ttlMs: 0 }],
]);

// Lightweight in-memory LRU cache to minimize CPU & latency on repeat metadata calls
const apiCache = new Map();
const MAX_CACHE_ENTRIES = 400;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.apk': 'application/vnd.android.package-archive',
  '.ipa': 'application/octet-stream',
};

function serveStaticFile(filePath, res) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.statusCode = 200;
  res.setHeader('Content-Type', mime);
  if (ext === '.apk') {
    res.setHeader('Content-Disposition', 'attachment; filename="McTify-arm64.apk"');
  } else if (ext === '.ipa') {
    res.setHeader('Content-Disposition', 'attachment; filename="McTify.ipa"');
  }
  if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (pathname === '/health') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ status: 'ok', uptime: Math.round(process.uptime()) }));
    }

    const apiEntry = API_ROUTES.get(pathname);
    if (apiEntry) {
      req.query = Object.fromEntries(reqUrl.searchParams.entries());
      const cacheKey = reqUrl.pathname + reqUrl.search;

      if (req.method === 'GET' && apiEntry.ttlMs > 0) {
        const cached = apiCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('X-McTify-Cache', 'HIT');
          return res.end(cached.body);
        }
      }

      // Capture 200 JSON responses for in-memory caching
      const origEnd = res.end.bind(res);
      let chunks = [];
      const origWrite = res.write.bind(res);
      res.write = (chunk, ...args) => {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return origWrite(chunk, ...args);
      };
      res.end = (chunk, ...args) => {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        if (req.method === 'GET' && apiEntry.ttlMs > 0 && res.statusCode === 200 && chunks.length > 0) {
          const bodyStr = Buffer.concat(chunks).toString('utf8');
          if (apiCache.size >= MAX_CACHE_ENTRIES) {
            const oldestKey = apiCache.keys().next().value;
            apiCache.delete(oldestKey);
          }
          apiCache.set(cacheKey, { body: bodyStr, expiresAt: Date.now() + apiEntry.ttlMs });
        }
        return origEnd(chunk, ...args);
      };

      return await apiEntry.handler(req, res);
    }

    // Serve static files from dist/ (or fallback to public/downloads/)
    const safeRel = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.(\/|\\|$))+/, '');
    const distCandidate = path.join(DIST_DIR, safeRel === path.sep ? 'index.html' : safeRel);
    if (fs.existsSync(distCandidate) && fs.statSync(distCandidate).isFile()) {
      return serveStaticFile(distCandidate, res);
    }

    const publicCandidate = path.join(PUBLIC_DIR, safeRel);
    if (fs.existsSync(publicCandidate) && fs.statSync(publicCandidate).isFile()) {
      return serveStaticFile(publicCandidate, res);
    }

    // SPA fallback to dist/index.html
    const indexPath = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      return serveStaticFile(indexPath, res);
    }

    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain');
    res.end('Not found. Run "npm run build" first.');
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`McTify server running on http://0.0.0.0:${PORT}`);
});

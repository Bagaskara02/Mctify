import lyricsHandler from '../../api/lyrics.js';
import spotifyPlaylistHandler from '../../api/spotify/playlist.js';
import ytArtistHandler from '../../api/yt/artist.js';
import ytPlaylistHandler from '../../api/yt/playlist.js';
import ytSearchMultiHandler from '../../api/yt/search-multi.js';
import ytSearchHandler from '../../api/yt/search.js';
import ytStreamHandler from '../../api/yt/stream.js';

const ROUTES = new Map([
  ['/api/lyrics', lyricsHandler],
  ['/api/spotify/playlist', spotifyPlaylistHandler],
  ['/api/yt/artist', ytArtistHandler],
  ['/api/yt/playlist', ytPlaylistHandler],
  ['/api/yt/search-multi', ytSearchMultiHandler],
  ['/api/yt/search', ytSearchHandler],
  ['/api/yt/stream', ytStreamHandler],
]);

export async function handler(event) {
  let rawPath = event.path || '';
  if (!rawPath && event.rawUrl) {
    try { rawPath = new URL(event.rawUrl).pathname; } catch {}
  }
  rawPath = rawPath.replace(/^\/\.netlify\/functions\/mctify-api/, '/api');
  const routePath = rawPath.startsWith('/api') ? rawPath : `/api${rawPath.startsWith('/') ? '' : '/'}${rawPath}`;
  const fn = ROUTES.get(routePath);

  if (!fn) {
    return {
      statusCode: 404,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: `Unknown API route: ${routePath}` }),
    };
  }

  const queryParams = event.queryStringParameters || {};
  const qs = new URLSearchParams(queryParams).toString();
  const fullUrl = qs ? `${routePath}?${qs}` : routePath;

  const req = {
    method: event.httpMethod || 'GET',
    url: fullUrl,
    headers: event.headers || {},
    query: queryParams,
    socket: { remoteAddress: event.headers?.['x-nf-client-connection-ip'] || '127.0.0.1' },
  };

  const respHeaders = {};
  let statusCode = 200;
  const chunks = [];

  return await new Promise((resolve) => {
    const res = {
      get statusCode() {
        return statusCode;
      },
      set statusCode(code) {
        statusCode = code;
      },
      setHeader(k, v) {
        respHeaders[k] = v;
      },
      getHeader(k) {
        return respHeaders[k];
      },
      writeHead(code, hdrs) {
        statusCode = code;
        if (hdrs) Object.assign(respHeaders, hdrs);
      },
      write(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        resolve({
          statusCode,
          headers: respHeaders,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      },
    };

    Promise.resolve(fn(req, res)).catch((err) => {
      console.error('[Netlify API Error]', routePath, err);
      resolve({
        statusCode: 500,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: err?.message || 'Internal server error' }),
      });
    });
  });
}

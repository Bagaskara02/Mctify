let routePromise = null;

function getRoutes() {
  if (!routePromise) {
    routePromise = Promise.all([
      import('../../api/lyrics.js'),
      import('../../api/spotify/playlist.js'),
      import('../../api/yt/artist.js'),
      import('../../api/yt/playlist.js'),
      import('../../api/yt/search-multi.js'),
      import('../../api/yt/search.js'),
      import('../../api/yt/stream.js'),
    ]).then(([lyrics, sp, artist, pl, multi, search, stream]) =>
      new Map([
        ['/api/lyrics', lyrics.default],
        ['/api/spotify/playlist', sp.default],
        ['/api/yt/artist', artist.default],
        ['/api/yt/playlist', pl.default],
        ['/api/yt/search-multi', multi.default],
        ['/api/yt/search', search.default],
        ['/api/yt/stream', stream.default],
      ])
    );
  }
  return routePromise;
}

exports.handler = async function handler(event) {
  let rawPath = event.path || '';
  if (!rawPath && event.rawUrl) {
    try { rawPath = new URL(event.rawUrl).pathname; } catch {}
  }
  rawPath = rawPath.replace(/^\/\.netlify\/functions\/mctify-api/, '/api');
  const routePath = rawPath.startsWith('/api') ? rawPath : `/api${rawPath.startsWith('/') ? '' : '/'}${rawPath}`;

  const routes = await getRoutes();
  const fn = routes.get(routePath);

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
};

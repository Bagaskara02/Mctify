let ytPromise = null;

/**
 * Lazily initializes and caches a shared YouTube Innertube client using
 * dynamic ESM import so both native ESM and CJS-bundled serverless runtimes
 * (such as Netlify Functions) load youtubei.js cleanly without ERR_REQUIRE_ESM.
 */
export async function getYT() {
  if (!ytPromise) {
    ytPromise = import('youtubei.js').then(({ Innertube }) =>
      Innertube.create({
        gl: 'ID',
        hl: 'id',
        enable_session_cache: false,
      })
    );
  }
  return ytPromise;
}

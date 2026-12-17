const PLAYLIST_SOURCE_URL = 'https://m3uedit.online/get/4829fcd501003241bbeee22f53567bac.m3u';

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    },
  });
}

export async function onRequestGet() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(PLAYLIST_SOURCE_URL, {
      method: 'GET',
      redirect: 'follow',
      headers: { accept: 'audio/x-mpegurl,text/plain;q=0.9,*/*;q=0.1' },
      signal: controller.signal,
    });

    const text = await response.text();
    if (!response.ok) {
      return jsonResponse({ code: 'playlist_upstream', message: `A fonte respondeu com HTTP ${response.status}.` }, 502);
    }
    if (!text.replace(/^\uFEFF/, '').trim().startsWith('#EXTM3U')) {
      return jsonResponse({ code: 'playlist_invalid', message: 'A fonte não devolveu uma playlist M3U válida.' }, 502);
    }

    return new Response(text, {
      status: 200,
      headers: {
        'content-type': 'audio/x-mpegurl; charset=utf-8',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      },
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      return jsonResponse({ code: 'playlist_timeout', message: 'A fonte demorou demasiado tempo a responder.' }, 504);
    }
    return jsonResponse({ code: 'playlist_unavailable', message: 'Não foi possível contactar a fonte da playlist.' }, 502);
  } finally {
    clearTimeout(timeout);
  }
}

# TVPlus — IPTV Player Premium

Aplicação estática em HTML, CSS e JavaScript, pronta para publicação no Cloudflare Pages. A pasta `cloudflare-pages/` é a pasta final de upload: contém apenas os ficheiros necessários para o alojamento.

## Executar localmente

É necessário servir os ficheiros por HTTP (e não abrir `index.html` diretamente):

```bash
python3 -m http.server 8080
```

Depois abrir `http://localhost:8080`.

## Publicar gratuitamente no Cloudflare Pages

Para upload direto, comprime o conteúdo de `cloudflare-pages/` num ZIP. O ficheiro `index.html` tem de ficar na raiz do ZIP, e não dentro de outra pasta.

No Cloudflare: `Workers & Pages` → `Create application` → `Get started` → `Drag and drop your files`. Escolhe um nome para o projeto e envia o ZIP. Não é necessário comando de build.

## Notas técnicas

- A playlist live é carregada em tempo real através de uma Pages Function same-origin, que obtém exclusivamente `https://m3uedit.online/get/4829fcd501003241bbeee22f53567bac.m3u`.
- HLS é reproduzido via HLS.js em browsers Chromium; formatos nativos continuam a ser tentados quando aplicável.
- A Function não é um proxy aberto: não aceita URLs externas do utilizador, aplica timeout e valida o formato M3U. Não contorna autenticação, DRM ou bloqueios dos streams.
- Favoritos e histórico usam apenas `localStorage` do dispositivo.
- Filmes, séries, anime e infantil não exibem dados inventados. Estão preparados para uma fonte VOD autorizada futura.

## Auditar os streams da playlist

O auditor verifica cada URL, timeout, respostas HTTP, manifestos HLS, variantes e pelo menos um segmento quando disponível. Um resultado `hls-segment-ok` confirma que a origem entregou dados HLS naquele momento; não garante compatibilidade com todos os browsers nem descodificação no Tesla.

```bash
TVPLUS_AUDIT_CONCURRENCY=20 TVPLUS_AUDIT_TIMEOUT_MS=8000 \
  node tools/audit-playlist.mjs \
  https://m3uedit.online/get/4829fcd501003241bbeee22f53567bac.m3u \
  /tmp/tvplus-stream-audit.json
```

O snapshot completo da última execução, com uma linha por canal, está em [`reports/tvplus-stream-audit-latest.json`](reports/tvplus-stream-audit-latest.json).

#!/usr/bin/env node

import { writeFile } from 'node:fs/promises';

const PLAYLIST_URL = process.argv[2] || 'https://m3uedit.online/get/4829fcd501003241bbeee22f53567bac.m3u';
const OUTPUT_PATH = process.argv[3] || '/tmp/tvplus-stream-audit.json';
const CONCURRENCY = Number(process.env.TVPLUS_AUDIT_CONCURRENCY || 12);
const TIMEOUT_MS = Number(process.env.TVPLUS_AUDIT_TIMEOUT_MS || 9000);
const MAX_VARIANTS = 4;

function parseAttributes(line) {
  return Object.fromEntries([...line.matchAll(/([\w-]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]));
}

function parsePlaylist(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trim());
  const channels = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].startsWith('#EXTINF')) continue;
    const comma = lines[index].indexOf(',');
    const attrs = parseAttributes(lines[index]);
    const name = (lines[index].slice(comma + 1).trim() || attrs['tvg-name'] || 'Canal sem nome').replace(/\s+/g, ' ');
    const url = lines.slice(index + 1).find((line) => line && !line.startsWith('#'));
    if (url) channels.push({ index: channels.length + 1, name, group: attrs['group-title'] || 'Outros', url });
  }
  return channels;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

function classifyError(error) {
  if (error?.name === 'AbortError') return 'timeout';
  return 'network-error';
}

function isHls(text, url, contentType = '') {
  return /\.m3u8(?:$|[?#])/i.test(url) || /mpegurl|m3u8/i.test(contentType) || text.trimStart().startsWith('#EXTM3U');
}

function extractUris(text, baseUrl) {
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#')).map((line) => new URL(line, baseUrl).href);
}

function extractVariants(text, baseUrl) {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const variants = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].startsWith('#EXT-X-STREAM-INF')) continue;
    const attrs = parseAttributes(lines[index]);
    const uri = lines.slice(index + 1).find((line) => line && !line.startsWith('#'));
    if (uri) variants.push({ url: new URL(uri, baseUrl).href, codecs: attrs.CODECS || '', resolution: attrs.RESOLUTION || '', bandwidth: attrs.BANDWIDTH || '' });
  }
  return variants;
}

async function inspectManifest(url, body, contentType) {
  const result = { manifest: 'valid', manifestType: 'media', variants: [], segment: 'not-tested', codecs: [], videoSignal: 'unconfirmed' };
  if (!body.trimStart().startsWith('#EXTM3U')) return { ...result, manifest: 'invalid' };
  const variants = extractVariants(body, url);
  const mediaUris = extractUris(body, url);
  if (variants.length) {
    result.manifestType = 'master';
    result.variants = variants.slice(0, MAX_VARIANTS);
    result.codecs = [...new Set(variants.flatMap((variant) => variant.codecs.split(',').map((codec) => codec.trim()).filter(Boolean)))];
    result.videoSignal = result.codecs.some((codec) => /^(avc|hvc|hev|av01|vp0|theora)/i.test(codec)) || /TYPE=VIDEO/i.test(body) ? 'present' : 'unconfirmed';
    const variantResults = [];
    for (const variant of result.variants) {
      try {
        const response = await fetchWithTimeout(variant.url);
        const variantBody = await response.text();
        const variantFinalUrl = response.url || variant.url;
        const segments = extractUris(variantBody, variantFinalUrl);
        const segmentResult = await testSegment(segments[0]);
        variantResults.push({ url: variant.url, finalUrl: variantFinalUrl, redirected: response.redirected, status: response.status, manifest: response.ok && variantBody.trimStart().startsWith('#EXTM3U') ? 'valid' : 'invalid', segment: segmentResult, codecs: variant.codecs, resolution: variant.resolution });
      } catch (error) {
        variantResults.push({ url: variant.url, status: 0, error: classifyError(error) });
      }
    }
    result.variantResults = variantResults;
    result.segment = variantResults.some((variant) => variant.segment?.status >= 200 && variant.segment?.status < 400) ? 'ok' : 'failed';
    return result;
  }
  if (!body.includes('#EXTINF')) return { ...result, manifest: 'invalid' };
  result.videoSignal = /#EXT-X-MEDIA:.*TYPE=VIDEO/i.test(body) ? 'present' : 'unconfirmed';
  result.segment = (await testSegment(mediaUris[0])).status >= 200 ? 'ok' : 'failed';
  return result;
}

async function testSegment(url) {
  if (!url) return { status: 0, error: 'no-segment' };
  try {
    const response = await fetchWithTimeout(url, { headers: { Range: 'bytes=0-2047' } });
    return { status: response.status, finalUrl: response.url || url, redirected: response.redirected, contentType: response.headers.get('content-type') || '' };
  } catch (error) {
    return { status: 0, error: classifyError(error) };
  }
}

function classify(result) {
  if (result.error === 'timeout') return 'timeout';
  if (result.error) return 'network-error';
  if (result.status === 403 || result.status === 401) return 'blocked';
  if (result.status >= 400) return 'http-error';
  if (result.manifest === 'invalid') return 'invalid-hls';
  if (result.manifest === 'valid' && result.segment === 'failed') return 'manifest-ok-segment-failed';
  if (result.codecRisk) return 'potential-codec-risk';
  if (result.videoSignal === 'absent') return 'no-video-signal';
  return result.manifest === 'valid' ? 'hls-segment-ok' : 'http-ok-unverified';
}

async function auditChannel(channel) {
  const result = { ...channel, status: 0, contentType: '', finalUrl: '', redirected: false, manifest: 'not-tested', segment: 'not-tested' };
  try {
    const response = await fetchWithTimeout(channel.url);
    result.status = response.status;
    result.finalUrl = response.url || channel.url;
    result.redirected = response.redirected;
    result.contentType = response.headers.get('content-type') || '';
    const body = await response.text();
    if (!response.ok) return { ...result, category: classify(result), detail: `HTTP ${response.status}` };
    if (!isHls(body, channel.url, result.contentType)) {
      const isDash = /\.mpd(?:$|[?#])/i.test(channel.url) || /dash|mpd/i.test(result.contentType) || /<MPD[\s>]/i.test(body);
      if (isDash) {
        const drm = /ContentProtection|cenc|widevine|playready/i.test(body);
        return { ...result, format: 'mpeg-dash', drm, category: drm ? 'dash-drm' : 'dash-unverified', detail: drm ? 'Manifesto MPEG-DASH com proteção CENC/DRM.' : 'Manifesto MPEG-DASH; reprodução não confirmada.' };
      }
      return { ...result, category: 'http-ok-unverified', detail: 'Resposta não identificada como HLS; reprodução não confirmada.' };
    }
    const manifest = await inspectManifest(result.finalUrl, body, result.contentType);
    const codecs = manifest.codecs || [];
    const codecRisk = codecs.some((codec) => /hvc|hev|av01|vp0|theora/i.test(codec));
    const urlWarning = /\/error\.txt(?:$|[?#])/i.test(channel.url) ? 'URL termina em error.txt, mas a origem devolveu um manifesto HLS válido.' : undefined;
    return { ...result, ...manifest, codecRisk, ...(urlWarning ? { urlWarning } : {}), category: classify({ ...result, ...manifest, codecRisk }) };
  } catch (error) {
    result.error = classifyError(error);
    result.category = classify(result);
    result.detail = error?.message || result.error;
    return result;
  }
}

async function mapConcurrent(items, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function runner() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
      process.stderr.write(`\rAuditoria: ${index + 1}/${items.length}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, runner));
  process.stderr.write('\n');
  return results;
}

const playlistResponse = await fetchWithTimeout(PLAYLIST_URL);
if (!playlistResponse.ok) throw new Error(`Playlist HTTP ${playlistResponse.status}`);
const channels = parsePlaylist(await playlistResponse.text());
const results = await mapConcurrent(channels, auditChannel);
const summary = Object.fromEntries([...new Set(results.map((result) => result.category))].map((category) => [category, results.filter((result) => result.category === category).length]));
const report = { generatedAt: new Date().toISOString(), playlist: PLAYLIST_URL, channelCount: channels.length, summary, results };
await writeFile(OUTPUT_PATH, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ output: OUTPUT_PATH, channelCount: channels.length, summary }, null, 2));

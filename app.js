const PLAYLIST_SOURCE_URL = 'https://m3uedit.online/get/4829fcd501003241bbeee22f53567bac.m3u';
const PLAYLIST_URL = '/api/playlist';
const state = { channels: [], group: 'Todos', search: '', favoritesOnly: false, favorites: JSON.parse(localStorage.getItem('tvplus-favorites') || '[]'), recent: JSON.parse(localStorage.getItem('tvplus-recent') || '[]'), current: -1, hls: null };
state.compatibility = 'all'; state.audit = new Map(); state.auditLoaded = false; state.confirmed = new Set(JSON.parse(localStorage.getItem('tvplus-confirmed') || '[]'));
const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));
function parseAttributes(text) { const result = {}; const regex = /([\w-]+)="([^"]*)"/g; let match; while ((match = regex.exec(text))) result[match[1]] = match[2]; return result; }
function parseM3U(text) { const normalized = text.replace(/^\uFEFF/, '').trim(); if (!normalized.startsWith('#EXTM3U')) { const error = new Error('A resposta não é uma playlist M3U válida.'); error.code = 'playlist_invalid'; throw error; } const lines = normalized.split(/\r?\n/); const channels = []; for (let i=0;i<lines.length;i++) { const line = lines[i].trim(); if (!line.startsWith('#EXTINF')) continue; const url = lines.slice(i+1).find((candidate) => candidate.trim() && !candidate.trim().startsWith('#'))?.trim(); if (!url) continue; const comma = line.indexOf(','); const attrs = parseAttributes(line.slice(0, comma)); const name = (line.slice(comma + 1).trim() || attrs['tvg-name'] || 'Canal sem nome').replace(/\s+/g, ' '); channels.push({ id: attrs['tvg-id'] || `${name}-${url}`, name, url, logo: attrs['tvg-logo'] || '', group: attrs['group-title'] || 'Outros' }); } if (!channels.length) { const error = new Error('A playlist não contém canais válidos.'); error.code = 'playlist_invalid'; throw error; } return channels; }
function saveLocal() { localStorage.setItem('tvplus-favorites', JSON.stringify(state.favorites)); localStorage.setItem('tvplus-recent', JSON.stringify(state.recent)); localStorage.setItem('tvplus-confirmed', JSON.stringify([...state.confirmed])); }
function isFavorite(channel) { return state.favorites.includes(channel.id); }
function showToast(message) { const toast = $('#toast'); toast.textContent = message; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 2600); }
function navigate(view) { document.querySelectorAll('.view').forEach((item) => item.classList.toggle('active-view', item.id === `${view}-view`)); document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.view === view)); window.scrollTo({top:0, behavior:'smooth'}); if (view === 'favorites') renderFavorites(); }
function renderGroups() { const groups = ['Todos', ...new Set(state.channels.map((channel) => channel.group))]; $('#group-filters').innerHTML = groups.map((group) => `<button class="group-filter ${group === state.group ? 'active' : ''}" data-group="${escapeHtml(group)}">${escapeHtml(group)} <small>(${group === 'Todos' ? state.channels.length : state.channels.filter((channel) => channel.group === group).length})</small></button>`).join(''); }
function visibleChannels() { return state.channels.filter((channel) => (state.group === 'Todos' || channel.group === state.group) && (!state.search || `${channel.name} ${channel.group}`.toLowerCase().includes(state.search.toLowerCase())) && (!state.favoritesOnly || isFavorite(channel))); }
function channelCard(channel) { return `<article class="channel-card" data-id="${escapeHtml(channel.id)}"><button class="card-fav ${isFavorite(channel) ? 'active' : ''}" data-fav="${escapeHtml(channel.id)}" aria-label="${isFavorite(channel) ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}">${isFavorite(channel) ? '♥' : '♡'}</button><button class="channel-open" data-open="${escapeHtml(channel.id)}"><div class="channel-logo">${channel.logo ? `<img loading="lazy" src="${escapeHtml(channel.logo)}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='block'" />` : ''}<span class="logo-fallback" ${channel.logo ? 'style="display:none"' : ''}>${escapeHtml(channel.name.slice(0,2).toUpperCase())}</span></div><div class="channel-info"><strong>${escapeHtml(channel.name)}</strong><small>${escapeHtml(channel.group)}</small></div></button></article>`; }
function renderChannels() { const channels = visibleChannels(); $('#channel-count').textContent = `${channels.length} canal${channels.length === 1 ? '' : 'is'}`; $('#channel-grid').innerHTML = channels.length ? channels.map(channelCard).join('') : '<div class="empty-state">Não encontrámos canais com estes filtros.</div>'; }
function renderFavorites() { const channels = state.channels.filter(isFavorite); $('#favorites-grid').innerHTML = channels.length ? channels.map(channelCard).join('') : '<div class="empty-state">Ainda não tens favoritos. Usa o ♡ num canal para o guardar aqui.</div>'; }
function renderRecent() { const channels = state.recent.map((id) => state.channels.find((channel) => channel.id === id)).filter(Boolean).slice(0,5); $('#recent-row').innerHTML = channels.length ? channels.map(channelCard).join('') : '<div class="empty-state">Os canais que vires aparecerão aqui.</div>'; }
function setLoading(message) { $('#playlist-status').textContent = message; }
async function loadPlaylist() { setLoading('A carregar a tua playlist…'); $('#channel-grid').innerHTML = '<div class="empty-state">A preparar os canais…</div>'; try { const response = await fetch(PLAYLIST_URL, {cache:'no-store'}); if (!response.ok) { const details = await response.json().catch(() => ({})); const error = new Error(details.message || `HTTP ${response.status}`); error.code = details.code || 'playlist_unavailable'; error.status = response.status; throw error; } const text = await response.text(); state.channels = parseM3U(text); state.group = 'Todos'; setLoading(`${state.channels.length} canais disponíveis · atualizado agora`); renderGroups(); renderChannels(); renderRecent(); } catch (error) { console.error(error); const message = error.code === 'playlist_invalid' ? 'A fonte respondeu, mas o conteúdo não está num formato M3U válido.' : error.code === 'playlist_upstream' ? 'A fonte da playlist está temporariamente indisponível. Tenta novamente mais tarde.' : error.code === 'playlist_timeout' ? 'A fonte demorou demasiado tempo a responder. Tenta novamente.' : 'Não foi possível contactar a fonte da playlist. Verifica a ligação à internet e tenta novamente.'; const technical = error.code ? `${error.code}${error.status ? ` (HTTP ${error.status})` : ''}` : `${error.name || 'Error'}: ${error.message || 'sem detalhes'}`; setLoading('Não foi possível carregar a playlist.'); $('#channel-grid').innerHTML = `<div class="empty-state">${message}<br /><small>Detalhe técnico: ${escapeHtml(technical)}</small><br /><button class="ghost-button" id="playlist-retry-inline">Tentar novamente</button></div>`; $('#playlist-retry-inline').onclick = loadPlaylist; showToast('Erro ao carregar a playlist'); } }
const AUDIT_BUCKETS = { all: 'Todos', hls: 'HLS acessível', confirmed: 'Confirmado no player', provider: 'Fornecedor / HTTP', network: 'Timeout / rede', drm: 'DASH / DRM', unknown: 'Desconhecido' };
function auditBucket(record) { if (!record) return 'unknown'; if (record.playerConfirmed === true || record.category === 'player-confirmed') return 'confirmed'; if (record.category === 'hls-segment-ok') return 'hls'; if (['blocked', 'http-error', 'manifest-ok-segment-failed'].includes(record.category)) return 'provider'; if (['timeout', 'network-error'].includes(record.category)) return 'network'; if (record.category === 'dash-drm') return 'drm'; return 'unknown'; }
function channelBucket(channel) { if (state.confirmed.has(channel.id)) return 'confirmed'; return auditBucket(channel.audit); }
function matchesCompatibility(channel, bucket) { if (bucket === 'all') return true; if (bucket === 'hls') return channel.audit?.category === 'hls-segment-ok'; if (bucket === 'confirmed') return state.confirmed.has(channel.id); return channelBucket(channel) === bucket; }
function compatibilityCounts() { return Object.keys(AUDIT_BUCKETS).reduce((counts, bucket) => { counts[bucket] = bucket === 'all' ? state.channels.length : state.channels.filter((channel) => matchesCompatibility(channel, bucket)).length; return counts; }, {}); }
function renderCompatibilityFilters() { const target = $('#compatibility-filters'); if (!target) return; const counts = compatibilityCounts(); target.innerHTML = Object.entries(AUDIT_BUCKETS).map(([bucket, label]) => `<button class="compatibility-filter ${state.compatibility === bucket ? 'active' : ''}" data-compatibility="${bucket}" ${!state.auditLoaded && bucket !== 'all' ? 'disabled' : ''}>${escapeHtml(label)} <small>${counts[bucket]}</small></button>`).join(''); const summary = $('#compatibility-summary'); if (summary) summary.textContent = state.auditLoaded ? `${counts.all} canais · ${counts.hls} HLS acessíveis · ${counts.confirmed} confirmados no player · HTTP/segmento não confirma reprodução no Tesla` : 'A classificação fica disponível quando o relatório é carregado.'; }
function compatibilityBadge(channel) { const bucket = channelBucket(channel); return `<span class="compatibility-badge compatibility-${bucket}" title="${escapeHtml(AUDIT_BUCKETS[bucket])}">${escapeHtml(AUDIT_BUCKETS[bucket])}</span>`; }
visibleChannels = function() { return state.channels.filter((channel) => (state.group === 'Todos' || channel.group === state.group) && (!state.search || `${channel.name} ${channel.group}`.toLowerCase().includes(state.search.toLowerCase())) && (!state.favoritesOnly || isFavorite(channel)) && matchesCompatibility(channel, state.compatibility)); };
channelCard = function(channel) { return `<article class="channel-card" data-id="${escapeHtml(channel.id)}"><button class="card-fav ${isFavorite(channel) ? 'active' : ''}" data-fav="${escapeHtml(channel.id)}" aria-label="${isFavorite(channel) ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}">${isFavorite(channel) ? '♥' : '♡'}</button><button class="channel-open" data-open="${escapeHtml(channel.id)}"><div class="channel-logo">${channel.logo ? `<img loading="lazy" src="${escapeHtml(channel.logo)}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='block'" />` : ''}<span class="logo-fallback" ${channel.logo ? 'style="display:none"' : ''}>${escapeHtml(channel.name.slice(0,2).toUpperCase())}</span></div><div class="channel-info"><strong>${escapeHtml(channel.name)}</strong><small>${escapeHtml(channel.group)}</small>${compatibilityBadge(channel)}</div></button></article>`; };
renderChannels = function() { const channels = visibleChannels(); $('#channel-count').textContent = `${channels.length} canal${channels.length === 1 ? '' : 'is'} · ${state.auditLoaded ? `${compatibilityCounts().hls} HLS acessíveis · ${compatibilityCounts().confirmed} confirmados` : 'auditoria indisponível'}`; $('#channel-grid').innerHTML = channels.length ? channels.map(channelCard).join('') : '<div class="empty-state">Não encontrámos canais com estes filtros.</div>'; renderCompatibilityFilters(); };
const tvplusLoadPlaylist = loadPlaylist;
loadPlaylist = async function() { await tvplusLoadPlaylist(); if (!state.channels.length) return; try { const response = await fetch('/reports/tvplus-stream-audit-latest.json', { cache: 'no-store' }); if (!response.ok) throw new Error(`HTTP ${response.status}`); const report = await response.json(); state.audit = new Map((report.results || []).map((item) => [item.url, item])); state.auditLoaded = state.audit.size > 0; state.channels = state.channels.map((channel) => ({ ...channel, audit: state.audit.get(channel.url) || null })); const counts = compatibilityCounts(); setLoading(`${state.channels.length} canais disponíveis · ${counts.hls} HLS acessíveis · ${counts.confirmed} confirmados no player`); renderChannels(); renderRecent(); } catch (error) { console.warn('Auditoria de compatibilidade indisponível', error); state.auditLoaded = false; state.audit = new Map(); state.channels = state.channels.map((channel) => ({ ...channel, audit: null })); renderCompatibilityFilters(); renderChannels(); } };
function toggleFavorite(id) { state.favorites = state.favorites.includes(id) ? state.favorites.filter((item) => item !== id) : [...state.favorites, id]; saveLocal(); renderChannels(); renderFavorites(); renderRecent(); if (state.current >= 0) updatePlayerFavorite(); }
function openPlayer(id) { const index = state.channels.findIndex((channel) => channel.id === id); if (index < 0) return; state.current = index; const channel = state.channels[index]; state.recent = [id, ...state.recent.filter((item) => item !== id)].slice(0,8); saveLocal(); $('#player-modal').classList.add('open'); $('#player-modal').setAttribute('aria-hidden','false'); document.body.style.overflow='hidden'; $('#player-title').textContent = channel.name; $('#player-group').textContent = channel.group; updatePlayerFavorite(); connectStream(channel); setTimeout(() => { const message = $('#player-message'); const current = state.channels[state.current]; if (!current || current.id !== channel.id || !$('#player-modal').classList.contains('open') || !message) return; if (/A ligar ao canal|A tentar novamente/i.test(message.textContent || '')) { message.className = 'player-message error'; message.innerHTML = playerMessage('Tempo excedido', 'O canal não entregou uma imagem reproduzível dentro do limite. Pode tentar novamente ou mudar de canal.', '<button class="ghost-button" id="retry-stuck-stream">Tentar novamente</button> <button class="ghost-button" id="next-stuck-stream">Mudar de canal</button>'); $('#retry-stuck-stream').onclick = () => connectStream(channel); $('#next-stuck-stream').onclick = () => stepChannel(1); } }, PLAYER_TIMEOUT_MS + 1500); }
function updatePlayerFavorite() { const channel = state.channels[state.current]; if (!channel) return; const button = $('#player-favorite'); button.textContent = isFavorite(channel) ? '♥' : '♡'; button.classList.toggle('active', isFavorite(channel)); }
let playerRequestId = 0;
const PLAYER_MAX_RETRIES = 2;
const PLAYER_TIMEOUT_MS = 12000;

function playerMessage(title, detail, action = '') { return `<strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail)}</small>${action}`; }
function connectStream(channel, retryCount = 0) { const requestId = ++playerRequestId; const video = $('#video'); const message = $('#player-message'); let settled = false; let mediaRecovered = false; let retryTimer; let timeoutTimer; const retryDelay = 900 * (retryCount + 1); const isCurrent = () => requestId === playerRequestId; const clearTimers = () => { clearTimeout(retryTimer); clearTimeout(timeoutTimer); }; const destroyHls = () => { if (state.hls) { state.hls.destroy(); state.hls = null; } }; const markReady = () => { if (!isCurrent() || settled) return; settled = true; clearTimers(); message.classList.add('hidden'); }; const fail = (kind, detail = 'Sem detalhes adicionais.') => { if (!isCurrent() || settled) return; clearTimers(); destroyHls(); const labels = { network: ['Falha de rede', 'O fornecedor não respondeu ou bloqueou a ligação.'], format: ['Formato incompatível', 'Este browser não conseguiu interpretar o formato do stream.'], unavailable: ['Stream indisponível', 'O canal respondeu com erro ou está offline.'] }; const [title, fallback] = labels[kind] || labels.unavailable; if (retryCount < PLAYER_MAX_RETRIES && kind !== 'format') { message.className = 'player-message'; message.innerHTML = playerMessage('A tentar novamente…', `${fallback} Tentativa ${retryCount + 2} de ${PLAYER_MAX_RETRIES + 1}.`); retryTimer = setTimeout(() => { if (isCurrent()) connectStream(channel, retryCount + 1); }, retryDelay); return; } settled = true; message.className = 'player-message error'; message.innerHTML = `${playerMessage(title, `${fallback} ${detail}`, '<button class="ghost-button" id="retry-stream">Tentar novamente</button>')}`; $('#retry-stream').onclick = () => connectStream(channel); }; const startPlayback = () => { if (!isCurrent()) return; video.play().then(markReady).catch((error) => { if (error?.name === 'NotAllowedError') { markReady(); } else { fail('network', error?.message || 'A reprodução foi recusada pelo browser.'); } }); }; clearTimers(); destroyHls(); video.pause(); video.removeAttribute('src'); video.load(); message.className = 'player-message'; message.innerHTML = '<span class="player-spinner"></span><strong>A ligar ao canal…</strong><small>O player está a negociar o stream.</small>'; video.onerror = () => { const code = video.error?.code; fail(code === 3 ? 'format' : 'network', video.error?.message || `MediaError ${code || 'desconhecido'}.`); }; video.onplaying = markReady; video.onloadedmetadata = () => { if (video.readyState >= 1) startPlayback(); }; video.oncanplay = () => { if (video.readyState >= 3) startPlayback(); }; timeoutTimer = setTimeout(() => fail('unavailable', `Timeout após ${PLAYER_TIMEOUT_MS / 1000}s.`), PLAYER_TIMEOUT_MS); if (/\.m3u8/i.test(channel.url) && video.canPlayType('application/vnd.apple.mpegurl')) { video.src = channel.url; video.load(); return; } if (/\.m3u8/i.test(channel.url) && window.Hls && Hls.isSupported()) { state.hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1, fragLoadingMaxRetry: 1 }); state.hls.on(Hls.Events.MEDIA_ATTACHED, () => { if (isCurrent() && state.hls) state.hls.loadSource(channel.url); }); state.hls.on(Hls.Events.MANIFEST_PARSED, startPlayback); state.hls.on(Hls.Events.ERROR, (_event, data) => { if (!isCurrent() || !data.fatal) return; if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecovered) { mediaRecovered = true; state.hls.recoverMediaError(); return; } fail(data.type === Hls.ErrorTypes.NETWORK_ERROR ? 'network' : data.type === Hls.ErrorTypes.MEDIA_ERROR ? 'format' : 'unavailable', data.details || 'Erro fatal do HLS.'); }); state.hls.attachMedia(video); return; } if (/\.m3u8/i.test(channel.url)) { fail('format', 'HLS.js não está disponível e o browser não suporta HLS nativo.'); return; } video.src = channel.url; video.load(); startPlayback(); }
connectStream = function(channel, retryCount = 0) { const requestId = ++playerRequestId; const video = $('#video'); const message = $('#player-message'); let settled = false; let mediaRecovered = false; let retryTimer; let timeoutTimer; let videoDiagnosticTimer; const retryDelay = 900 * (retryCount + 1); const isCurrent = () => requestId === playerRequestId; const clearTimers = () => { clearTimeout(retryTimer); clearTimeout(timeoutTimer); clearTimeout(videoDiagnosticTimer); }; const destroyHls = () => { if (state.hls) { state.hls.destroy(); state.hls = null; } }; const hasVideoTrack = () => video.videoWidth > 1 && video.videoHeight > 1; const markReady = () => { if (!isCurrent() || settled || !hasVideoTrack()) return; settled = true; clearTimers(); message.classList.add('hidden'); }; const fail = (kind, detail = 'Sem detalhes adicionais.') => { if (!isCurrent() || settled) return; clearTimers(); destroyHls(); const labels = { network: ['Falha de rede', 'O fornecedor não respondeu ou bloqueou a ligação.'], format: ['Sem imagem compatível', 'O browser recebeu o stream, mas não encontrou uma faixa de vídeo compatível.'], unavailable: ['Stream indisponível', 'O canal respondeu com erro ou está offline.'] }; const [title, fallback] = labels[kind] || labels.unavailable; if (retryCount < PLAYER_MAX_RETRIES && kind !== 'format') { message.className = 'player-message'; message.innerHTML = playerMessage('A tentar novamente…', `${fallback} Tentativa ${retryCount + 2} de ${PLAYER_MAX_RETRIES + 1}.`); retryTimer = setTimeout(() => { if (isCurrent()) connectStream(channel, retryCount + 1); }, retryDelay); return; } settled = true; message.className = 'player-message error'; message.innerHTML = playerMessage(title, `${fallback} ${detail}`, '<button class="ghost-button" id="retry-stream">Tentar novamente</button>'); $('#retry-stream').onclick = () => connectStream(channel); }; const diagnoseVideo = () => { if (!isCurrent() || settled) return; if (hasVideoTrack()) { markReady(); return; } const mediaError = video.error; const detail = mediaError?.code === 3 ? 'O codec ou formato de vídeo não é descodificado por este browser.' : 'O stream pode conter apenas áudio, estar sem imagem ou ter uma variante HLS incompatível.'; fail('format', detail); }; const startPlayback = () => { if (!isCurrent()) return; video.play().then(() => { if (hasVideoTrack()) markReady(); }).catch((error) => { if (error?.name === 'NotAllowedError') { if (hasVideoTrack()) markReady(); return; } fail('network', error?.message || 'A reprodução foi recusada pelo browser.'); }); }; clearTimers(); destroyHls(); video.pause(); video.removeAttribute('src'); video.load(); message.className = 'player-message'; message.innerHTML = '<span class="player-spinner"></span><strong>A ligar ao canal…</strong><small>A verificar imagem, codec e ligação do stream.</small>'; video.onerror = () => { const code = video.error?.code; fail(code === 3 ? 'format' : 'network', video.error?.message || `MediaError ${code || 'desconhecido'}.`); }; video.onloadedmetadata = () => { if (hasVideoTrack()) startPlayback(); }; video.onloadeddata = () => { if (hasVideoTrack()) startPlayback(); }; video.oncanplay = () => { if (hasVideoTrack()) startPlayback(); }; video.onplaying = () => { if (hasVideoTrack()) markReady(); }; videoDiagnosticTimer = setTimeout(diagnoseVideo, 7000); timeoutTimer = setTimeout(() => fail('unavailable', `Timeout após ${PLAYER_TIMEOUT_MS / 1000}s.`), PLAYER_TIMEOUT_MS); if (/\.m3u8/i.test(channel.url) && video.canPlayType('application/vnd.apple.mpegurl')) { video.src = channel.url; video.load(); return; } if (/\.m3u8/i.test(channel.url) && window.Hls && Hls.isSupported()) { state.hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1, fragLoadingMaxRetry: 1 }); state.hls.on(Hls.Events.MEDIA_ATTACHED, () => { if (isCurrent() && state.hls) state.hls.loadSource(channel.url); }); state.hls.on(Hls.Events.MANIFEST_PARSED, startPlayback); state.hls.on(Hls.Events.ERROR, (_event, data) => { if (!isCurrent() || !data.fatal) return; if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecovered) { mediaRecovered = true; state.hls.recoverMediaError(); return; } const formatError = data.type === Hls.ErrorTypes.MEDIA_ERROR || /codec|buffer|demux/i.test(data.details || ''); fail(formatError ? 'format' : data.type === Hls.ErrorTypes.NETWORK_ERROR ? 'network' : 'unavailable', data.details || 'Erro fatal do HLS.'); }); state.hls.attachMedia(video); return; } if (/\.m3u8/i.test(channel.url)) { fail('format', 'HLS.js não está disponível e o browser não suporta HLS nativo.'); return; } video.src = channel.url; video.load(); startPlayback(); };
const tvplusConnectStream = connectStream;
connectStream = function(channel, retryCount = 0) { if (/\.mpd(?:$|[?#])/i.test(channel.url)) { playerRequestId += 1; if (state.hls) state.hls.destroy(); state.hls = null; const message = $('#player-message'); message.className = 'player-message error'; message.innerHTML = playerMessage('DASH/DRM não suportado', 'Este canal usa MPEG-DASH e o manifesto indica conteúdo protegido. O TVPlus não contorna DRM nem pode reproduzi-lo sem uma licença autorizada.', '<button class="ghost-button" id="retry-stream">Tentar novamente</button>'); $('#retry-stream').onclick = () => connectStream(channel); return; } const result = tvplusConnectStream(channel, retryCount); const video = $('#video'); video.addEventListener('playing', () => { if (state.current >= 0 && state.channels[state.current]?.id === channel.id && video.videoWidth > 1 && video.videoHeight > 1) { state.confirmed.add(channel.id); saveLocal(); renderCompatibilityFilters(); renderChannels(); } }, { once: true }); return result; };
const tvplusConnectWithHlsPreference = connectStream;
connectStream = function(channel, retryCount = 0) { const video = $('#video'); const nativeCanPlayType = video.canPlayType; const useHlsJs = /\.m3u8/i.test(channel.url) && window.Hls && Hls.isSupported(); if (useHlsJs) video.canPlayType = () => ''; try { return tvplusConnectWithHlsPreference(channel, retryCount); } finally { video.canPlayType = nativeCanPlayType; } };
let activeStreamTimeout = null;
let activeStreamRetry = null;
function stopActiveStream() { if (activeStreamTimeout) { clearTimeout(activeStreamTimeout); activeStreamTimeout = null; } if (activeStreamRetry) { clearTimeout(activeStreamRetry); activeStreamRetry = null; } playerRequestId += 1; if (state.hls) { state.hls.destroy(); state.hls = null; } const video = $('#video'); video.pause(); video.onloadedmetadata = null; video.onloadeddata = null; video.oncanplay = null; video.onplaying = null; video.onerror = null; video.removeAttribute('src'); video.load(); }
connectStream = function(channel, retryCount = 0) { const requestId = ++playerRequestId; const video = $('#video'); const message = $('#player-message'); const isCurrent = () => requestId === playerRequestId; const hasVideo = () => video.videoWidth > 1 && video.videoHeight > 1; const clearSession = () => { if (activeStreamTimeout) { clearTimeout(activeStreamTimeout); activeStreamTimeout = null; } if (activeStreamRetry) { clearTimeout(activeStreamRetry); activeStreamRetry = null; } if (state.hls) { state.hls.destroy(); state.hls = null; } }; const showFinalError = (kind, detail) => { if (!isCurrent()) return; clearSession(); const labels = { network: ['Falha de rede', 'O fornecedor bloqueou ou interrompeu a ligação.'], format: ['Formato incompatível', 'O browser recebeu dados, mas não conseguiu descodificar uma faixa de vídeo.'], unavailable: ['Stream indisponível', 'O canal não entregou uma resposta reproduzível dentro do limite.'] }; const [title, explanation] = labels[kind] || labels.unavailable; message.className = 'player-message error'; message.innerHTML = playerMessage(title, `${explanation} ${detail || ''}`, '<button class="ghost-button" id="retry-stream">Tentar novamente</button> <button class="ghost-button" id="next-stream">Mudar de canal</button>'); $('#retry-stream').onclick = () => connectStream(channel); $('#next-stream').onclick = () => stepChannel(1); }; const fail = (kind, detail) => { if (!isCurrent()) return; clearSession(); if ((kind === 'network' || kind === 'unavailable') && retryCount < PLAYER_MAX_RETRIES) { message.className = 'player-message'; message.innerHTML = playerMessage('A tentar novamente…', `${kind === 'network' ? 'Falha de rede.' : 'O stream não respondeu.'} Tentativa ${retryCount + 2} de ${PLAYER_MAX_RETRIES + 1}.`); activeStreamRetry = setTimeout(() => { if (isCurrent()) connectStream(channel, retryCount + 1); }, 1000); return; } showFinalError(kind, detail || ''); }; const ready = () => { if (!isCurrent() || !hasVideo()) return; clearSession(); message.classList.add('hidden'); }; const startPlayback = () => { if (!isCurrent()) return; const playPromise = video.play(); if (playPromise?.catch) playPromise.catch((error) => { if (error?.name !== 'NotAllowedError') fail('network', error?.message || 'A reprodução foi recusada.'); }); }; clearSession(); video.pause(); video.removeAttribute('src'); video.load(); message.className = 'player-message'; message.innerHTML = '<span class="player-spinner"></span><strong>A ligar ao canal…</strong><small>A negociar o manifesto e a primeira imagem.</small>'; video.onloadedmetadata = () => { if (hasVideo()) { ready(); startPlayback(); } }; video.onloadeddata = () => { if (hasVideo()) { ready(); startPlayback(); } }; video.oncanplay = () => { if (hasVideo()) { ready(); startPlayback(); } }; video.onplaying = ready; video.onerror = () => { const code = video.error?.code; const kind = code === 3 ? 'format' : code === 2 ? 'network' : 'unavailable'; fail(kind, video.error?.message || `MediaError ${code || 'desconhecido'}.`); }; activeStreamTimeout = setTimeout(() => fail('unavailable', `Timeout após ${PLAYER_TIMEOUT_MS / 1000}s.`), PLAYER_TIMEOUT_MS); if (/\.m3u8/i.test(channel.url) && window.Hls && Hls.isSupported()) { state.hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1, fragLoadingMaxRetry: 1 }); state.hls.on(Hls.Events.MEDIA_ATTACHED, () => { if (isCurrent() && state.hls) state.hls.loadSource(channel.url); }); state.hls.on(Hls.Events.MANIFEST_PARSED, startPlayback); state.hls.on(Hls.Events.ERROR, (_event, data) => { if (!isCurrent() || !data.fatal) return; if (data.type === Hls.ErrorTypes.MEDIA_ERROR) { fail('format', data.details || 'Erro de descodificação HLS.'); } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) { fail('network', data.details || 'Erro de rede HLS.'); } else { fail('unavailable', data.details || 'Erro fatal HLS.'); } }); state.hls.attachMedia(video); return; } if (/\.m3u8/i.test(channel.url) && video.canPlayType('application/vnd.apple.mpegurl')) { video.src = channel.url; video.load(); return; } if (/\.m3u8/i.test(channel.url)) { fail('format', 'HLS.js não está disponível e o browser não suporta HLS nativo.'); return; } video.src = channel.url; video.load(); startPlayback(); };
openPlayer = function(id) { const index = state.channels.findIndex((channel) => channel.id === id); if (index < 0) return; state.current = index; const channel = state.channels[index]; state.recent = [id, ...state.recent.filter((item) => item !== id)].slice(0, 8); saveLocal(); $('#player-modal').classList.add('open'); $('#player-modal').setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden'; $('#player-title').textContent = channel.name; $('#player-group').textContent = channel.group; updatePlayerFavorite(); connectStream(channel); };
closePlayer = function() { stopActiveStream(); if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); $('#player-modal').classList.remove('open'); $('#player-modal').setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; renderRecent(); };
function closePlayer() { playerRequestId += 1; if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); if (state.hls) state.hls.destroy(); state.hls = null; $('#video').pause(); $('#video').removeAttribute('src'); $('#video').load(); $('#player-modal').classList.remove('open'); $('#player-modal').setAttribute('aria-hidden','true'); document.body.style.overflow=''; renderRecent(); }
connectStream = function(channel, retryCount = 0) { stopActiveStream(); const requestId = ++playerRequestId; const video = $('#video'); const message = $('#player-message'); let mediaRecovered = false; let playStarted = false; const current = () => requestId === playerRequestId; const clearTimer = () => { if (activeStreamTimeout) { clearTimeout(activeStreamTimeout); activeStreamTimeout = null; } if (activeStreamRetry) { clearTimeout(activeStreamRetry); activeStreamRetry = null; } }; const destroyHls = () => { if (state.hls) { state.hls.destroy(); state.hls = null; } }; const fail = (kind, detail = '') => { if (!current()) return; clearTimer(); destroyHls(); if ((kind === 'network' || kind === 'unavailable') && retryCount < PLAYER_MAX_RETRIES) { message.className = 'player-message'; message.innerHTML = playerMessage('A tentar novamente…', `${kind === 'network' ? 'Falha de rede.' : 'O stream não respondeu.'} Tentativa ${retryCount + 2} de ${PLAYER_MAX_RETRIES + 1}.`); activeStreamRetry = setTimeout(() => { if (current()) connectStream(channel, retryCount + 1); }, 1000); return; } const labels = { network: ['Falha de rede', 'A ligação ao fornecedor foi interrompida ou bloqueada.'], format: ['Formato incompatível', 'O browser não conseguiu descodificar uma faixa de vídeo.'], unavailable: ['Stream indisponível', 'O canal não entregou uma resposta reproduzível dentro do limite.'] }; const [title, explanation] = labels[kind] || labels.unavailable; message.className = 'player-message error'; message.innerHTML = playerMessage(title, `${explanation} ${detail}`, '<button class="ghost-button" id="retry-stream">Tentar novamente</button> <button class="ghost-button" id="next-stream">Mudar de canal</button>'); $('#retry-stream').onclick = () => connectStream(channel); $('#next-stream').onclick = () => stepChannel(1); }; const ready = () => { if (!current() || video.videoWidth < 2 || video.videoHeight < 2) return; clearTimer(); message.classList.add('hidden'); }; const startPlayback = () => { if (!current() || playStarted) return; playStarted = true; const promise = video.play(); if (promise?.catch) promise.catch((error) => { if (error?.name !== 'NotAllowedError') fail('network', error?.message || 'A reprodução foi recusada.'); }); }; video.onloadedmetadata = () => { ready(); if (!/\.m3u8/i.test(channel.url) || !state.hls) startPlayback(); }; video.onloadeddata = ready; video.oncanplay = ready; video.onplaying = ready; video.onerror = () => { const code = video.error?.code; fail(code === 3 ? 'format' : code === 2 ? 'network' : 'unavailable', video.error?.message || `MediaError ${code || 'desconhecido'}.`); }; message.className = 'player-message'; message.innerHTML = '<span class="player-spinner"></span><strong>A ligar ao canal…</strong><small>A negociar o manifesto e a primeira imagem.</small>'; activeStreamTimeout = setTimeout(() => fail('unavailable', `Timeout após ${PLAYER_TIMEOUT_MS / 1000}s.`), PLAYER_TIMEOUT_MS); if (/\.m3u8/i.test(channel.url) && window.Hls && Hls.isSupported()) { state.hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1, fragLoadingMaxRetry: 1 }); state.hls.on(Hls.Events.MEDIA_ATTACHED, () => { if (current() && state.hls) state.hls.loadSource(channel.url); }); state.hls.on(Hls.Events.MANIFEST_PARSED, startPlayback); state.hls.on(Hls.Events.ERROR, (_event, data) => { if (!current() || !data.fatal) return; if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecovered) { mediaRecovered = true; state.hls.recoverMediaError(); return; } if (data.type === Hls.ErrorTypes.MEDIA_ERROR) fail('format', data.details || 'Erro de descodificação HLS.'); else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) fail('network', data.details || 'Erro de rede HLS.'); else fail('unavailable', data.details || 'Erro fatal HLS.'); }); state.hls.attachMedia(video); return; } if (/\.m3u8/i.test(channel.url) && video.canPlayType('application/vnd.apple.mpegurl')) { video.src = channel.url; video.load(); return; } if (/\.m3u8/i.test(channel.url)) { fail('format', 'HLS.js não está disponível e o browser não suporta HLS nativo.'); return; } video.src = channel.url; video.load(); startPlayback(); };
/* Controlled stream sessions: a new load is allowed only after the previous
   play() promise has settled. This block intentionally overrides the older
   compatibility wrappers above without changing playlist URLs. */
let tvplusActiveSession = null;
let tvplusSessionSerial = 0;
let tvplusSessionQueue = Promise.resolve();

function tvplusTrace(session, event, details = {}) {
  const payload = { session: session?.id ?? null, channel: session?.channel?.name ?? null, event, ...details };
  console.debug('[TVPlus stream]', payload);
  if (session) session.trace.push({ at: new Date().toISOString(), ...payload });
}

function tvplusDelay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function tvplusErrorKind(error, detail = '') {
  const name = error?.name || '';
  const text = `${error?.message || ''} ${detail}`.toLowerCase();
  if (name === 'AbortError' || /interrupted by a new load request|aborted by a new load/i.test(text)) return 'cancelled';
  if (/pipeline_error_initialization_failed|codec|decode|demux|bufferaddcodec|unsupported|media_error/i.test(text)) return 'format';
  if (name === 'NotAllowedError') return 'autoplay';
  if (/network|timeout|manifest|fragload|levelload|404|403|5\d\d/i.test(text)) return 'network';
  return 'unavailable';
}

function tvplusMessageFor(kind, detail) {
  const messages = {
    format: ['Codec/formato incompatível', 'O browser não conseguiu inicializar ou descodificar o vídeo. O fornecedor pode estar a entregar HEVC, áudio incompatível ou uma variante não suportada.'],
    network: ['Falha de rede', 'A ligação ao fornecedor foi interrompida, bloqueada ou excedeu o tempo limite.'],
    unavailable: ['Stream indisponível', 'O canal não entregou uma reprodução válida dentro do limite.'],
    autoplay: ['Reprodução bloqueada', 'O browser bloqueou a reprodução automática. Usa o controlo Play do vídeo.']
  };
  const [title, explanation] = messages[kind] || messages.unavailable;
  return [title, `${explanation}${detail ? ` ${detail}` : ''}`];
}

function tvplusClearSessionTimers(session) {
  if (!session) return;
  clearTimeout(session.timeout);
  clearTimeout(session.retryTimer);
  session.timeout = null;
  session.retryTimer = null;
}

function tvplusDetachVideo(session) {
  const video = $('#video');
  if (!video || !session) return;
  for (const [event, handler] of session.videoListeners) video.removeEventListener(event, handler);
  session.videoListeners = [];
  video.onplaying = null;
  video.onerror = null;
  video.onabort = null;
  video.pause();
  tvplusTrace(session, 'video.pause/cancel');
}

function tvplusCancelActiveSession(reason = 'switch') {
  const session = tvplusActiveSession;
  tvplusActiveSession = null;
  playerRequestId += 1;
  if (!session) return Promise.resolve();
  session.cancelled = true;
  tvplusClearSessionTimers(session);
  tvplusTrace(session, 'session.cancel', { reason, playPending: session.playPending });
  tvplusDetachVideo(session);
  const pending = session.playPromise ? session.playPromise.catch(() => {}) : Promise.resolve();
  return Promise.race([pending, tvplusDelay(500)]).then(() => {
    if (session.hls) {
      tvplusTrace(session, 'hls.destroy');
      session.hls.destroy();
      session.hls = null;
    }
    const video = $('#video');
    if (video) {
      video.removeAttribute('src');
      tvplusTrace(session, 'video.load/cleanup');
      video.load();
    }
  });
}

function tvplusShowStreamError(session, kind, detail = '') {
  if (!session || session.cancelled) return;
  const message = $('#player-message');
  const [title, explanation] = tvplusMessageFor(kind, detail);
  message.className = 'player-message error';
  message.innerHTML = playerMessage(title, explanation, '<button class="ghost-button" id="retry-stream">Tentar novamente</button> <button class="ghost-button" id="next-stream">Mudar de canal</button>');
  $('#retry-stream').onclick = () => connectStream(session.channel);
  $('#next-stream').onclick = () => stepChannel(1);
  tvplusTrace(session, 'session.error', { kind, detail });
}

function tvplusEndSession(session, kind, detail = '') {
  if (!session || session.ended || session.cancelled) return;
  session.ended = true;
  tvplusClearSessionTimers(session);
  if (kind === 'cancelled' || kind === 'autoplay') {
    if (kind === 'autoplay') tvplusShowStreamError(session, kind, detail);
    return;
  }
  const canRetry = (kind === 'network' || kind === 'unavailable') && session.retryCount < PLAYER_MAX_RETRIES;
  if (canRetry) {
    const attempt = session.retryCount + 2;
    const message = $('#player-message');
    message.className = 'player-message';
    message.innerHTML = playerMessage('A tentar novamente…', `${kind === 'network' ? 'Falha de rede.' : 'O stream não respondeu.'} Tentativa ${attempt} de ${PLAYER_MAX_RETRIES + 1}.`);
    tvplusTrace(session, 'retry.scheduled', { kind, attempt });
    const retryGeneration = tvplusSessionSerial;
    tvplusCancelActiveSession('retry').then(() => {
      if (tvplusSessionSerial !== retryGeneration) return;
      session.retryTimer = setTimeout(() => {
        if (tvplusSessionSerial === retryGeneration) connectStream(session.channel, session.retryCount + 1);
      }, 1000);
    });
    return;
  }
  tvplusShowStreamError(session, kind, detail);
  tvplusCancelActiveSession('final-error');
}

function tvplusStartSession(channel, retryCount, requestId) {
  if (requestId !== tvplusSessionSerial) return;
  const video = $('#video');
  const message = $('#player-message');
  const session = { id: requestId, channel, retryCount, trace: [], videoListeners: [], playPromise: null, playPending: false, hls: null, timeout: null, retryTimer: null, cancelled: false, ended: false, mediaRecovered: false };
  tvplusActiveSession = session;
  playerRequestId = requestId;
  const current = () => tvplusActiveSession === session && !session.cancelled && requestId === tvplusSessionSerial;
  const hasVideo = () => video.videoWidth > 1 && video.videoHeight > 1;
  const ready = () => { if (!current() || !hasVideo() || session.ended) return; session.ended = true; tvplusClearSessionTimers(session); message.classList.add('hidden'); tvplusTrace(session, 'video.ready', { width: video.videoWidth, height: video.videoHeight }); };
  const fail = (kind, detail = '') => { if (!current() || session.ended) return; tvplusEndSession(session, kind, detail); };
  const playOnce = () => {
    if (!current() || session.playPending || session.ended) return;
    session.playPending = true;
    tvplusTrace(session, 'video.play', { stack: new Error().stack });
    let result;
    try { result = video.play(); } catch (error) { session.playPending = false; fail(tvplusErrorKind(error), error.message); return; }
    session.playPromise = Promise.resolve(result);
    session.playPromise.then(() => tvplusTrace(session, 'play.resolved')).catch((error) => {
      const kind = session.cancelled ? 'cancelled' : tvplusErrorKind(error);
      tvplusTrace(session, 'play.rejected', { name: error?.name, message: error?.message, kind, stack: error?.stack });
      if (kind !== 'cancelled' && kind !== 'autoplay') fail(kind, error?.message || '');
      else if (kind === 'autoplay') fail(kind, error?.message || '');
    }).finally(() => { session.playPending = false; });
  };
  const listen = (event, handler) => { video.addEventListener(event, handler); session.videoListeners.push([event, handler]); };
  for (const event of ['loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'playing', 'error', 'abort', 'emptied', 'stalled', 'waiting']) {
    listen(event, () => tvplusTrace(session, `video.${event}`, { readyState: video.readyState, error: video.error?.code || null, width: video.videoWidth, height: video.videoHeight }));
  }
  listen('loadedmetadata', () => { if (video.readyState >= 1) playOnce(); });
  listen('canplay', () => { if (video.readyState >= 3) playOnce(); });
  video.onplaying = ready;
  video.onerror = () => { const code = video.error?.code; fail(code === 3 ? 'format' : code === 2 ? 'network' : 'unavailable', video.error?.message || `MediaError ${code || 'desconhecido'}.`); };
  video.onabort = () => tvplusTrace(session, 'video.abort/callback');
  message.className = 'player-message';
  message.innerHTML = '<span class="player-spinner"></span><strong>A ligar ao canal…</strong><small>Uma única sessão está a negociar o stream.</small>';
  tvplusTrace(session, 'session.start', { retryCount, url: channel.url });
  session.timeout = setTimeout(() => fail('unavailable', `Timeout após ${PLAYER_TIMEOUT_MS / 1000}s.`), PLAYER_TIMEOUT_MS);
  if (/\.m3u8/i.test(channel.url) && window.Hls && Hls.isSupported()) {
    session.hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1, fragLoadingMaxRetry: 1 });
    for (const event of [Hls.Events.MEDIA_ATTACHED, Hls.Events.MANIFEST_LOADING, Hls.Events.MANIFEST_PARSED, Hls.Events.FRAG_LOADING, Hls.Events.FRAG_LOADED, Hls.Events.ERROR]) session.hls.on(event, (_event, data) => tvplusTrace(session, `hls.${event}`, data ? { type: data.type, details: data.details, fatal: data.fatal, level: data.level } : {}));
    session.hls.on(Hls.Events.MEDIA_ATTACHED, () => { if (current() && session.hls) { tvplusTrace(session, 'hls.loadSource'); session.hls.loadSource(channel.url); } });
    session.hls.on(Hls.Events.MANIFEST_PARSED, () => playOnce());
    session.hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!current() || !data?.fatal) return;
      const detail = data.details || data.type || 'Erro fatal HLS';
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !session.mediaRecovered) { session.mediaRecovered = true; tvplusTrace(session, 'hls.recoverMediaError', { detail }); session.hls.recoverMediaError(); return; }
      fail(tvplusErrorKind(null, detail), detail);
    });
    tvplusTrace(session, 'hls.attachMedia');
    session.hls.attachMedia(video);
    return;
  }
  if (/\.m3u8/i.test(channel.url) && video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = channel.url;
    tvplusTrace(session, 'video.load/native-hls');
    video.load();
    return;
  }
  if (/\.m3u8/i.test(channel.url)) { fail('format', 'HLS.js não está disponível e o browser não suporta HLS nativo.'); return; }
  video.src = channel.url;
  tvplusTrace(session, 'video.load/direct');
  video.load();
  playOnce();
}

function stopActiveStream(reason = 'switch') {
  tvplusSessionSerial += 1;
  return tvplusCancelActiveSession(reason);
}

connectStream = function(channel, retryCount = 0) {
  const requestId = ++tvplusSessionSerial;
  tvplusSessionQueue = tvplusSessionQueue.catch(() => {}).then(() => tvplusCancelActiveSession('new-session')).then(() => tvplusStartSession(channel, retryCount, requestId));
  return tvplusSessionQueue;
};

async function toggleFullscreen() { const panel = $('#player-panel'); const video = $('#video'); const active = document.fullscreenElement || document.webkitFullscreenElement; try { if (active) { if (document.exitFullscreen) await document.exitFullscreen(); else if (document.webkitExitFullscreen) document.webkitExitFullscreen(); } else if (panel.requestFullscreen) { await panel.requestFullscreen(); } else if (panel.webkitRequestFullscreen) { panel.webkitRequestFullscreen(); } else if (video.webkitRequestFullscreen) { video.webkitRequestFullscreen(); } else { showToast('Ecrã inteiro não é suportado neste browser'); return; } } catch (error) { console.warn('Fullscreen indisponível', error); showToast('Não foi possível abrir o ecrã inteiro'); } }
function updateFullscreenState() { const button = $('#fullscreen-player'); const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement); button.setAttribute('aria-pressed', String(active)); button.textContent = active ? '× Sair do ecrã inteiro' : '⛶ Ecrã inteiro'; if (active && screen.orientation?.lock) screen.orientation.lock('landscape').catch(() => {}); else if (!active && screen.orientation?.unlock) screen.orientation.unlock(); }
function stepChannel(direction) { if (!state.channels.length) return; const next = (state.current + direction + state.channels.length) % state.channels.length; openPlayer(state.channels[next].id); }
document.addEventListener('click', (event) => { const viewButton = event.target.closest('[data-view]'); if (viewButton) navigate(viewButton.dataset.view); const groupButton = event.target.closest('[data-group]'); if (groupButton) { state.group = groupButton.dataset.group; renderGroups(); renderChannels(); } const favButton = event.target.closest('[data-fav]'); if (favButton) { event.stopPropagation(); toggleFavorite(favButton.dataset.fav); } const openButton = event.target.closest('[data-open]'); if (openButton) openPlayer(openButton.dataset.open); });
document.addEventListener('click', (event) => { const compatibilityButton = event.target.closest('[data-compatibility]'); if (!compatibilityButton || compatibilityButton.disabled) return; state.compatibility = compatibilityButton.dataset.compatibility; renderChannels(); });
$('#channel-search').addEventListener('input', (event) => { state.search = event.target.value.trim(); renderChannels(); });
$('#favorites-filter').addEventListener('click', () => { state.favoritesOnly = !state.favoritesOnly; $('#favorites-filter').classList.toggle('active', state.favoritesOnly); renderChannels(); });
$('#refresh-playlist').addEventListener('click', loadPlaylist); $('#close-player').addEventListener('click', closePlayer); $('.player-backdrop').addEventListener('click', closePlayer); $('#prev-channel').addEventListener('click', () => stepChannel(-1)); $('#next-channel').addEventListener('click', () => stepChannel(1)); $('#fullscreen-player').addEventListener('click', toggleFullscreen); document.addEventListener('fullscreenchange', updateFullscreenState); document.addEventListener('webkitfullscreenchange', updateFullscreenState); $('#player-favorite').addEventListener('click', () => { if (state.current >= 0) toggleFavorite(state.channels[state.current].id); });
$('#clear-data').addEventListener('click', () => { state.favorites=[]; state.recent=[]; state.confirmed.clear(); saveLocal(); renderChannels(); renderFavorites(); renderRecent(); showToast('Favoritos, histórico e confirmações limpos'); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && $('#player-modal').classList.contains('open')) closePlayer(); if ($('#player-modal').classList.contains('open') && event.key === 'ArrowRight') stepChannel(1); if ($('#player-modal').classList.contains('open') && event.key === 'ArrowLeft') stepChannel(-1); });
loadPlaylist();

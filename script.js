/* VLC-Style Player - renderer logic */
(() => {
  'use strict';

  const api = window.api;
  if (!api) {
    document.body.innerHTML = '<div style="padding:24px;font-family:sans-serif;color:#eee">Run this app with Electron: <code>npm start</code></div>';
    return;
  }

  const $ = (id) => document.getElementById(id);

  // elements
  const stage = $('stage');
  const frame = $('frame');
  const video = $('video');
  const emptyState = $('emptyState');
  const dropOverlay = $('dropOverlay');
  const osdEl = $('osd');
  const controls = $('controls');
  const curTime = $('curTime');
  const durTime = $('durTime');
  const seek = $('seek');
  const btnPlay = $('btnPlay');
  const playIcon = $('playIcon');
  const btnPrev = $('btnPrev');
  const btnStop = $('btnStop');
  const btnNext = $('btnNext');
  const btnMute = $('btnMute');
  const volIcon = $('volIcon');
  const volume = $('volume');
  const volVal = $('volVal');
  const btnSpeed = $('btnSpeed');
  const btnSub = $('btnSub');
  const btnSnapshot = $('btnSnapshot');
  const btnEQ = $('btnEQ');
  const btnAspect = $('btnAspect');
  const btnLoop = $('btnLoop');
  const btnShuffle = $('btnShuffle');
  const btnPlaylist = $('btnPlaylist');
  const btnFull = $('btnFull');
  const sidebar = $('sidebar');
  const playlistEl = $('playlist');
  const sbFoot = $('sbFoot');
  const speedMenu = $('speedMenu');
  const speedList = $('speedList');
  const aspectMenu = $('aspectMenu');
  const aspectList = $('aspectList');
  const subMenu = $('subMenu');
  const subList = $('subList');
  const eqPanel = $('eqPanel');
  const eqEnable = $('eqEnable');
  const eqPreset = $('eqPreset');
  const eqReset = $('eqReset');
  const eqBands = $('eqBands');
  const eqLabels = $('eqLabels');
  const modal = $('modal');
  const modalTitle = $('modalTitle');
  const modalBody = $('modalBody');

  // state
  const state = {
    playlist: [],
    current: -1,
    repeat: 'none', // none | all | one
    shuffle: false,
    ar: 'fit',
    speed: 1,
    eqEnabled: false,
    eqGains: new Array(10).fill(0),
    eqPreset: 'Flat',
    subtitleName: null,
  };

  let subtitleUrl = null;
  let mediaToken = 0;
  let idleTimer = null;
  let saveTimer = null;
  let seeking = false;
  let lastVolume = 1;

  /* ------------------------------------------------------------- utilities */
  const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36).slice(-4);

  function baseName(p) {
    const parts = String(p).split(/[\\/]/);
    return parts[parts.length - 1] || p;
  }

  function fmt(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }

  let osdTimer = null;
  function osd(msg) {
    if (!msg) return;
    osdEl.textContent = msg;
    osdEl.classList.add('show');
    clearTimeout(osdTimer);
    osdTimer = setTimeout(() => osdEl.classList.remove('show'), 1600);
  }

  function setFill(el, pct) {
    el.style.setProperty('--fill', Math.max(0, Math.min(100, pct)) + '%');
  }

  /* ------------------------------------------------------------ persistence */
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const payload = {
        volume: video.volume,
        muted: video.muted,
        rate: video.playbackRate,
        repeat: state.repeat,
        shuffle: state.shuffle,
        ar: state.ar,
        eq: { enabled: state.eqEnabled, preset: state.eqPreset, gains: state.eqGains },
        playlist: state.playlist.filter((i) => i.path).map((i) => i.path),
        currentIndex: state.current,
      };
      api.saveSettings(payload).catch(() => {});
    }, 350);
  }

  /* --------------------------------------------------------------- playlist */
  function addPathSilent(p) {
    if (!p) return -1;
    if (state.playlist.some((i) => i.path === p)) return -1;
    const item = { id: uid(), name: baseName(p), path: p, url: api.toFileUrl(p), blob: false };
    state.playlist.push(item);
    return state.playlist.length - 1;
  }

  function addPaths(paths, play) {
    let first = -1;
    for (const p of paths) {
      const idx = addPathSilent(p);
      if (idx >= 0 && first < 0) first = idx;
    }
    renderPlaylist();
    updateFoot();
    if (play && first >= 0) selectIndex(first, true);
    persist();
  }

  function renderPlaylist() {
    playlistEl.textContent = '';
    state.playlist.forEach((item, i) => {
      const li = document.createElement('li');
      li.className = 'pl-item' + (i === state.current ? ' current' : '');

      const idx = document.createElement('span');
      idx.className = 'pl-index';
      idx.textContent = String(i + 1);

      const name = document.createElement('span');
      name.className = 'pl-name';
      name.textContent = item.name;
      name.title = item.path || item.name;

      const rm = document.createElement('button');
      rm.className = 'pl-remove';
      rm.textContent = '✕';
      rm.title = 'Remove from playlist';
      rm.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeIndex(i);
      });

      li.append(idx, name, rm);
      li.addEventListener('click', () => {
        if (state.current !== i) selectIndex(i, true);
      });
      playlistEl.appendChild(li);
    });

    if (state.current >= 0) {
      const el = playlistEl.children[state.current];
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }
  }

  function updateFoot() {
    const n = state.playlist.length;
    sbFoot.textContent = n + ' item' + (n === 1 ? '' : 's');
  }

  function removeIndex(i) {
    const item = state.playlist[i];
    if (!item) return;
    if (item.blob && item.url) URL.revokeObjectURL(item.url);
    const wasCurrent = i === state.current;
    state.playlist.splice(i, 1);
    if (state.current > i) state.current -= 1;

    if (wasCurrent) {
      if (state.playlist.length) {
        selectIndex(Math.min(i, state.playlist.length - 1), !video.paused);
      } else {
        resetPlayer();
      }
    }
    renderPlaylist();
    updateFoot();
    persist();
  }

  function clearPlaylist() {
    state.playlist.forEach((item) => {
      if (item.blob && item.url) URL.revokeObjectURL(item.url);
    });
    state.playlist = [];
    state.current = -1;
    resetPlayer();
    renderPlaylist();
    updateFoot();
    persist();
  }

  function resetPlayer() {
    video.pause();
    video.removeAttribute('src');
    video.load();
    clearSubtitle();
    emptyState.hidden = false;
    document.title = 'VLC-Style Player';
    state.current = -1;
    curTime.textContent = '00:00';
    durTime.textContent = '00:00';
    seek.value = 0;
    setFill(seek, 0);
    updatePlayIcon();
  }

  /* ------------------------------------------------------------- media load */
  function selectIndex(i, autoplay) {
    if (i < 0 || i >= state.playlist.length) return;
    state.current = i;
    const item = state.playlist[i];

    video.src = item.url;
    video.load();
    emptyState.hidden = true;
    document.title = item.name + ' — VLC-Style Player';

    clearSubtitle();
    renderPlaylist();

    if (autoplay) video.play().catch(() => {});
    if (item.path) autoLoadSubtitle(item, ++mediaToken);

    persist();
  }

  async function autoLoadSubtitle(item, token) {
    const subPath = await api.autoSubtitle(item.path);
    if (token !== mediaToken || !subPath) return;
    // only auto-apply if still the active item
    if (state.current < 0 || state.playlist[state.current] !== item) return;
    loadSubtitleFile(subPath, true);
  }

  /* -------------------------------------------------------------- subtitles */
  function srtToVtt(text) {
    const s = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    const blocks = s.split(/\n{2,}/);
    const out = [];
    for (const block of blocks) {
      const lines = block.split('\n');
      if (/^\d+$/.test((lines[0] || '').trim())) lines.shift();
      const body = lines.join('\n').trim();
      if (body) out.push(body);
    }
    let vtt = out.join('\n\n');
    vtt = vtt.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    return 'WEBVTT\n\n' + vtt;
  }

  function assTime(t) {
    const m = /^(\d+):(\d{2}):(\d{2})[.:](\d{1,2})$/.exec(String(t).trim());
    if (!m) return null;
    const h = Number(m[1]);
    const mi = Number(m[2]);
    const s = Number(m[3]);
    const cs = String(m[4]).padEnd(2, '0').slice(0, 2);
    return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(s).padStart(2, '0')}.${cs}0`;
  }

  function assToVtt(text) {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    let fields = null;
    const cues = [];
    for (const line of lines) {
      if (/^Format:/i.test(line) && /Text/i.test(line)) {
        fields = line
          .replace(/^Format:\s*/i, '')
          .split(',')
          .map((x) => x.trim().toLowerCase());
        continue;
      }
      if (/^Dialogue:/i.test(line) && fields) {
        const rest = line.replace(/^Dialogue:\s*/i, '');
        const parts = rest.split(',');
        const textIndex = fields.indexOf('text');
        const start = parts[1];
        const end = parts[2];
        let body = textIndex >= 0 ? parts.slice(textIndex).join(',') : parts[parts.length - 1];
        body = body.replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').trim();
        const s = assTime(start);
        const e = assTime(end);
        if (s && e && body) cues.push(`${s} --> ${e}\n${body}`);
      }
    }
    return 'WEBVTT\n\n' + cues.join('\n\n');
  }

  function toVtt(name, content) {
    const c = String(content || '');
    if (/^\uFEFF?WEBVTT/.test(c)) return c.replace(/^\uFEFF/, '');
    if (/\[Script Info\]/i.test(c) || /^\s*Dialogue:/im.test(c)) return assToVtt(c);
    return srtToVtt(c);
  }

  function clearSubtitle() {
    document.querySelectorAll('video track[data-role="subtitle"]').forEach((t) => t.remove());
    if (subtitleUrl) {
      URL.revokeObjectURL(subtitleUrl);
      subtitleUrl = null;
    }
    state.subtitleName = null;
    if (btnSub) btnSub.classList.remove('active');
  }

  function mountSubtitle(name, vtt) {
    clearSubtitle();
    const blob = new Blob([vtt], { type: 'text/vtt' });
    subtitleUrl = URL.createObjectURL(blob);
    const track = document.createElement('track');
    track.kind = 'subtitles';
    track.label = name || 'Subtitle';
    track.srclang = 'und';
    track.default = true;
    track.id = 'subtitleTrack';
    track.dataset.role = 'subtitle';
    track.src = subtitleUrl;
    video.appendChild(track);
    track.addEventListener('load', () => {
      try { track.track.mode = 'showing'; } catch (e) { /* ignore */ }
    });
    setTimeout(() => {
      try { track.track.mode = 'showing'; } catch (e) { /* ignore */ }
    }, 120);
    state.subtitleName = name || 'Subtitle';
    btnSub.classList.add('active');
    osd('Subtitle: ' + state.subtitleName);
  }

  async function loadSubtitleFile(path, silent) {
    const res = await api.readSubtitle(path);
    if (!res || res.error) {
      osd('Could not read subtitle');
      return;
    }
    mountSubtitle(res.name, toVtt(res.name, res.content));
    if (!silent) hidePopovers();
  }

  async function openSubtitleDialog() {
    const r = await api.openSubtitle();
    if (r && !r.canceled && r.filePaths[0]) loadSubtitleFile(r.filePaths[0]);
    hidePopovers();
  }

  function toggleSubtitles() {
    const track = video.querySelector('track[data-role="subtitle"]');
    if (!track) {
      openSubtitleDialog();
      return;
    }
    let showing = true;
    try { showing = track.track && track.track.mode === 'showing'; } catch (e) { showing = true; }
    try { track.track.mode = showing ? 'hidden' : 'showing'; } catch (e) { /* ignore */ }
    btnSub.classList.toggle('active', !showing);
    osd(showing ? 'Subtitles off' : 'Subtitles on');
  }

  function buildSubMenu() {
    subList.textContent = '';
    const add = (label, fn, selected) => {
      const d = document.createElement('div');
      d.className = 'pop-item' + (selected ? ' selected' : '');
      const s = document.createElement('span');
      s.textContent = label;
      d.appendChild(s);
      if (selected) {
        const c = document.createElement('span');
        c.className = 'check';
        c.textContent = '✓';
        d.appendChild(c);
      }
      d.addEventListener('click', () => {
        fn();
      });
      subList.appendChild(d);
    };
    const track = video.querySelector('track[data-role="subtitle"]');
    let showing = false;
    try { showing = !!(track && track.track && track.track.mode === 'showing'); } catch (e) { showing = false; }

    add('Off', () => { if (track && track.track) track.track.mode = 'hidden'; btnSub.classList.remove('active'); hidePopovers(); osd('Subtitles off'); }, !showing && !!track);
    add('Add Subtitle File…', openSubtitleDialog, false);
    if (state.subtitleName) {
      add(state.subtitleName, () => { if (track && track.track) track.track.mode = 'showing'; btnSub.classList.add('active'); hidePopovers(); osd('Subtitles on'); }, showing);
    }
  }

  /* --------------------------------------------------------------- snapshot */
  async function takeSnapshot() {
    if (!video.videoWidth) {
      osd('No video to capture');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    let dataUrl;
    try {
      dataUrl = canvas.toDataURL('image/png');
    } catch (e) {
      osd('Snapshot blocked by this source');
      return;
    }
    try {
      await api.saveSnapshot(dataUrl);
      osd('Snapshot saved to Pictures');
    } catch (e) {
      osd('Snapshot failed');
    }
  }

  /* --------------------------------------------------------------- playback */
  function updatePlayIcon() {
    const playing = !video.paused && !video.ended && video.readyState > 2;
    playIcon.setAttribute('d', playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5v14l11-7z');
    btnPlay.title = playing ? 'Pause (Space)' : 'Play (Space)';
    document.body.classList.toggle('is-playing', playing);
  }

  function togglePlay() {
    if (!video.src) {
      if (state.playlist.length) selectIndex(state.current >= 0 ? state.current : 0, true);
      else openFiles();
      return;
    }
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  function stop() {
    video.pause();
    try { video.currentTime = 0; } catch (e) { /* ignore */ }
    updatePlayIcon();
    osd('Stopped');
  }

  function next(auto) {
    const n = state.playlist.length;
    if (!n) return;
    if (state.shuffle && n > 1) {
      let r;
      do { r = Math.floor(Math.random() * n); } while (r === state.current);
      selectIndex(r, true);
      return;
    }
    if (state.current + 1 < n) selectIndex(state.current + 1, true);
    else if (auto) {
      if (state.repeat === 'all') selectIndex(0, true);
    } else selectIndex(0, true);
  }

  function prev() {
    const n = state.playlist.length;
    if (!n) return;
    if (video.currentTime > 3) {
      video.currentTime = 0;
      return;
    }
    const i = state.current - 1;
    selectIndex(i >= 0 ? i : n - 1, true);
  }

  function handleEnded() {
    updatePlayIcon();
    if (state.repeat === 'one') {
      video.currentTime = 0;
      video.play().catch(() => {});
      return;
    }
    const n = state.playlist.length;
    if (!n) return;
    if (state.shuffle && n > 1) {
      next(true);
      return;
    }
    if (state.current + 1 < n) selectIndex(state.current + 1, true);
    else if (state.repeat === 'all') selectIndex(0, true);
  }

  function seekBy(sec) {
    if (!isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + sec));
    osd((sec > 0 ? '+' : '') + sec + 's');
  }

  function frameStep(dir) {
    if (!isFinite(video.duration)) return;
    video.pause();
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + dir / 30));
  }

  /* ---------------------------------------------------------------- volume */
  function syncVolumeUI() {
    const v = video.muted ? 0 : video.volume;
    volume.value = v;
    setFill(volume, v * 100);
    volVal.textContent = Math.round(v * 100) + '%';
    btnMute.classList.toggle('active', video.muted);
    volIcon.setAttribute(
      'd',
      video.muted || v === 0
        ? 'M3 9v6h4l5 5V4L7 9H3zm16.5 1.5l-1.4-1.4L16 11.2l-2.1-2.1-1.4 1.4L14.6 12.6l-2.1 2.1 1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4-2.1-2.1z'
        : 'M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z'
    );
  }

  function setVolume(v, showOsd) {
    v = Math.max(0, Math.min(1, v));
    video.muted = false;
    video.volume = v;
    if (v > 0) lastVolume = v;
    syncVolumeUI();
    if (showOsd) osd('Volume ' + Math.round(v * 100) + '%');
    persist();
  }

  function changeVolume(delta) {
    setVolume((video.muted ? 0 : video.volume) + delta, true);
  }

  function toggleMute() {
    video.muted = !video.muted;
    if (!video.muted && video.volume === 0) video.volume = lastVolume || 0.5;
    syncVolumeUI();
    osd(video.muted ? 'Muted' : 'Unmuted');
    persist();
  }

  /* ----------------------------------------------------------------- speed */
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

  function speedLabel(v) {
    return (v === 1 ? '1.0' : String(v)) + '×';
  }

  function setSpeed(v) {
    video.playbackRate = v;
    state.speed = v;
    btnSpeed.textContent = speedLabel(v);
    speedList.querySelectorAll('.pop-item').forEach((el) => {
      el.classList.toggle('selected', Number(el.dataset.speed) === v);
    });
    persist();
  }

  function buildSpeedList() {
    speedList.textContent = '';
    SPEEDS.forEach((v) => {
      const d = document.createElement('div');
      d.className = 'pop-item';
      d.dataset.speed = v;
      const s = document.createElement('span');
      s.textContent = speedLabel(v);
      d.appendChild(s);
      const c = document.createElement('span');
      c.className = 'check';
      c.textContent = '✓';
      c.style.visibility = 'hidden';
      d.appendChild(c);
      d.addEventListener('click', () => {
        setSpeed(v);
        hidePopovers();
        osd('Speed ' + speedLabel(v));
      });
      speedList.appendChild(d);
    });
    speedList.querySelectorAll('.pop-item').forEach((el) => {
      if (Number(el.dataset.speed) === state.speed) el.classList.add('selected');
    });
  }

  function stepSpeed(dir) {
    const idx = SPEEDS.indexOf(state.speed);
    const nextIdx = Math.max(0, Math.min(SPEEDS.length - 1, (idx < 0 ? 3 : idx) + dir));
    setSpeed(SPEEDS[nextIdx]);
    osd('Speed ' + speedLabel(SPEEDS[nextIdx]));
  }

  /* ----------------------------------------------------------- aspect ratio */
  const ARS = [
    ['fit', 'Fit (native)'],
    ['crop', 'Crop'],
    ['stretch', 'Stretch'],
    ['16:9', '16:9'],
    ['4:3', '4:3'],
    ['1:1', '1:1'],
  ];

  function setAR(ar) {
    state.ar = ar;
    stage.dataset.ar = ar;
    aspectList.querySelectorAll('.pop-item').forEach((el) => {
      el.classList.toggle('selected', el.dataset.ar === ar);
    });
    layoutFrame();
    osd('Aspect: ' + (ARS.find((a) => a[0] === ar) || [ar, ar])[1]);
    persist();
  }

  function buildAspectList() {
    aspectList.textContent = '';
    ARS.forEach(([key, label]) => {
      const d = document.createElement('div');
      d.className = 'pop-item';
      d.dataset.ar = key;
      const s = document.createElement('span');
      s.textContent = label;
      d.appendChild(s);
      const c = document.createElement('span');
      c.className = 'check';
      c.textContent = '✓';
      c.style.visibility = 'hidden';
      d.appendChild(c);
      d.addEventListener('click', () => {
        setAR(key);
        hidePopovers();
      });
      aspectList.appendChild(d);
    });
    aspectList.querySelectorAll('.pop-item').forEach((el) => {
      if (el.dataset.ar === state.ar) el.classList.add('selected');
    });
  }

  function layoutFrame() {
    const rect = stage.getBoundingClientRect();
    const custom = { '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1 }[state.ar];
    if (custom) {
      const w = rect.width;
      const h = rect.height;
      let fw;
      let fh;
      if (w / h > custom) {
        fh = h;
        fw = h * custom;
      } else {
        fw = w;
        fh = w / custom;
      }
      frame.style.width = Math.round(fw) + 'px';
      frame.style.height = Math.round(fh) + 'px';
      video.style.objectFit = 'fill';
    } else {
      frame.style.width = '100%';
      frame.style.height = '100%';
      video.style.objectFit = state.ar === 'crop' ? 'cover' : state.ar === 'stretch' ? 'fill' : 'contain';
    }
  }

  /* ------------------------------------------------------------------- eq */
  const FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const PRESETS = {
    Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    Rock: [5, 4, 2, -1, -2, 0, 2, 4, 5, 5],
    Pop: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2],
    Jazz: [3, 2, 1, 2, -2, -2, 0, 1, 2, 3],
    Classical: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4],
    Bass: [8, 7, 5, 3, 1, 0, 0, 0, 0, 0],
    Treble: [0, 0, 0, 0, 0, 0, 2, 4, 6, 8],
    Vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
  };

  let audioCtx = null;
  let eqSource = null;
  let eqNodes = [];
  let eqSliders = [];

  function ensureAudioGraph() {
    if (audioCtx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
      eqSource = audioCtx.createMediaElementSource(video);
      eqNodes = FREQS.map((f, i) => {
        const b = audioCtx.createBiquadFilter();
        b.type = 'peaking';
        b.frequency.value = f;
        b.Q.value = 1.0;
        b.gain.value = state.eqGains[i] || 0;
        return b;
      });
      eqSource.connect(eqNodes[0]);
      for (let i = 0; i < eqNodes.length - 1; i++) eqNodes[i].connect(eqNodes[i + 1]);
      eqNodes[eqNodes.length - 1].connect(audioCtx.destination);
      return true;
    } catch (e) {
      audioCtx = null;
      return false;
    }
  }

  function applyEq() {
    if (!state.eqEnabled) {
      if (eqNodes.length) eqNodes.forEach((b) => { b.gain.value = 0; });
      return;
    }
    if (!ensureAudioGraph()) {
      osd('Equalizer unavailable for this source');
      state.eqEnabled = false;
      eqEnable.checked = false;
      return;
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    eqNodes.forEach((b, i) => { b.gain.value = state.eqGains[i] || 0; });
  }

  function buildEQ() {
    eqLabels.textContent = '';
    eqBands.textContent = '';
    eqSliders = [];

    FREQS.forEach((f, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'eq-band';

      const val = document.createElement('span');
      val.className = 'eq-val';
      val.textContent = (state.eqGains[i] > 0 ? '+' : '') + state.eqGains[i];

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '-12';
      slider.max = '12';
      slider.step = '1';
      slider.value = state.eqGains[i];
      slider.setAttribute('aria-label', f + ' Hz');
      slider.addEventListener('input', () => {
        state.eqGains[i] = Number(slider.value);
        val.textContent = (state.eqGains[i] > 0 ? '+' : '') + state.eqGains[i];
        updateEqSliderFill(slider, state.eqGains[i]);
        state.eqPreset = 'Custom';
        eqPreset.value = 'Custom';
        applyEq();
        persist();
      });

      const hz = document.createElement('span');
      hz.className = 'eq-hz';
      hz.textContent = f >= 1000 ? f / 1000 + 'k' : String(f);

      wrap.append(val, slider, hz);
      eqBands.appendChild(wrap);
      eqSliders.push(slider);
      updateEqSliderFill(slider, state.eqGains[i]);
    });

    // preset options
    eqPreset.textContent = '';
    [...Object.keys(PRESETS), 'Custom'].forEach((name) => {
      const o = document.createElement('option');
      o.value = name;
      o.textContent = name;
      eqPreset.appendChild(o);
    });

    eqEnable.addEventListener('change', () => {
      state.eqEnabled = eqEnable.checked;
      applyEq();
      persist();
    });

    eqPreset.addEventListener('change', () => {
      const name = eqPreset.value;
      state.eqPreset = name;
      if (PRESETS[name]) {
        state.eqGains = PRESETS[name].slice();
        eqSliders.forEach((s, i) => {
          s.value = state.eqGains[i];
          updateEqSliderFill(s, state.eqGains[i]);
          const valEl = s.parentElement.querySelector('.eq-val');
          if (valEl) valEl.textContent = (state.eqGains[i] > 0 ? '+' : '') + state.eqGains[i];
        });
      }
      applyEq();
      persist();
    });

    eqReset.addEventListener('click', () => {
      state.eqGains = new Array(10).fill(0);
      state.eqPreset = 'Flat';
      eqPreset.value = 'Flat';
      eqSliders.forEach((s, i) => {
        s.value = 0;
        updateEqSliderFill(s, 0);
        const valEl = s.parentElement.querySelector('.eq-val');
        if (valEl) valEl.textContent = '0';
      });
      applyEq();
      persist();
    });
  }

  function updateEqSliderFill(slider, value) {
    const pct = ((Number(value) + 12) / 24) * 100;
    slider.style.setProperty('--fill', pct + '%');
  }

  function toggleEq() {
    eqPanel.hidden = !eqPanel.hidden;
    btnEQ.classList.toggle('active', !eqPanel.hidden);
    if (!eqPanel.hidden) hidePopovers();
  }

  /* -------------------------------------------------------- fullscreen etc */
  async function toggleFullscreen() {
    const isFs = await api.toggleFullScreen();
    btnFull.classList.toggle('active', !!isFs);
  }

  let alwaysOnTop = false;
  async function toggleAlwaysOnTop() {
    alwaysOnTop = !alwaysOnTop;
    await api.setAlwaysOnTop(alwaysOnTop);
    osd(alwaysOnTop ? 'Always on top: on' : 'Always on top: off');
  }

  /* ------------------------------------------------------------- popovers */
  function hidePopovers() {
    speedMenu.hidden = true;
    aspectMenu.hidden = true;
    subMenu.hidden = true;
  }

  function togglePopover(el) {
    const willOpen = el.hidden;
    hidePopovers();
    if (willOpen) el.hidden = false;
  }

  /* ----------------------------------------------------------------- modal */
  function showModal(title, html) {
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modal.hidden = false;
  }
  function closeModal() {
    modal.hidden = true;
  }

  function showShortcuts() {
    const rows = [
      ['Play / Pause', 'Space'],
      ['Seek ±5s', '← / →'],
      ['Volume ±5%', '↑ / ↓'],
      ['Mute', 'M'],
      ['Fullscreen', 'F / F11'],
      ['Subtitles', 'V'],
      ['Snapshot', 'S'],
      ['Frame step', 'E'],
      ['Playlist', 'L / Ctrl+L'],
      ['Repeat mode', 'R'],
      ['Shuffle', 'H'],
      ['Speed', '[ / ]'],
      ['Previous / Next', 'Ctrl+← / Ctrl+→'],
      ['Open file', 'Ctrl+O'],
      ['Open folder', 'Ctrl+Shift+O'],
      ['Open network stream', 'Ctrl+N'],
      ['Media information', 'Ctrl+I'],
    ];
    const html =
      rows
        .map(([label, key]) => `<div class="shortcut-row"><span>${label}</span><kbd>${key}</kbd></div>`)
        .join('') + '<p style="margin-top:12px;color:#9a9a9a">VLC-Style Player is inspired by VLC but is not affiliated with VideoLAN.</p>';
    showModal('Keyboard Shortcuts', html);
  }

  /* ----------------------------------------------------------- menu actions */
  function handleAction(action) {
    if (!action) return;
    if (action.startsWith('aspect:')) {
      setAR(action.slice(7));
      return;
    }
    switch (action) {
      case 'open-files': openFiles(); break;
      case 'open-folder': openFolder(); break;
      case 'open-url': openUrlDialog(); break;
      case 'media-info': showMediaInfo(); break;
      case 'open-subtitle': openSubtitleDialog(); break;
      case 'play-pause': togglePlay(); break;
      case 'stop': stop(); break;
      case 'next': next(false); break;
      case 'prev': prev(); break;
      case 'speed-up': stepSpeed(1); break;
      case 'speed-down': stepSpeed(-1); break;
      case 'speed-normal': setSpeed(1); osd('Speed 1.0×'); break;
      case 'vol-up': changeVolume(0.05); break;
      case 'vol-down': changeVolume(-0.05); break;
      case 'mute': toggleMute(); break;
      case 'fullscreen': toggleFullscreen(); break;
      case 'fullscreen-on': btnFull.classList.add('active'); layoutFrame(); break;
      case 'fullscreen-off': btnFull.classList.remove('active'); layoutFrame(); break;
      case 'snapshot': takeSnapshot(); break;
      case 'toggle-playlist': toggleSidebar(); break;
      case 'toggle-eq': toggleEq(); break;
      case 'repeat-cycle': cycleRepeat(); break;
      case 'shuffle-toggle': toggleShuffle(); break;
      case 'always-on-top': toggleAlwaysOnTop(); break;
      case 'toggle-subtitles': toggleSubtitles(); break;
      case 'shortcuts': showShortcuts(); break;
      case 'show-snapshots': api.snapshotsFolder().then((p) => api.openPath(p)); break;
      default: break;
    }
  }

  function cycleRepeat() {
    state.repeat = state.repeat === 'none' ? 'all' : state.repeat === 'all' ? 'one' : 'none';
    btnLoop.classList.toggle('active', state.repeat !== 'none');
    btnLoop.title = 'Repeat: ' + (state.repeat === 'none' ? 'off' : state.repeat);
    osd('Repeat: ' + (state.repeat === 'none' ? 'off' : state.repeat === 'all' ? 'all' : 'one'));
    persist();
  }

  function toggleShuffle() {
    state.shuffle = !state.shuffle;
    btnShuffle.classList.toggle('active', state.shuffle);
    osd(state.shuffle ? 'Shuffle on' : 'Shuffle off');
    persist();
  }

  function toggleSidebar() {
    sidebar.classList.toggle('collapsed');
    btnPlaylist.classList.toggle('active', !sidebar.classList.contains('collapsed'));
    setTimeout(layoutFrame, 0);
  }

  /* -------------------------------------------------------------- controls */
  document.querySelectorAll('input[type="range"]').forEach((el) => {
    const refresh = () => setFill(el, ((el.value - el.min) / (el.max - el.min)) * 100);
    el.addEventListener('input', refresh);
  });

  // seek
  seek.addEventListener('input', () => {
    seeking = true;
    if (isFinite(video.duration)) {
      video.currentTime = (Number(seek.value) / 1000) * video.duration;
    }
    setFill(seek, Number(seek.value) / 10);
  });
  seek.addEventListener('change', () => { seeking = false; });

  video.addEventListener('timeupdate', () => {
    if (seeking) return;
    if (isFinite(video.duration) && video.duration > 0) {
      const p = (video.currentTime / video.duration) * 1000;
      seek.value = p;
      setFill(seek, p / 10);
    }
    curTime.textContent = fmt(video.currentTime);
  });

  video.addEventListener('loadedmetadata', () => {
    durTime.textContent = fmt(video.duration);
    layoutFrame();
  });
  video.addEventListener('durationchange', () => {
    durTime.textContent = fmt(video.duration);
  });
  video.addEventListener('play', () => {
    updatePlayIcon();
    wakeControls();
    if (state.eqEnabled) applyEq();
  });
  video.addEventListener('pause', () => {
    updatePlayIcon();
    wakeControls(true);
  });
  video.addEventListener('ended', handleEnded);
  video.addEventListener('volumechange', syncVolumeUI);
  video.addEventListener('error', () => {
    if (video.src) osd('Cannot play this file (unsupported format?)');
  });

  // buttons
  btnPlay.addEventListener('click', togglePlay);
  btnPrev.addEventListener('click', prev);
  btnNext.addEventListener('click', () => next(false));
  btnStop.addEventListener('click', stop);
  btnMute.addEventListener('click', toggleMute);
  btnSnapshot.addEventListener('click', takeSnapshot);
  btnEQ.addEventListener('click', toggleEq);
  btnSpeed.addEventListener('click', () => togglePopover(speedMenu));
  btnAspect.addEventListener('click', () => togglePopover(aspectMenu));
  btnSub.addEventListener('click', () => { buildSubMenu(); togglePopover(subMenu); });
  btnLoop.addEventListener('click', cycleRepeat);
  btnShuffle.addEventListener('click', toggleShuffle);
  btnPlaylist.addEventListener('click', toggleSidebar);
  btnFull.addEventListener('click', toggleFullscreen);

  volume.addEventListener('input', () => setVolume(Number(volume.value)));
  volume.addEventListener('input', () => setFill(volume, Number(volume.value) * 100));

  $('emptyOpen').addEventListener('click', openFiles);
  $('emptyFolder').addEventListener('click', openFolder);
  $('sbAdd').addEventListener('click', openFiles);
  $('sbAddFolder').addEventListener('click', openFolder);
  $('sbClear').addEventListener('click', clearPlaylist);
  $('sbClose').addEventListener('click', toggleSidebar);
  $('eqClose').addEventListener('click', toggleEq);
  $('modalClose').addEventListener('click', closeModal);

  // stage interactions
  stage.addEventListener('click', (e) => {
    if (e.target === video || e.target === frame) togglePlay();
  });
  stage.addEventListener('dblclick', (e) => {
    if (e.target === video || e.target === frame) toggleFullscreen();
  });

  stage.addEventListener('mousemove', () => wakeControls());
  stage.addEventListener('mouseleave', () => wakeControls(true));

  function wakeControls(forceShow) {
    controls.classList.remove('hidden');
    if (forceShow) return;
    clearTimeout(idleTimer);
    if (!video.paused) {
      idleTimer = setTimeout(() => {
        if (!video.paused) controls.classList.add('hidden');
      }, 2600);
    }
  }

  // close popovers on outside click
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.popover') && !e.target.closest('#btnSpeed') && !e.target.closest('#btnAspect') && !e.target.closest('#btnSub')) {
      hidePopovers();
    }
  });

  // drag/drop
  ['dragenter', 'dragover'].forEach((evt) => {
    document.addEventListener(evt, (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      dropOverlay.classList.add('active');
    });
  });
  document.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null) dropOverlay.classList.remove('active');
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    dropOverlay.classList.remove('active');
    const files = Array.from(e.dataTransfer.files || []);
    const videoFiles = files.filter(
      (f) => /^video\//.test(f.type) || /\.(mp4|m4v|mkv|webm|avi|mov|ogv|ogg|wmv|flv|ts|mpg|mpeg|3gp)$/i.test(f.name)
    );
    if (!videoFiles.length) {
      osd('No video files found');
      return;
    }
    let first = -1;
    for (const f of videoFiles) {
      if (state.playlist.some((i) => i.name === f.name && i.blob && i.size === f.size)) continue;
      const url = URL.createObjectURL(f);
      const item = { id: uid(), name: f.name, path: null, url, blob: true, size: f.size };
      state.playlist.push(item);
      if (first < 0) first = state.playlist.length - 1;
    }
    renderPlaylist();
    updateFoot();
    if (first >= 0) selectIndex(first, true);
  });

  // keyboard
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const tag = (t && t.tagName) || '';
    const isTextInput = tag === 'TEXTAREA' || (tag === 'INPUT' && t.type !== 'range');
    if (isTextInput) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return; // menus own the combos

    const isRange = tag === 'INPUT' && t.type === 'range';

    switch (e.code) {
      case 'Space':
        if (isRange) return;
        e.preventDefault();
        togglePlay();
        break;
      case 'ArrowLeft':
        if (isRange) return;
        e.preventDefault();
        seekBy(-5);
        break;
      case 'ArrowRight':
        if (isRange) return;
        e.preventDefault();
        seekBy(5);
        break;
      case 'ArrowUp':
        if (isRange) return;
        e.preventDefault();
        changeVolume(0.05);
        break;
      case 'ArrowDown':
        if (isRange) return;
        e.preventDefault();
        changeVolume(-0.05);
        break;
      case 'KeyM': toggleMute(); break;
      case 'KeyF': toggleFullscreen(); break;
      case 'KeyV': toggleSubtitles(); break;
      case 'KeyS': takeSnapshot(); break;
      case 'KeyE': frameStep(e.shiftKey ? -1 : 1); break;
      case 'KeyL': toggleSidebar(); break;
      case 'KeyR': cycleRepeat(); break;
      case 'KeyH': toggleShuffle(); break;
      case 'KeyN': next(false); break;
      case 'KeyP': prev(); break;
      case 'BracketLeft': stepSpeed(-1); break;
      case 'BracketRight': stepSpeed(1); break;
      case 'Escape':
        hidePopovers();
        if (!eqPanel.hidden) toggleEq();
        closeModal();
        break;
      default: break;
    }
  });

  /* ------------------------------------------------------------ open helpers */
  async function openFiles() {
    const r = await api.openFiles();
    if (r && !r.canceled && r.filePaths && r.filePaths.length) addPaths(r.filePaths, true);
  }

  async function openFolder() {
    const r = await api.openFolder();
    if (r && !r.canceled && r.filePaths && r.filePaths[0]) {
      const vids = await api.listVideos(r.filePaths[0]);
      if (vids && vids.length) addPaths(vids, true);
      else osd('No videos found in that folder');
    }
  }

  /* ------------------------------------------------------ network + info */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function playUrl(url) {
    let name;
    try {
      const u = new URL(url);
      name = decodeURIComponent((u.pathname.split('/').pop() || '') || u.hostname) || url;
    } catch (e) {
      name = url;
    }
    const item = { id: uid(), name, path: null, url, blob: false, remote: true };
    state.playlist.push(item);
    renderPlaylist();
    updateFoot();
    selectIndex(state.playlist.length - 1, true);
  }

  function openUrlDialog() {
    const html =
      '<p class="modal-hint">Enter a stream address. Direct links to media files, HLS playlists ' +
      '(.m3u8) and CORS-enabled HTTP streams work in Chromium.</p>' +
      '<input id="urlInput" class="modal-input" type="text" spellcheck="false" placeholder="https://example.com/stream.m3u8" />' +
      '<div class="modal-actions"><button class="btn" id="urlCancel">Cancel</button>' +
      '<button class="btn primary" id="urlGo">Play</button></div>';
    showModal('Open Network Stream', html);
    const input = $('urlInput');
    input.focus();
    const go = () => {
      const url = input.value.trim();
      if (!url) {
        input.focus();
        return;
      }
      closeModal();
      playUrl(url);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        go();
      }
    });
    $('urlCancel').addEventListener('click', closeModal);
    $('urlGo').addEventListener('click', go);
  }

  function showMediaInfo() {
    const item = state.playlist[state.current];
    if (!item) {
      osd('No media loaded');
      return;
    }
    const arLabel = (ARS.find((a) => a[0] === state.ar) || ['', 'Fit'])[1];
    const rows = [
      ['Title', item.name],
      ['Location', item.path || item.url],
      ['Duration', isFinite(video.duration) ? fmt(video.duration) : '—'],
      ['Resolution', video.videoWidth ? video.videoWidth + ' × ' + video.videoHeight : '—'],
      ['Video decoding', 'Chromium (H.264, VP8/VP9, AV1, Theora)'],
      ['Audio', 'Chromium (AAC, MP3, Opus, Vorbis, FLAC, WAV)'],
      ['Playback speed', speedLabel(video.playbackRate)],
      ['Volume', Math.round((video.muted ? 0 : video.volume) * 100) + '%'],
      ['Aspect ratio', arLabel],
      ['Subtitles', state.subtitleName || 'None'],
    ];
    const html = rows
      .map(
        ([k, v]) =>
          '<div class="info-row"><span class="info-key">' +
          esc(k) +
          '</span><span class="info-val">' +
          esc(v) +
          '</span></div>'
      )
      .join('');
    showModal('Media Information', html);
  }

  /* ------------------------------------------------------------------ init */
  async function init() {
    buildSpeedList();
    buildAspectList();
    buildEQ();

    const s = (await api.loadSettings()) || {};

    if (typeof s.volume === 'number') video.volume = Math.max(0, Math.min(1, s.volume));
    video.muted = !!s.muted;
    if (typeof s.rate === 'number') video.playbackRate = Math.max(0.25, Math.min(4, s.rate));
    state.speed = video.playbackRate;
    state.repeat = s.repeat || 'none';
    state.shuffle = !!s.shuffle;
    state.ar = s.ar || 'fit';

    if (s.eq) {
      state.eqEnabled = !!s.eq.enabled;
      state.eqPreset = s.eq.preset || 'Flat';
      if (Array.isArray(s.eq.gains) && s.eq.gains.length === 10) state.eqGains = s.eq.gains.map(Number);
      eqEnable.checked = state.eqEnabled;
      eqPreset.value = state.eqPreset;
      eqSliders.forEach((slider, i) => {
        slider.value = state.eqGains[i];
        updateEqSliderFill(slider, state.eqGains[i]);
        const valEl = slider.parentElement.querySelector('.eq-val');
        if (valEl) valEl.textContent = (state.eqGains[i] > 0 ? '+' : '') + state.eqGains[i];
      });
    }

    btnSpeed.textContent = speedLabel(state.speed);
    btnLoop.classList.toggle('active', state.repeat !== 'none');
    btnLoop.title = 'Repeat: ' + (state.repeat === 'none' ? 'off' : state.repeat);
    btnShuffle.classList.toggle('active', state.shuffle);

    syncVolumeUI();
    setSpeed(state.speed);
    setAR(state.ar);
    setFill(seek, 0);
    updatePlayIcon();

    // restore playlist
    if (Array.isArray(s.playlist)) {
      for (const p of s.playlist) addPathSilent(p);
    }
    renderPlaylist();
    updateFoot();
    if (state.playlist.length) {
      const idx = Math.min(Math.max(0, s.currentIndex || 0), state.playlist.length - 1);
      selectIndex(idx, false);
    }

    // events from main
    api.onMenu(handleAction);
    api.onOpenPaths((paths) => {
      if (paths && paths.length) addPaths(paths, true);
    });

    // layout
    if (window.ResizeObserver) new ResizeObserver(() => layoutFrame()).observe(stage);
    window.addEventListener('resize', layoutFrame);
    document.addEventListener('fullscreenchange', layoutFrame);
    layoutFrame();

    // first gesture resumes audio graph if EQ was enabled
    document.addEventListener('pointerdown', () => {
      if (state.eqEnabled) applyEq();
    }, { once: true });
  }

  init().catch((err) => {
    console.error(err);
    osd('Failed to initialize: ' + (err && err.message ? err.message : err));
  });
})();

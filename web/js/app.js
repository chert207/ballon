/*
 * Баллон — уличный редактор для рисования.
 * Чистый Canvas 2D + Pointer Events, без внешних библиотек.
 * Работает и в браузере (скачивание PNG), и внутри Android-обёртки
 * (сохранение в галерею через window.AndroidBridge).
 */
(function () {
  'use strict';

  var W = 1080;
  var H = 1440;
  var TAU = Math.PI * 2;
  var HISTORY_LIMIT = 24;
  var WALLS = window.BallonWalls.WALLS;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function midpoint(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

  /* ------------------------------------------------------------------ */
  /* Цвет                                                                 */
  /* ------------------------------------------------------------------ */
  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n) || h.length !== 6) return { r: 0, g: 0, b: 0 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbToHex(r, g, b) {
    function c(v) {
      v = clamp(Math.round(v), 0, 255);
      return (v < 16 ? '0' : '') + v.toString(16);
    }
    return ('#' + c(r) + c(g) + c(b)).toUpperCase();
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
  }
  function mix(hex, target, t) {
    var c = hexToRgb(hex);
    return rgbToHex(c.r + (target.r - c.r) * t, c.g + (target.g - c.g) * t, c.b + (target.b - c.b) * t);
  }
  function lighten(hex, t) { return mix(hex, { r: 255, g: 255, b: 255 }, t); }
  function darken(hex, t) { return mix(hex, { r: 10, g: 11, b: 14 }, t); }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h: h, s: max === 0 ? 0 : d / max, v: max };
  }
  function hsvToRgb(h, s, v) {
    h = ((h % 360) + 360) % 360;
    var c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c, r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
  }
  function hsvToHex(h, s, v) {
    var c = hsvToRgb(h, s, v);
    return rgbToHex(c.r, c.g, c.b);
  }
  function normalizeHex(str) {
    var h = String(str || '').replace(/[^0-9a-f]/gi, '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return null;
    return ('#' + h).toUpperCase();
  }

  /* ------------------------------------------------------------------ */
  /* Данные интерфейса                                                    */
  /* ------------------------------------------------------------------ */
  var PRESETS = [
    { hex: '#F7F3E8', name: 'Белый' },
    { hex: '#15151A', name: 'Чёрный' },
    { hex: '#F2FF3D', name: 'Кислотный жёлтый' },
    { hex: '#FF7A1F', name: 'Оранжевый' },
    { hex: '#FF3D8B', name: 'Розовый' },
    { hex: '#FF3B30', name: 'Красный' },
    { hex: '#A66BFF', name: 'Фиолетовый' },
    { hex: '#2F7DFF', name: 'Синий' },
    { hex: '#22E3D6', name: 'Бирюзовый' },
    { hex: '#35E06A', name: 'Зелёный' }
  ];

  var ICONS = {
    spray: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.8 3h3v3h-3z"/><path d="M10.2 6h4.6l.8 2.3H9.4z"/><rect x="9" y="8.3" width="7" height="12.3" rx="2"/><path d="M9 12h7M11.3 14.8v2.8"/><circle cx="6.9" cy="5.5" r=".85" fill="currentColor" stroke="none"/><circle cx="4.9" cy="4.1" r=".65" fill="currentColor" stroke="none"/><circle cx="4.9" cy="6.8" r=".7" fill="currentColor" stroke="none"/><circle cx="6.7" cy="2.9" r=".55" fill="currentColor" stroke="none"/><circle cx="3.1" cy="8.7" r=".6" fill="currentColor" stroke="none"/><circle cx="7.1" cy="8.3" r=".55" fill="currentColor" stroke="none"/><circle cx="2.9" cy="5.4" r=".45" fill="currentColor" stroke="none"/></svg>',
    marker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.8 3.8 20.2 9.2 11.4 18H5.8l-.6-5.4z"/><path d="m12.8 5.8 5.4 5.4"/><path d="M4 21h7"/></svg>',
    neon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 2.5 5 13.2h5.6L9.8 21.5 18.5 10.4h-5.8z"/></svg>',
    eraser: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3a2 2 0 0 1 0-2.8l9.6-9.6a2 2 0 0 1 2.8 0l5.6 5.6a2 2 0 0 1 0 2.8L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>',
    text: '<svg viewBox="0 0 24 24" class="tool__icon--letter" aria-hidden="true"><text x="1.5" y="18.6" font-size="16" font-weight="800" font-family="Rubik, Arial, sans-serif">Aa</text></svg>'
  };

  var TOOLS = [
    { id: 'spray', name: 'Спрей', icon: ICONS.spray, hint: 'Рисуй пальцем — спрей уже заряжен' },
    { id: 'marker', name: 'Маркер', icon: ICONS.marker, hint: 'Маркер: ровная и плотная линия' },
    { id: 'neon', name: 'Неон', icon: ICONS.neon, hint: 'Неон: светится даже на тёмной стене' },
    { id: 'eraser', name: 'Ластик', icon: ICONS.eraser, hint: 'Ластик стирает краску до самой стены' },
    { id: 'text', name: 'Текст', icon: ICONS.text, hint: 'Коснись стены, чтобы поставить надпись' }
  ];

  var FALLBACK_HINTS = {
    spray: 'Рисуй пальцем — спрей уже заряжен',
    marker: 'Маркер: ровная и плотная линия',
    neon: 'Неон: светится даже на тёмной стене',
    eraser: 'Ластик стирает краску до самой стены',
    text: 'Коснись стены, чтобы поставить надпись'
  };

  var state = {
    tool: 'spray',
    color: '#F2FF3D',
    presetIndex: 2,
    wall: 'brick',
    textStyle: 'tag',
    sizes: { spray: 36, marker: 26, neon: 38, eraser: 64, text: 40 }
  };

  /* ------------------------------------------------------------------ */
  /* Ссылки на DOM                                                        */
  /* ------------------------------------------------------------------ */
  var bgCanvas = $('#bgCanvas');
  var paintCanvas = $('#paintCanvas');
  var exportCanvas = $('#exportCanvas');
  var bgCtx = bgCanvas.getContext('2d');
  var paintCtx = paintCanvas.getContext('2d');
  var exportCtx = exportCanvas.getContext('2d', { willReadFrequently: true });

  var stage = $('#stage');
  var wallWrap = $('#wallWrap');
  var hint = $('#hint');
  var cursorRing = $('#cursorRing');
  var undoBtn = $('#undoBtn');
  var redoBtn = $('#redoBtn');
  var saveBtn = $('#saveBtn');
  var clearBtn = $('#clearBtn');
  var paletteScroll = $('#paletteScroll');
  var customColorBtn = $('#customColorBtn');
  var toolsEl = $('#tools');
  var wallBtn = $('#wallBtn');
  var wallNameEl = $('#wallName');
  var wallGrid = $('#wallGrid');
  var sizeRange = $('#sizeRange');
  var sizeOut = $('#sizeOut');
  var scrim = $('#scrim');
  var colorSheet = $('#colorSheet');
  var wallSheet = $('#wallSheet');
  var textSheet = $('#textSheet');
  var confirmDialog = $('#confirmDialog');
  var toastEl = $('#toast');
  var toastIcon = $('#toastIcon');
  var toastText = $('#toastText');

  /* ------------------------------------------------------------------ */
  /* Мелкие элементы интерфейса                                           */
  /* ------------------------------------------------------------------ */
  var toolButtons = {};
  var swatchButtons = [];
  var hintDismissed = false;

  function showToast(text, isError) {
    toastText.textContent = text;
    toastEl.classList.toggle('is-error', !!isError);
    toastIcon.textContent = isError ? '!' : '✓';
    toastEl.classList.add('is-show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      toastEl.classList.remove('is-show');
    }, isError ? 3800 : 2700);
  }

  function updateHint(text) {
    if (hintDismissed) return;
    var label = hint.querySelector('.hint__text');
    if (label) label.textContent = text || FALLBACK_HINTS[state.tool];
  }

  function dismissHint() {
    if (hintDismissed) return;
    hintDismissed = true;
    hint.classList.add('is-hidden');
  }

  function revealSwatch(el) {
    var er = el.getBoundingClientRect();
    var sr = paletteScroll.getBoundingClientRect();
    if (er.left < sr.left) paletteScroll.scrollLeft -= (sr.left - er.left + 12);
    else if (er.right > sr.right) paletteScroll.scrollLeft += (er.right - sr.right + 12);
  }

  function setColor(hex, presetIndex) {
    hex = normalizeHex(hex) || '#F2FF3D';
    state.color = hex;
    state.presetIndex = (typeof presetIndex === 'number') ? presetIndex : -1;
    swatchButtons.forEach(function (b, i) {
      var on = i === state.presetIndex;
      b.classList.toggle('is-selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var customOn = state.presetIndex === -1;
    customColorBtn.classList.toggle('is-selected', customOn);
    customColorBtn.setAttribute('aria-pressed', customOn ? 'true' : 'false');
    if (customOn) {
      customColorBtn.classList.add('has-color');
      customColorBtn.style.setProperty('--custom', hex);
    }
    sizeRange.style.setProperty('--thumb-color', hex);
  }

  function updateSizeUI() {
    var v = clamp(parseInt(sizeRange.value, 10) || 6, 6, 100);
    sizeOut.textContent = String(v);
    var pct = ((v - 6) / 94) * 100;
    sizeRange.style.setProperty('--fill', pct.toFixed(1) + '%');
  }

  function setTool(id) {
    if (!toolButtons[id]) return;
    state.tool = id;
    Object.keys(toolButtons).forEach(function (key) {
      var on = key === id;
      toolButtons[key].classList.toggle('is-active', on);
      toolButtons[key].setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    sizeRange.value = state.sizes[id];
    updateSizeUI();
    updateHint(FALLBACK_HINTS[id]);
    cursorRing.classList.remove('is-visible');
  }

  function buildPalette() {
    PRESETS.forEach(function (p, idx) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch';
      b.dataset.preset = String(idx);
      b.setAttribute('aria-label', p.name);
      b.title = p.name;
      var paint = document.createElement('span');
      paint.className = 'swatch__paint';
      paint.style.background = p.hex;
      b.appendChild(paint);
      b.addEventListener('click', function () {
        setColor(p.hex, idx);
        revealSwatch(b);
      });
      paletteScroll.appendChild(b);
      swatchButtons.push(b);
    });
    customColorBtn.addEventListener('click', openColorPicker);
  }

  function buildTools() {
    TOOLS.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tool';
      b.dataset.tool = t.id;
      b.setAttribute('aria-label', t.name);
      b.title = t.name;
      b.innerHTML = t.icon + '<span class="tool__name">' + t.name + '</span>';
      b.addEventListener('click', function () { setTool(t.id); });
      toolsEl.appendChild(b);
      toolButtons[t.id] = b;
    });
  }

  function setWall(id) {
    var found = null;
    WALLS.forEach(function (w) { if (w.id === id) found = w; });
    if (!found) return;
    state.wall = id;
    window.BallonWalls.render(bgCtx, W, H, id);
    wallNameEl.textContent = found.name;
    $all('.wall-tile', wallGrid).forEach(function (b) {
      var on = b.dataset.wall === id;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function buildWallTiles() {
    WALLS.forEach(function (w) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wall-tile';
      b.dataset.wall = w.id;
      b.setAttribute('aria-label', 'Стена: ' + w.name);
      b.innerHTML = '<span class="wall-tile__preview"><canvas width="180" height="240" aria-hidden="true"></canvas></span>' +
        '<span class="wall-tile__name">' + w.name + '</span>';
      wallGrid.appendChild(b);
      var preview = b.querySelector('canvas');
      window.BallonWalls.render(preview.getContext('2d'), 180, 240, w.id);
      b.addEventListener('click', function () {
        setWall(w.id);
        closeOverlay();
      });
    });
  }

  function fitWall() {
    var rect = stage.getBoundingClientRect();
    var cs = window.getComputedStyle(stage);
    var padL = parseFloat(cs.paddingLeft) || 0;
    var padR = parseFloat(cs.paddingRight) || 0;
    var padT = parseFloat(cs.paddingTop) || 0;
    var padB = parseFloat(cs.paddingBottom) || 0;
    var availW = Math.max(120, rect.width - padL - padR);
    var availH = Math.max(120, rect.height - padT - padB);
    var w = Math.min(availW, availH * (W / H));
    wallWrap.style.width = Math.floor(w) + 'px';
    wallWrap.style.height = Math.floor(w * (H / W)) + 'px';
  }

  /* ------------------------------------------------------------------ */
  /* Модальные окна                                                       */
  /* ------------------------------------------------------------------ */
  var activeOverlay = null;

  function openOverlay(el) {
    if (activeOverlay && activeOverlay !== el) activeOverlay.classList.remove('is-open');
    activeOverlay = el;
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
    scrim.classList.add('is-open');
  }

  function closeOverlay() {
    if (!activeOverlay) return;
    var el = activeOverlay;
    activeOverlay = null;
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
    scrim.classList.remove('is-open');
    if (el === textSheet) clearPendingText();
    if (el === colorSheet) hexInput.blur();
  }

  function bindOverlayBasics() {
    scrim.addEventListener('click', closeOverlay);
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && activeOverlay) closeOverlay();
    });
    window.onAndroidBack = function () {
      if (activeOverlay) { closeOverlay(); return true; }
      return false;
    };
    $('#colorClose').addEventListener('click', closeOverlay);
    $('#colorCancel').addEventListener('click', closeOverlay);
    $('#colorApply').addEventListener('click', applyPicker);
    $('#wallClose').addEventListener('click', closeOverlay);
    wallBtn.addEventListener('click', function () { openOverlay(wallSheet); });
    $('#textClose').addEventListener('click', closeOverlay);
    $('#textCancel').addEventListener('click', closeOverlay);
    $('#confirmCancel').addEventListener('click', closeOverlay);
  }

  /* ------------------------------------------------------------------ */
  /* Выбор своего цвета (HSV-пикер)                                       */
  /* ------------------------------------------------------------------ */
  var svWrap = $('#svWrap');
  var svCanvas = $('#svCanvas');
  var svCtx = svCanvas.getContext('2d');
  var hueWrap = $('#hueWrap');
  var hueCanvas = $('#hueCanvas');
  var hueCtx = hueCanvas.getContext('2d');
  var svMarker = $('#svMarker');
  var hueMarker = $('#hueMarker');
  var colorOld = $('#colorOld');
  var colorNew = $('#colorNew');
  var hexInput = $('#hexInput');
  var picker = { h: 52, s: 0.6, v: 0.8, initial: '#F2FF3D' };
  var svSize = { w: 600, h: 360 };

  function pickerHex() {
    return hsvToHex(picker.h, picker.s, picker.v);
  }

  function drawSVPanel() {
    var c = svCtx, w = svCanvas.width, h = svCanvas.height;
    c.fillStyle = hsvToHex(picker.h, 1, 1);
    c.fillRect(0, 0, w, h);
    var g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    svSize.w = w;
    svSize.h = h;
  }

  function drawHueBar() {
    var w = hueCanvas.width, h = hueCanvas.height;
    var g = hueCtx.createLinearGradient(0, 0, w, 0);
    for (var i = 0; i <= 6; i++) g.addColorStop(i / 6, 'hsl(' + (i * 60) + ', 100%, 50%)');
    hueCtx.fillStyle = g;
    hueCtx.fillRect(0, 0, w, h);
  }

  function setPickerFromHex(hex) {
    var c = hexToRgb(hex);
    var hsv = rgbToHsv(c.r, c.g, c.b);
    if (hsv.s > 0.002 && hsv.v > 0.002) picker.h = hsv.h;
    picker.s = hsv.s;
    picker.v = hsv.v;
  }

  function renderPickerUI(keepInput) {
    var hex = pickerHex();
    colorNew.style.background = hex;
    svMarker.style.left = (picker.s * 100).toFixed(2) + '%';
    svMarker.style.top = ((1 - picker.v) * 100).toFixed(2) + '%';
    svMarker.style.background = hex;
    hueMarker.style.left = ((picker.h / 360) * 100).toFixed(2) + '%';
    if (!keepInput) hexInput.value = hex.slice(1);
  }

  function openColorPicker() {
    picker.initial = state.color;
    picker.h = 52;
    picker.s = 0.6;
    picker.v = 0.8;
    setPickerFromHex(state.color);
    colorOld.style.background = picker.initial;
    drawHueBar();
    drawSVPanel();
    renderPickerUI(false);
    openOverlay(colorSheet);
  }

  function applyPicker() {
    var typed = hexInput.value.trim();
    var finalHex = normalizeHex(typed) || pickerHex();
    closeOverlay();
    setColor(finalHex, -1);
  }

  function bindDrag(el, handler) {
    var dragging = false;
    var pid = null;
    el.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true;
      pid = e.pointerId;
      try { el.setPointerCapture(pid); } catch (err) { /* noop */ }
      handler(e);
      e.preventDefault();
    });
    el.addEventListener('pointermove', function (e) {
      if (!dragging || e.pointerId !== pid) return;
      handler(e);
      e.preventDefault();
    });
    function end(e) {
      if (e.pointerId !== pid) return;
      dragging = false;
      pid = null;
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  }

  function onSVDrag(e) {
    var r = svCanvas.getBoundingClientRect();
    picker.s = clamp((e.clientX - r.left) / r.width, 0, 1);
    picker.v = 1 - clamp((e.clientY - r.top) / r.height, 0, 1);
    renderPickerUI(false);
  }

  function onHueDrag(e) {
    var r = hueCanvas.getBoundingClientRect();
    var x = clamp((e.clientX - r.left) / r.width, 0, 1);
    picker.h = x >= 1 ? 359.99 : x * 360;
    drawSVPanel();
    renderPickerUI(false);
  }

  function bindColorPicker() {
    bindDrag(svWrap, onSVDrag);
    bindDrag(hueWrap, onHueDrag);
    hexInput.addEventListener('input', function () {
      var cleaned = hexInput.value.replace(/[^0-9a-f]/gi, '').toUpperCase().slice(0, 6);
      if (cleaned !== hexInput.value) hexInput.value = cleaned;
      var full = normalizeHex(cleaned);
      if (full) {
        setPickerFromHex(full);
        drawSVPanel();
        renderPickerUI(true);
      }
    });
    hexInput.addEventListener('blur', function () {
      var full = normalizeHex(hexInput.value);
      if (full) {
        setPickerFromHex(full);
        drawSVPanel();
        renderPickerUI(false);
      } else if (activeOverlay === colorSheet) {
        renderPickerUI(false);
      }
    });
    hexInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        hexInput.blur();
        applyPicker();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* История действий                                                     */
  /* ------------------------------------------------------------------ */
  var undoStack = [];
  var redoStack = [];
  var inkCount = 0;

  function updateHistoryUI() {
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
    clearBtn.disabled = inkCount === 0;
  }

  function cropImageData(full, sx, sy, sw, sh) {
    var out = paintCtx.createImageData(sw, sh);
    var src = full.data, dst = out.data, rowBytes = sw * 4;
    for (var row = 0; row < sh; row++) {
      var start = ((sy + row) * W + sx) * 4;
      dst.set(src.subarray(start, start + rowBytes), row * rowBytes);
    }
    return out;
  }

  function pushPatch(before, bx, by, bw, bh, type, addsInk) {
    var x = clamp(Math.floor(bx), 0, W - 1);
    var y = clamp(Math.floor(by), 0, H - 1);
    var x2 = clamp(Math.ceil(bx + bw), x + 1, W);
    var y2 = clamp(Math.ceil(by + bh), y + 1, H);
    var w = x2 - x, h = y2 - y;
    var entry = {
      type: type || 'paint',
      addsInk: addsInk !== false,
      x: x, y: y, w: w, h: h,
      before: cropImageData(before, x, y, w, h),
      after: paintCtx.getImageData(x, y, w, h)
    };
    undoStack.push(entry);
    if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
    redoStack.length = 0;
    if (entry.addsInk) inkCount++;
    updateHistoryUI();
  }

  function settleActiveStroke() {
    if (stroke) {
      activePointerId = null;
      finishStroke();
    }
  }

  function undo() {
    settleActiveStroke();
    if (!undoStack.length) return;
    var e = undoStack.pop();
    paintCtx.putImageData(e.before, e.x, e.y);
    if (e.type === 'clear') inkCount = e.prevInk || 0;
    else if (e.addsInk) inkCount = Math.max(0, inkCount - 1);
    redoStack.push(e);
    updateHistoryUI();
  }

  function redo() {
    settleActiveStroke();
    if (!redoStack.length) return;
    var e = redoStack.pop();
    paintCtx.putImageData(e.after, e.x, e.y);
    if (e.type === 'clear') inkCount = 0;
    else if (e.addsInk) inkCount++;
    undoStack.push(e);
    updateHistoryUI();
  }

  /* ------------------------------------------------------------------ */
  /* Примитивы рисования                                                  */
  /* ------------------------------------------------------------------ */
  function expandBBox(s, x, y) {
    var b = s.bbox;
    if (x < b.minX) b.minX = x;
    if (y < b.minY) b.minY = y;
    if (x > b.maxX) b.maxX = x;
    if (y > b.maxY) b.maxY = y;
  }

  function footprintMargin(tool, size) {
    if (tool === 'spray') return size * 0.62 * 1.55 + 7;
    if (tool === 'marker') return Math.max(2.2, size * 0.52) * 0.6 + 3;
    if (tool === 'neon') return Math.max(3, size * 0.55) * 2.05 + 4;
    if (tool === 'eraser') return Math.max(6, size * 0.85) * 0.6 + 3;
    return 12;
  }

  function makeSpraySprite(radius, color) {
    var R = radius;
    var side = Math.ceil(R * 2 * 1.08) + 2;
    var c = document.createElement('canvas');
    c.width = side;
    c.height = side;
    var ctx = c.getContext('2d');
    var cx = side / 2;
    var g = ctx.createRadialGradient(cx, cx, 0, cx, cx, R * 1.04);
    g.addColorStop(0, rgba(color, 0.125));
    g.addColorStop(0.42, rgba(color, 0.10));
    g.addColorStop(0.72, rgba(color, 0.055));
    g.addColorStop(0.9, rgba(color, 0.018));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cx, R * 1.04, 0, TAU);
    ctx.fill();
    return { canvas: c, offset: cx };
  }

  function stampSpray(s, p) {
    var ctx = paintCtx;
    var sp = s.sprite;
    ctx.drawImage(sp.canvas, p.x - sp.offset, p.y - sp.offset);
    var R = s.radius;
    var count = Math.round(clamp(R * 0.48, 7, 22));
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * TAU;
      var dist = R * (0.15 + Math.pow(Math.random(), 0.62) * 1.12);
      var x = p.x + Math.cos(ang) * dist;
      var y = p.y + Math.sin(ang) * dist;
      var dot = R * (0.045 + Math.pow(Math.random(), 1.7) * 0.11);
      var alpha = 0.10 + Math.random() * 0.20;
      if (dist > R) { alpha *= 0.55; dot *= 0.8; }
      ctx.fillStyle = rgba(s.color, alpha.toFixed(3));
      ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);
    }
  }

  function traceSegment(ctx, seg) {
    ctx.beginPath();
    ctx.moveTo(seg.from.x, seg.from.y);
    if (typeof seg.cx === 'number') ctx.quadraticCurveTo(seg.cx, seg.cy, seg.to.x, seg.to.y);
    else ctx.lineTo(seg.to.x, seg.to.y);
  }

  function strokeLine(seg, s) {
    var ctx = paintCtx;
    var w;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = Math.max(6, s.size * 0.85);
      ctx.strokeStyle = '#000';
      traceSegment(ctx, seg);
      ctx.stroke();
    } else if (s.tool === 'marker') {
      ctx.lineWidth = Math.max(2.2, s.size * 0.52);
      ctx.strokeStyle = s.color;
      traceSegment(ctx, seg);
      ctx.stroke();
    } else if (s.tool === 'neon') {
      w = Math.max(3, s.size * 0.55);
      // Стыки сегментов делаем «встык» (butt), иначе полупрозрачное свечение
      // накладывается само на себя и вдоль линии появляются «бусины».
      // Круглые торцы рисуются точками в начале и в конце штриха.
      ctx.lineCap = 'butt';
      var passes = [
        { lw: w * 3.8, alpha: 0.045, color: s.color },
        { lw: w * 3.0, alpha: 0.075, color: s.color },
        { lw: w * 2.2, alpha: 0.11, color: s.color },
        { lw: w * 1.6, alpha: 0.16, color: s.color },
        { lw: w * 1.14, alpha: 1, color: s.color },
        { lw: w * 0.42, alpha: 1, color: lighten(s.color, 0.74) }
      ];
      for (var i = 0; i < passes.length; i++) {
        ctx.globalAlpha = passes[i].alpha;
        ctx.lineWidth = passes[i].lw;
        ctx.strokeStyle = passes[i].color;
        traceSegment(ctx, seg);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Штрихи и указатель                                                   */
  /* ------------------------------------------------------------------ */
  var stroke = null;
  var activePointerId = null;
  var beforeFull = null;

  function drawDot(s, p) {
    var ctx = paintCtx;
    var w, i, q;
    ctx.save();
    if (s.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, s.size * 0.425), 0, TAU);
      ctx.fill();
    } else if (s.tool === 'marker') {
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.1, s.size * 0.26), 0, TAU);
      ctx.fill();
    } else if (s.tool === 'neon') {
      w = Math.max(3, s.size * 0.55);
      var circles = [
        { r: w * 1.9, a: 0.045, c: s.color },
        { r: w * 1.5, a: 0.075, c: s.color },
        { r: w * 1.1, a: 0.11, c: s.color },
        { r: w * 0.8, a: 0.16, c: s.color },
        { r: w * 0.57, a: 1, c: s.color },
        { r: w * 0.21, a: 1, c: lighten(s.color, 0.74) }
      ];
      for (i = 0; i < circles.length; i++) {
        q = circles[i];
        ctx.globalAlpha = q.a;
        ctx.fillStyle = q.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, q.r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function beginStroke(p) {
    var tool = state.tool;
    var size = state.sizes[tool];
    var color = state.color;
    var margin = footprintMargin(tool, size);
    beforeFull = paintCtx.getImageData(0, 0, W, H);
    stroke = {
      tool: tool,
      size: size,
      color: color,
      points: [p],
      last: p,
      prevMid: null,
      margin: margin,
      bbox: { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }
    };
    if (tool === 'spray') {
      stroke.radius = Math.max(2.6, size * 0.62);
      stroke.spacing = Math.max(2.0, stroke.radius * 0.18);
      stroke.sprite = makeSpraySprite(stroke.radius, color);
      stampSpray(stroke, p);
      stampSpray(stroke, p);
    } else {
      drawDot(stroke, p);
    }
  }

  function extendStroke(p) {
    if (!stroke) return;
    var s = stroke;
    if (s.tool === 'spray') {
      var last = s.last;
      var dx = p.x - last.x, dy = p.y - last.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.4) return;
      var steps = Math.max(1, Math.round(dist / s.spacing));
      for (var i = 1; i <= steps; i++) {
        var t = i / steps;
        stampSpray(s, { x: last.x + dx * t, y: last.y + dy * t });
      }
      s.last = p;
      expandBBox(s, p.x, p.y);
      return;
    }
    var prev = s.points[s.points.length - 1];
    var ddx = p.x - prev.x, ddy = p.y - prev.y;
    if (ddx * ddx + ddy * ddy < 0.6) return;
    s.points.push(p);
    expandBBox(s, p.x, p.y);
    var n = s.points.length;
    if (n === 2) {
      var mid = midpoint(s.points[0], p);
      strokeLine({ from: s.points[0], to: mid }, s);
      s.prevMid = mid;
    } else {
      var cp = s.points[n - 2];
      var m = midpoint(cp, p);
      strokeLine({ from: s.prevMid, cx: cp.x, cy: cp.y, to: m }, s);
      s.prevMid = m;
    }
  }

  function finishStroke() {
    if (!stroke) return;
    var s = stroke;
    stroke = null;
    if (s.tool !== 'spray') {
      var pts = s.points;
      var n = pts.length;
      if (n >= 2) {
        var last = pts[n - 1];
        if (n === 2) {
          strokeLine({ from: s.prevMid, to: last }, s);
        } else {
          var cp = pts[n - 2];
          strokeLine({ from: s.prevMid, cx: cp.x, cy: cp.y, to: last }, s);
        }
        if (s.tool === 'neon') drawDot(s, last);
      }
    }
    var b = s.bbox, m = s.margin;
    var bx = Math.floor(b.minX - m);
    var by = Math.floor(b.minY - m);
    var bw = Math.ceil(b.maxX + m) - bx;
    var bh = Math.ceil(b.maxY + m) - by;
    var before = beforeFull;
    beforeFull = null;
    if (!before) return;
    pushPatch(before, bx, by, bw, bh, 'paint', s.tool !== 'eraser');
    cursorRing.classList.remove('is-visible');
  }

  function canvasPoint(e) {
    var r = wallWrap.getBoundingClientRect();
    return {
      x: clamp((e.clientX - r.left) / r.width * W, 0, W),
      y: clamp((e.clientY - r.top) / r.height * H, 0, H)
    };
  }

  function onPointerDown(e) {
    if (activePointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var p = canvasPoint(e);
    if (state.tool === 'text') {
      e.preventDefault();
      dismissHint();
      openTextAt(p.x, p.y);
      return;
    }
    e.preventDefault();
    dismissHint();
    activePointerId = e.pointerId;
    try { wallWrap.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    cursorRing.classList.remove('is-visible');
    beginStroke(p);
  }

  function onPointerMove(e) {
    if (activePointerId === null) {
      updateCursorRing(e);
      return;
    }
    if (e.pointerId !== activePointerId) return;
    e.preventDefault();
    var list = (typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : null;
    if (!list || !list.length) list = [e];
    for (var i = 0; i < list.length; i++) extendStroke(canvasPoint(list[i]));
  }

  function endPointer(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    activePointerId = null;
    try {
      if (wallWrap.hasPointerCapture && wallWrap.hasPointerCapture(e.pointerId)) {
        wallWrap.releasePointerCapture(e.pointerId);
      }
    } catch (err) { /* noop */ }
    finishStroke();
  }

  function footprintDiameter(tool, size) {
    if (tool === 'spray') return size * 0.62 * 2.1;
    if (tool === 'marker') return Math.max(2.2, size * 0.52);
    if (tool === 'neon') return Math.max(4, size * 0.62);
    if (tool === 'eraser') return Math.max(6, size * 0.85);
    return 0;
  }

  function updateCursorRing(e) {
    if (e.pointerType === 'touch' || state.tool === 'text' || activePointerId !== null) {
      cursorRing.classList.remove('is-visible');
      return;
    }
    var r = wallWrap.getBoundingClientRect();
    var scale = r.width / W;
    var d = Math.max(8, footprintDiameter(state.tool, state.sizes[state.tool]) * scale);
    cursorRing.style.width = d + 'px';
    cursorRing.style.height = d + 'px';
    cursorRing.style.left = (e.clientX - r.left) + 'px';
    cursorRing.style.top = (e.clientY - r.top) + 'px';
    cursorRing.classList.add('is-visible');
  }

  function bindCanvasEvents() {
    wallWrap.addEventListener('pointerdown', onPointerDown);
    wallWrap.addEventListener('pointermove', onPointerMove);
    wallWrap.addEventListener('pointerup', function (e) {
      e.preventDefault();
      endPointer(e);
    });
    wallWrap.addEventListener('pointercancel', endPointer);
    wallWrap.addEventListener('lostpointercapture', endPointer);
    wallWrap.addEventListener('pointerleave', function () {
      cursorRing.classList.remove('is-visible');
    });
    wallWrap.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  /* ------------------------------------------------------------------ */
  /* Граффити-надписи                                                     */
  /* ------------------------------------------------------------------ */
  var pendingText = null;
  var textInput = $('#textInput');
  var textStyles = $('#textStyles');
  var styleChips = $all('.style-chip', textStyles);

  function clearPendingText() {
    pendingText = null;
    textInput.classList.remove('is-invalid');
    textInput.blur();
  }

  function openTextAt(x, y) {
    pendingText = { x: x, y: y };
    textInput.value = '';
    textInput.classList.remove('is-invalid');
    styleChips.forEach(function (c) {
      var on = c.dataset.style === state.textStyle;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    openOverlay(textSheet);
    setTimeout(function () {
      if (activeOverlay === textSheet) textInput.focus();
    }, 340);
  }

  function applyTextInput() {
    if (!pendingText) return;
    var raw = textInput.value.replace(/\r/g, '').trim();
    if (!raw) {
      textInput.classList.remove('is-invalid');
      void textInput.offsetWidth;
      textInput.classList.add('is-invalid');
      textInput.focus();
      return;
    }
    var pos = pendingText;
    closeOverlay();
    dismissHint();
    commitText(raw, pos.x, pos.y);
  }

  function commitText(raw, cx, cy) {
    var before = paintCtx.getImageData(0, 0, W, H);
    var box = drawGraffitiText(paintCtx, raw, cx, cy, state.color, state.textStyle, state.sizes.text);
    if (!box) return;
    pushPatch(before, box.x - 24, box.y - 24, box.w + 48, box.h + 48, 'text', true);
  }

  function drawGraffitiText(ctx, raw, cx, cy, color, style, sizeVal) {
    var lines = raw.split('\n').map(function (l) {
      return l.replace(/\s+/g, ' ').trim();
    }).filter(Boolean).slice(0, 3);
    if (!lines.length) return null;

    var fontSize = clamp(sizeVal, 6, 100) * 1.45 + 36;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    function measureAll() {
      ctx.font = fontSize + 'px "Ruslan Display", "Rubik", "Segoe UI", sans-serif';
      var max = 0;
      for (var k = 0; k < lines.length; k++) {
        var w = ctx.measureText(lines[k]).width;
        if (w > max) max = w;
      }
      return max;
    }

    var maxW = measureAll();
    var maxAllowed = W * 0.84;
    if (maxW > maxAllowed) {
      fontSize *= maxAllowed / maxW;
      maxW = measureAll();
    }
    var lineH = fontSize * 1.02;
    var totalH = lineH * lines.length;
    if (totalH > H * 0.55) {
      fontSize *= (H * 0.55) / totalH;
      maxW = measureAll();
      lineH = fontSize * 1.02;
      totalH = lineH * lines.length;
    }

    var padX = fontSize * 0.40;
    var padY = fontSize * 0.38;
    var halfW = maxW / 2 + padX;
    var halfH = totalH / 2 + padY;
    var px = (halfW + 12 <= W - halfW - 12) ? clamp(cx, halfW + 12, W - halfW - 12) : W / 2;
    var py = (halfH + 12 <= H - halfH - 12) ? clamp(cy, halfH + 12, H - halfH - 12) : H / 2;
    var top = py - totalH / 2;
    var dark = '#111216';
    var i, y, line;

    if (style === 'bomb') {
      var grad = ctx.createLinearGradient(0, top, 0, top + totalH);
      grad.addColorStop(0, lighten(color, 0.34));
      grad.addColorStop(0.5, color);
      grad.addColorStop(1, darken(color, 0.22));
      ctx.fillStyle = dark;
      for (i = 0; i < lines.length; i++) {
        y = top + lineH * (i + 0.5);
        ctx.fillText(lines[i], px + fontSize * 0.06, y + fontSize * 0.08);
      }
      ctx.lineJoin = 'round';
      ctx.strokeStyle = dark;
      ctx.lineWidth = fontSize * 0.165;
      for (i = 0; i < lines.length; i++) {
        y = top + lineH * (i + 0.5);
        ctx.strokeText(lines[i], px, y);
      }
      ctx.fillStyle = grad;
      for (i = 0; i < lines.length; i++) {
        y = top + lineH * (i + 0.5);
        ctx.fillText(lines[i], px, y);
      }
    } else if (style === 'neon') {
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(17,18,22,0.92)';
      ctx.lineWidth = fontSize * 0.15;
      for (i = 0; i < lines.length; i++) {
        y = top + lineH * (i + 0.5);
        ctx.strokeText(lines[i], px, y);
      }
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = fontSize * 0.52;
      ctx.fillStyle = color;
      for (var pass = 0; pass < 2; pass++) {
        for (i = 0; i < lines.length; i++) {
          y = top + lineH * (i + 0.5);
          ctx.fillText(lines[i], px, y);
        }
      }
      ctx.restore();
      ctx.fillStyle = lighten(color, 0.82);
      for (i = 0; i < lines.length; i++) {
        y = top + lineH * (i + 0.5);
        ctx.fillText(lines[i], px, y);
      }
    } else {
      ctx.fillStyle = dark;
      for (i = 0; i < lines.length; i++) {
        y = top + lineH * (i + 0.5);
        ctx.fillText(lines[i], px + fontSize * 0.06, y + fontSize * 0.075);
      }
      ctx.lineJoin = 'round';
      ctx.strokeStyle = dark;
      ctx.lineWidth = fontSize * 0.12;
      for (i = 0; i < lines.length; i++) {
        y = top + lineH * (i + 0.5);
        ctx.strokeText(lines[i], px, y);
      }
      ctx.fillStyle = color;
      for (i = 0; i < lines.length; i++) {
        y = top + lineH * (i + 0.5);
        ctx.fillText(lines[i], px, y);
      }
    }

    ctx.restore();
    return { x: px - halfW, y: py - halfH, w: halfW * 2, h: halfH * 2 };
  }

  function bindTextTool() {
    textInput.addEventListener('input', function () {
      textInput.classList.remove('is-invalid');
    });
    styleChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.textStyle = chip.dataset.style || 'tag';
        styleChips.forEach(function (c) {
          var on = c === chip;
          c.classList.toggle('is-active', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
    });
    $('#textApply').addEventListener('click', applyTextInput);
  }

  /* ------------------------------------------------------------------ */
  /* Очистка стены                                                        */
  /* ------------------------------------------------------------------ */
  function bindClear() {
    clearBtn.addEventListener('click', function () {
      if (inkCount === 0) return;
      openOverlay(confirmDialog);
    });
    $('#confirmOk').addEventListener('click', function () {
      closeOverlay();
      settleActiveStroke();
      if (inkCount === 0) return;
      var before = paintCtx.getImageData(0, 0, W, H);
      paintCtx.clearRect(0, 0, W, H);
      var after = paintCtx.getImageData(0, 0, W, H);
      var entry = {
        type: 'clear',
        addsInk: false,
        prevInk: inkCount,
        x: 0, y: 0, w: W, h: H,
        before: before,
        after: after
      };
      undoStack.push(entry);
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
      redoStack.length = 0;
      inkCount = 0;
      updateHistoryUI();
      dismissHint();
      showToast('Стена очищена — шаг можно отменить', false);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Сохранение PNG                                                       */
  /* ------------------------------------------------------------------ */
  var saving = false;

  function timeStamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  function saveDrawing() {
    if (saving) return;
    saving = true;
    saveBtn.classList.add('is-busy');
    try {
      exportCtx.save();
      exportCtx.setTransform(1, 0, 0, 1, 0, 0);
      exportCtx.globalAlpha = 1;
      exportCtx.globalCompositeOperation = 'source-over';
      window.BallonWalls.render(exportCtx, W, H, state.wall);
      exportCtx.drawImage(paintCanvas, 0, 0);
      exportCtx.restore();

      var dataUrl = exportCanvas.toDataURL('image/png');
      var filename = 'ballon_' + timeStamp() + '.png';
      var bridge = window.AndroidBridge;

      if (bridge && typeof bridge.saveImage === 'function') {
        var result = String(bridge.saveImage(dataUrl.split(',')[1], filename));
        if (result.indexOf('OK') === 0) {
          showToast('Готово! PNG лежит в Галерее → Ballon', false);
        } else {
          showToast('Не удалось сохранить: ' + result.replace(/^ERR:?/, ''), true);
        }
      } else {
        var a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast('PNG скачан в «Загрузки»', false);
      }
    } catch (err) {
      showToast('Не удалось сохранить: ' + (err && err.message ? err.message : 'ошибка'), true);
    } finally {
      saving = false;
      saveBtn.classList.remove('is-busy');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Запуск                                                               */
  /* ------------------------------------------------------------------ */
  function bindControls() {
    undoBtn.addEventListener('click', undo);
    redoBtn.addEventListener('click', redo);
    saveBtn.addEventListener('click', saveDrawing);
    sizeRange.addEventListener('input', function () {
      var v = clamp(parseInt(sizeRange.value, 10) || 6, 6, 100);
      state.sizes[state.tool] = v;
      updateSizeUI();
    });
  }

  function init() {
    buildPalette();
    buildTools();
    buildWallTiles();
    drawHueBar();
    bindOverlayBasics();
    bindColorPicker();
    bindTextTool();
    bindClear();
    bindCanvasEvents();
    bindControls();

    setColor(PRESETS[state.presetIndex].hex, state.presetIndex);
    setTool(state.tool);
    setWall(state.wall);
    updateHistoryUI();

    fitWall();
    window.addEventListener('resize', fitWall);
    window.addEventListener('orientationchange', function () { setTimeout(fitWall, 140); });
    if (typeof ResizeObserver === 'function') new ResizeObserver(fitWall).observe(stage);

    if (document.fonts && document.fonts.load) {
      document.fonts.load('40px "Ruslan Display"', 'Баллон').catch(function () {});
      document.fonts.load('600 14px "Rubik"', 'Баллон').catch(function () {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

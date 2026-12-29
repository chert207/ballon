// Дымовой набор проверок веб-версии «Баллона» (79 проверок).
// Запуск:  NODE_PATH=<папка с playwright-core> node tests/functional.js
// Переменные окружения:
//   BROWSER_PATH — путь к Chromium/Edge/Chrome (по умолчанию Edge для Windows)
//   SHOTS_DIR    — куда складывать скриншоты (по умолчанию <tmp>/ballon-shots)
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

const EDGE = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const WORK = path.resolve(__dirname, '..');
const OUT = process.env.SHOTS_DIR || path.join(os.tmpdir(), 'ballon-shots');
fs.mkdirSync(OUT, { recursive: true });

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS', name); }
  else { failed++; console.log('  FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    locale: 'ru-RU', acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(pathToFileURL(path.join(WORK, 'web', 'index.html')).href);
  await page.waitForTimeout(700);

  const wallBox = async () => page.locator('#wallWrap').boundingBox();
  const wxy = async (rx, ry) => { const b = await wallBox(); return { x: b.x + b.width * rx, y: b.y + b.height * ry }; };
  const alphaAt = async (rx, ry) => page.evaluate(([rx, ry]) => {
    const c = document.getElementById('paintCanvas');
    const d = c.getContext('2d').getImageData(Math.round(rx * 1080), Math.round(ry * 1440), 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  }, [rx, ry]);
  const bgAt = async (rx, ry) => page.evaluate(([rx, ry]) => {
    const c = document.getElementById('bgCanvas');
    const d = c.getContext('2d').getImageData(Math.round(rx * 1080), Math.round(ry * 1440), 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  }, [rx, ry]);
  const setSize = async (v) => page.locator('#sizeRange').evaluate((el, v) => {
    el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
  const strokeCurve = async (fn, steps, delay) => {
    const b = await wallBox();
    const p0 = fn(0);
    await page.mouse.move(b.x + b.width * p0.x, b.y + b.height * p0.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      const p = fn(i / steps);
      await page.mouse.move(b.x + b.width * p.x, b.y + b.height * p.y);
      if (delay) await page.waitForTimeout(delay);
    }
    await page.mouse.up();
    await page.waitForTimeout(80);
  };
  const tool = async (id) => { await page.locator(`#tools .tool[data-tool="${id}"]`).click(); await page.waitForTimeout(60); };
  const color = async (name) => { await page.locator(`.swatch[title="${name}"]`).click(); await page.waitForTimeout(60); };

  console.log('\n[1] Начальное состояние');
  check('undo disabled', await page.locator('#undoBtn').isDisabled());
  check('redo disabled', await page.locator('#redoBtn').isDisabled());
  check('clear disabled', await page.locator('#clearBtn').isDisabled());
  check('hint visible', await page.locator('#hint').evaluate((el) => !el.classList.contains('is-hidden')));
  check('default wall Кирпич', (await page.locator('#wallName').textContent()) === 'Кирпич');
  check('spray active', await page.locator('.tool[data-tool="spray"]').evaluate((el) => el.classList.contains('is-active')));
  check('no horizontal overflow 390', await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
  const paletteFit = await page.evaluate(() => {
    const s = document.querySelector('#paletteScroll');
    return { sw: s.scrollWidth, cw: s.clientWidth };
  });
  check('palette fits at 390', paletteFit.sw <= paletteFit.cw, paletteFit);

  console.log('\n[2] Маркер, отмена, повтор');
  await tool('marker');
  await color('Розовый');
  await setSize(34);
  check('slider label', (await page.locator('#sizeOut').textContent()) === '34');
  await strokeCurve((t) => ({ x: 0.2 + 0.6 * t, y: 0.25 + 0.06 * Math.sin(t * Math.PI * 2) }), 22, 8);
  await page.waitForTimeout(150);
  check('hint hidden after stroke', await page.locator('#hint').evaluate((el) => el.classList.contains('is-hidden')));
  check('undo enabled', !(await page.locator('#undoBtn').isDisabled()));
  check('clear enabled', !(await page.locator('#clearBtn').isDisabled()));
  const aMark = await alphaAt(0.5, 0.25);
  check('marker painted center', aMark[3] > 200, aMark);
  check('marker is pink', aMark[0] > 200 && aMark[1] < 130 && aMark[2] > 90, aMark);
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(100);
  check('undo removed paint', (await alphaAt(0.5, 0.25))[3] === 0, await alphaAt(0.5, 0.25));
  check('redo enabled after undo', !(await page.locator('#redoBtn').isDisabled()));
  check('clear disabled after undo', await page.locator('#clearBtn').isDisabled());
  await page.locator('#redoBtn').click();
  await page.waitForTimeout(100);
  check('redo restored paint', (await alphaAt(0.5, 0.25))[3] > 200);
  check('redo disabled after redo', await page.locator('#redoBtn').isDisabled());

  console.log('\n[3] Спрей');
  await tool('spray');
  await color('Кислотный жёлтый');
  await setSize(42);
  check('spray size restored', (await page.locator('#sizeRange').inputValue()) === '42');
  await strokeCurve((t) => ({ x: 0.25 + 0.5 * t, y: 0.48 + 0.05 * Math.cos(t * Math.PI * 2.2) }), 30, 10);
  await page.waitForTimeout(200);
  const aSpray = await alphaAt(0.5, 0.432);
  check('spray painted center', aSpray[3] > 80, aSpray);
  check('spray is yellow', aSpray[0] > 180 && aSpray[1] > 180 && aSpray[2] < 140, aSpray);
  // single tap spray
  const tapP = await wxy(0.78, 0.68);
  await page.mouse.click(tapP.x, tapP.y);
  await page.waitForTimeout(120);
  const aTap = await alphaAt(0.78, 0.68);
  check('spray single tap visible', aTap[3] > 20, aTap);

  console.log('\n[4] Неон');
  await tool('neon');
  await color('Бирюзовый');
  await setSize(36);
  await strokeCurve((t) => ({ x: 0.18 + 0.3 * t, y: 0.72 + 0.08 * Math.sin(t * Math.PI) }), 20, 8);
  await page.waitForTimeout(150);
  const aNeonCore = await alphaAt(0.33, 0.8);
  check('neon core painted', aNeonCore[3] > 150, aNeonCore);
  const brightNeon = await page.evaluate(() => {
    const c = document.getElementById('paintCanvas');
    const d = c.getContext('2d').getImageData(Math.round(1080 * 0.15), Math.round(1440 * 0.68), Math.round(1080 * 0.36), Math.round(1440 * 0.22)).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] > 140 && d[i + 1] > 220 && d[i + 2] > 200) n++;
    return n;
  });
  check('neon core has bright highlight', brightNeon > 30, brightNeon);

  console.log('\n[5] Ластик');
  await tool('eraser');
  await setSize(70);
  const b = await wallBox();
  await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.25, { steps: 14 });
  await page.mouse.up();
  await page.waitForTimeout(120);
  check('eraser cleared center', (await alphaAt(0.5, 0.25))[3] === 0, await alphaAt(0.5, 0.25));
  check('eraser kept sides', (await alphaAt(0.25, 0.28))[3] > 150, await alphaAt(0.25, 0.28));
  await page.waitForTimeout(150);

  console.log('\n[6] Текст');
  await tool('text');
  await color('Оранжевый');
  await setSize(52);
  const tp = await wxy(0.52, 0.58);
  await page.mouse.click(tp.x, tp.y);
  await page.waitForTimeout(500);
  check('text sheet opened', await page.locator('#textSheet').evaluate((el) => el.classList.contains('is-open')));
  // empty validation
  await page.locator('#textApply').click();
  await page.waitForTimeout(100);
  check('empty text keeps sheet open', await page.locator('#textSheet').evaluate((el) => el.classList.contains('is-open')));
  check('empty text shows invalid state', await page.locator('#textInput').evaluate((el) => el.classList.contains('is-invalid')));
  await page.locator('#textInput').fill('МЕЧТА');
  await page.locator('.style-chip[data-style="bomb"]').click();
  await page.screenshot({ path: path.join(OUT, 'sheet-text.png') });
  await page.locator('#textApply').click();
  await page.waitForTimeout(500);
  check('text sheet closed after apply', !(await page.locator('#textSheet').evaluate((el) => el.classList.contains('is-open'))));
  // check some pixel in the text row became orange-ish/dark
  const textPixels = await page.evaluate(() => {
    const c = document.getElementById('paintCanvas');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, Math.round(1440 * 0.5), 1080, Math.round(1440 * 0.16)).data;
    let painted = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 20) painted++;
    return painted;
  });
  check('text rendered pixels', textPixels > 3000, textPixels);
  await page.screenshot({ path: path.join(OUT, 'after-text.png') });

  console.log('\n[7] Свой цвет');
  await page.locator('#customColorBtn').click();
  await page.waitForTimeout(450);
  check('color sheet opened', await page.locator('#colorSheet').evaluate((el) => el.classList.contains('is-open')));
  const beforeHex = await page.locator('#hexInput').inputValue();
  // drag hue and SV
  const hueBox = await page.locator('#hueWrap').boundingBox();
  await page.mouse.move(hueBox.x + hueBox.width * 0.05, hueBox.y + hueBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(hueBox.x + hueBox.width * 0.55, hueBox.y + hueBox.height / 2, { steps: 8 });
  await page.mouse.up();
  const svBox = await page.locator('#svWrap').boundingBox();
  await page.mouse.move(svBox.x + svBox.width * 0.1, svBox.y + svBox.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(svBox.x + svBox.width * 0.7, svBox.y + svBox.height * 0.35, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const afterDragHex = await page.locator('#hexInput').inputValue();
  check('hue/SV drag changes hex', afterDragHex !== beforeHex && /^[0-9A-F]{6}$/.test(afterDragHex), { beforeHex, afterDragHex });
  await page.locator('#hexInput').fill('ff7a1f');
  await page.waitForTimeout(80);
  check('hex input uppercased', (await page.locator('#hexInput').inputValue()) === 'FF7A1F');
  await page.screenshot({ path: path.join(OUT, 'sheet-color.png') });
  await page.locator('#colorApply').click();
  await page.waitForTimeout(450);
  check('color sheet closed', !(await page.locator('#colorSheet').evaluate((el) => el.classList.contains('is-open'))));
  check('custom swatch selected', await page.locator('#customColorBtn').evaluate((el) => el.classList.contains('is-selected') && el.classList.contains('has-color')));
  const customBg = await page.locator('#customColorBtn .swatch__paint').evaluate((el) => getComputedStyle(el).backgroundColor);
  check('custom swatch is orange', customBg === 'rgb(255, 122, 31)', customBg);
  const thumbVar = await page.locator('#sizeRange').evaluate((el) => el.style.getPropertyValue('--thumb-color'));
  check('thumb color updated', thumbVar === '#FF7A1F', thumbVar);

  console.log('\n[8] Стены');
  await page.locator('#wallBtn').click();
  await page.waitForTimeout(450);
  check('wall sheet opened', await page.locator('#wallSheet').evaluate((el) => el.classList.contains('is-open')));
  check('4 wall tiles', (await page.locator('.wall-tile').count()) === 4);
  await page.screenshot({ path: path.join(OUT, 'sheet-wall.png') });
  const inkBeforeWall = await alphaAt(0.33, 0.8);
  await page.locator('.wall-tile[data-wall="paper"]').click();
  await page.waitForTimeout(450);
  check('wall sheet closed', !(await page.locator('#wallSheet').evaluate((el) => el.classList.contains('is-open'))));
  check('wall label Бумага', (await page.locator('#wallName').textContent()) === 'Бумага');
  const bgPaper = await bgAt(0.5, 0.06);
  check('paper bg bright', bgPaper[0] > 220 && bgPaper[1] > 210 && bgPaper[2] > 195, bgPaper);
  check('drawing kept after wall change', (await alphaAt(0.33, 0.8))[3] === inkBeforeWall[3]);
  for (const id of ['concrete', 'asphalt']) {
    await page.locator('#wallBtn').click();
    await page.waitForTimeout(360);
    await page.locator(`.wall-tile[data-wall="${id}"]`).click();
    await page.waitForTimeout(360);
    const px = await bgAt(0.5, 0.06);
    console.log('   wall', id, 'sample', px);
  }
  check('wall label Асфальт', (await page.locator('#wallName').textContent()) === 'Асфальт');
  await page.locator('#wallBtn').click();
  await page.waitForTimeout(360);
  await page.locator('.wall-tile[data-wall="brick"]').click();
  await page.waitForTimeout(450);
  check('wall label Кирпич again', (await page.locator('#wallName').textContent()) === 'Кирпич');

  console.log('\n[9] Очистка и отмена очистки');
  await page.locator('#clearBtn').click();
  await page.waitForTimeout(350);
  check('confirm dialog opened', await page.locator('#confirmDialog').evaluate((el) => el.classList.contains('is-open')));
  await page.screenshot({ path: path.join(OUT, 'dialog-clear.png') });
  await page.locator('#confirmCancel').click();
  await page.waitForTimeout(350);
  check('cancel keeps drawing', (await alphaAt(0.33, 0.8))[3] > 100);
  await page.locator('#clearBtn').click();
  await page.waitForTimeout(350);
  await page.locator('#confirmOk').click();
  await page.waitForTimeout(450);
  check('canvas cleared', (await alphaAt(0.33, 0.8))[3] === 0 && (await alphaAt(0.5, 0.5))[3] === 0);
  check('undo enabled after clear', !(await page.locator('#undoBtn').isDisabled()));
  check('clear disabled after clear', await page.locator('#clearBtn').isDisabled());
  await page.locator('#undoBtn').click();
  await page.waitForTimeout(150);
  check('undo restores drawing after clear', (await alphaAt(0.33, 0.8))[3] > 100);
  check('clear enabled after undo clear', !(await page.locator('#clearBtn').isDisabled()));

  console.log('\n[10] Сохранение PNG (браузер)');
  const dlPromise = page.waitForEvent('download', { timeout: 15000 });
  await page.locator('#saveBtn').click();
  const dl = await dlPromise;
  const fname = dl.suggestedFilename();
  const dlPath = path.join(OUT, 'export_browser.png');
  await dl.saveAs(dlPath);
  const buf = fs.readFileSync(dlPath);
  check('download filename pattern', /^ballon_\d{8}_\d{6}\.png$/.test(fname), fname);
  check('PNG signature', buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG');
  check('PNG 1080x1440', buf.readUInt32BE(16) === 1080 && buf.readUInt32BE(20) === 1440, [buf.readUInt32BE(16), buf.readUInt32BE(20)]);
  check('PNG non-trivial size', buf.length > 50000, buf.length);
  await page.waitForTimeout(300);
  check('browser toast shown', (await page.locator('#toastText').textContent()).includes('Загрузки'), await page.locator('#toastText').textContent());

  console.log('\n[11] Сохранение через AndroidBridge (заглушка)');
  await page.evaluate(() => {
    window.__saved = null;
    window.AndroidBridge = {
      saveImage: function (b64, name) {
        window.__saved = { len: b64.length, name: name, head: b64.slice(0, 24) };
        return 'OK:content://media/external/images/media/42';
      },
    };
  });
  await page.locator('#saveBtn').click();
  await page.waitForTimeout(900);
  const saved = await page.evaluate(() => window.__saved);
  check('bridge called with base64', saved && saved.len > 50000 && saved.name.endsWith('.png'), saved);
  check('bridge payload base64 PNG header', saved && saved.head.startsWith('iVBORw0KGgo'), saved && saved.head);
  const toastAndroid = await page.locator('#toastText').textContent();
  check('android toast mentions gallery', toastAndroid.includes('Галерее') && toastAndroid.includes('Ballon'), toastAndroid);
  await page.screenshot({ path: path.join(OUT, 'after-save.png') });
  // error from bridge
  await page.evaluate(() => { window.AndroidBridge = { saveImage: function () { return 'ERR:нет места'; } }; });
  await page.locator('#saveBtn').click();
  await page.waitForTimeout(700);
  check('bridge error toast shown', (await page.locator('#toastEl, #toast').getAttribute('class')).includes('is-error'));
  check('bridge error text', (await page.locator('#toastText').textContent()).includes('нет места'), await page.locator('#toastText').textContent());

  console.log('\n[12] Кнопка «Назад» и закрытие окон');
  await page.locator('#wallBtn').click();
  await page.waitForTimeout(360);
  const back1 = await page.evaluate(() => window.onAndroidBack());
  await page.waitForTimeout(100);
  check('back closes wall sheet', back1 === true && !(await page.locator('#wallSheet').evaluate((el) => el.classList.contains('is-open'))));
  const back2 = await page.evaluate(() => window.onAndroidBack());
  check('back returns false when no overlay', back2 === false);

  console.log('\n[13] Разные размеры экрана');
  for (const vp of [{ w: 360, h: 800, name: '360' }, { w: 320, h: 568, name: '320' }, { w: 412, h: 915, name: '412' }]) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => {
      const q = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
      return { iw: window.innerWidth, ih: window.innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, save: q('.save-btn'), brand: q('.brand'), wall: q('.wall-wrap'), dock: q('.dock'), tools: q('.tools'), settings: q('.settings-row'), clear: q('#clearBtn') };
    });
    check(`no page overflow @${vp.name}`, info.sw === info.iw && info.sh === info.ih, { iw: info.iw, sw: info.sw, ih: info.ih, sh: info.sh });
    check(`topbar fits @${vp.name}`, info.brand.l >= 0 && info.save.r <= info.iw, info);
    check(`wall inside viewport @${vp.name}`, info.wall.l >= 0 && info.wall.r <= info.iw && info.wall.b <= info.dock.t, info);
    check(`controls fit @${vp.name}`, info.clear.r <= info.iw && info.tools.r <= info.iw + 1, { tools: info.tools, clear: info.clear, iw: info.iw });
    await page.screenshot({ path: path.join(OUT, `viewport-${vp.name}.png`) });
  }

  console.log('\n[14] Ошибки консоли');
  check('no console/page errors', errors.length === 0, errors);

  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(2); });

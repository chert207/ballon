/*
 * Ballon — procedural wall textures.
 * Every wall is drawn from scratch into any 3:4 canvas of size w x h.
 * A seeded PRNG keeps each texture stable between renders.
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  var WALLS = [
    { id: 'brick', name: 'Кирпич' },
    { id: 'paper', name: 'Бумага' },
    { id: 'concrete', name: 'Бетон' },
    { id: 'asphalt', name: 'Асфальт' }
  ];

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rrect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function vignette(ctx, w, h, r, g, b, alpha) {
    var grad = ctx.createRadialGradient(
      w * 0.5, h * 0.46, Math.min(w, h) * 0.2,
      w * 0.5, h * 0.5, Math.max(w, h) * 0.74
    );
    grad.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    grad.addColorStop(0.62, 'rgba(' + r + ',' + g + ',' + b + ',' + (alpha * 0.35).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function grain(ctx, w, h, random, perPixel, lightShare, maxSize, strength) {
    var count = Math.round((w * h) * perPixel);
    var unit = Math.max(0.55, w / 1080);
    for (var i = 0; i < count; i++) {
      var x = random() * w;
      var y = random() * h;
      var s = unit * (0.5 + random() * maxSize);
      var a = (0.025 + random() * strength).toFixed(3);
      ctx.fillStyle = random() < lightShare
        ? 'rgba(255,255,255,' + a + ')'
        : 'rgba(0,0,0,' + a + ')';
      ctx.fillRect(x, y, s, s);
    }
  }

  function softBlobs(ctx, w, h, random, count, colors) {
    for (var i = 0; i < count; i++) {
      var x = random() * w;
      var y = random() * h;
      var r = (0.12 + random() * 0.3) * w;
      var c = colors[Math.floor(random() * colors.length)];
      var grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, c);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Кирпич                                                              */
  /* ------------------------------------------------------------------ */
  function drawBrick(ctx, w, h) {
    var random = rng(1907);
    var unit = w / 1080;
    ctx.fillStyle = '#3a2f2a';
    ctx.fillRect(0, 0, w, h);

    var bw = w / 6;
    var bh = bw * 0.41;
    var gap = Math.max(1.2, w * 0.0072);
    var radius = Math.max(1, gap * 0.5);

    for (var row = 0, y = -bh * 0.25; y < h + bh; row++, y += bh) {
      var off = (row % 2 ? -bw / 2 : 0) + (random() - 0.5) * bw * 0.03;
      for (var x = off - bw; x < w + bw; x += bw) {
        var bx = x + gap / 2;
        var by = y + gap / 2;
        var rw = bw - gap;
        var rh = bh - gap;
        var hue = 10 + random() * 8;
        var sat = 33 + random() * 13;
        var lig = 32 + random() * 9;

        rrect(ctx, bx, by, rw, rh, radius);
        ctx.fillStyle = 'hsl(' + hue.toFixed(1) + ' ' + sat.toFixed(1) + '% ' + lig.toFixed(1) + '%)';
        ctx.fill();

        var glow = ctx.createLinearGradient(0, by, 0, by + rh);
        glow.addColorStop(0, 'rgba(255,232,205,0.13)');
        glow.addColorStop(0.28, 'rgba(255,255,255,0)');
        glow.addColorStop(0.78, 'rgba(0,0,0,0)');
        glow.addColorStop(1, 'rgba(0,0,0,0.26)');
        ctx.fillStyle = glow;
        ctx.fill();

        if (random() < 0.11) {
          ctx.fillStyle = 'rgba(28,12,8,0.22)';
          rrect(ctx, bx, by, rw, rh, radius);
          ctx.fill();
        }

        var pores = 2 + Math.floor(random() * 3);
        for (var k = 0; k < pores; k++) {
          ctx.fillStyle = random() < 0.5
            ? 'rgba(0,0,0,0.16)'
            : 'rgba(255,220,190,0.12)';
          ctx.beginPath();
          ctx.ellipse(
            bx + random() * rw, by + random() * rh,
            (0.5 + random() * 1.3) * unit, (0.35 + random() * 0.8) * unit,
            random() * 3, 0, TAU
          );
          ctx.fill();
        }
      }
    }

    softBlobs(ctx, w, h, rng(31), 5, [
      'rgba(255,196,130,0.07)',
      'rgba(0,0,0,0.08)'
    ]);
    grain(ctx, w, h, rng(77), 0.00115, 0.48, 2.1, 0.075);
    vignette(ctx, w, h, 0, 0, 0, 0.32);
  }

  /* ------------------------------------------------------------------ */
  /* Бумага                                                              */
  /* ------------------------------------------------------------------ */
  function drawPaper(ctx, w, h) {
    var random = rng(2204);
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(0, 0, w, h);

    softBlobs(ctx, w, h, rng(12), 7, [
      'rgba(255,255,255,0.35)',
      'rgba(196,174,140,0.10)'
    ]);

    // Тонкая точечная сетка, как в скетчбуке
    var step = w / 22;
    var dot = Math.max(0.75, 1.5 * (w / 1080));
    ctx.fillStyle = 'rgba(72, 96, 122, 0.22)';
    for (var gx = 0; gx <= 22; gx++) {
      for (var gy = 0; gy <= 29; gy++) {
        if (gx % 4 === 0 && gy % 4 === 0) continue;
        ctx.beginPath();
        ctx.arc(gx * step, gy * (h / 29), dot, 0, TAU);
        ctx.fill();
      }
    }

    // Более заметные крестики на пересечениях
    ctx.strokeStyle = 'rgba(72, 96, 122, 0.32)';
    ctx.lineWidth = Math.max(0.8, 1.7 * (w / 1080));
    ctx.lineCap = 'round';
    for (var cx = 0; cx <= 5; cx++) {
      for (var cy = 0; cy <= 7; cy++) {
        var px = cx * 4 * step;
        var py = cy * 4 * (h / 29);
        if (px > w - 1 || py > h - 1) continue;
        ctx.beginPath();
        ctx.moveTo(px - dot * 2.6, py);
        ctx.lineTo(px + dot * 2.6, py);
        ctx.moveTo(px, py - dot * 2.6);
        ctx.lineTo(px, py + dot * 2.6);
        ctx.stroke();
      }
    }

    grain(ctx, w, h, random, 0.0009, 0.35, 1.8, 0.035);
    vignette(ctx, w, h, 92, 70, 40, 0.16);
  }

  /* ------------------------------------------------------------------ */
  /* Бетон                                                               */
  /* ------------------------------------------------------------------ */
  function drawConcrete(ctx, w, h) {
    var random = rng(4801);
    var unit = w / 1080;
    ctx.fillStyle = '#9b9a96';
    ctx.fillRect(0, 0, w, h);

    softBlobs(ctx, w, h, rng(88), 16, [
      'rgba(255,255,255,0.13)',
      'rgba(0,0,0,0.09)',
      'rgba(190,176,152,0.12)',
      'rgba(92,96,104,0.10)'
    ]);

    // Поры и мелкие выбоины
    for (var i = 0; i < 40; i++) {
      var px = random() * w;
      var py = random() * h;
      var pr = (0.8 + random() * 2.8) * unit;
      ctx.fillStyle = 'rgba(40,38,36,' + (0.06 + random() * 0.1).toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * (0.45 + random() * 0.45), random() * 3, 0, TAU);
      ctx.fill();
    }

    // Трещины
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var c = 0; c < 3; c++) {
      var x = (0.12 + random() * 0.76) * w;
      var y = c === 0 ? -6 : random() * h * 0.75;
      var angle = (c === 0 ? 0.9 : -0.6) + (random() - 0.5) * 0.7;
      var pts = [[x, y]];
      var segs = 11 + Math.floor(random() * 6);
      for (var s = 0; s < segs; s++) {
        angle += (random() - 0.5) * 1.05;
        angle = Math.max(0.35, Math.min(2.3, angle));
        x += Math.cos(angle) * w * 0.036;
        y += Math.sin(angle) * w * 0.036;
        pts.push([x, y]);
      }
      var paths = [pts];
      if (c < 2) {
        var mid = pts[Math.floor(pts.length * 0.5)];
        var bx = mid[0], by = mid[1], ba = angle - 0.95;
        var branch = [[bx, by]];
        for (var b = 0; b < 4; b++) {
          ba += (random() - 0.5) * 0.8;
          bx += Math.cos(ba) * w * 0.026;
          by += Math.sin(ba) * w * 0.026;
          branch.push([bx, by]);
        }
        paths.push(branch);
      }
      paths.forEach(function (path) {
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = Math.max(0.7, 1.1 * unit);
        ctx.beginPath();
        ctx.moveTo(path[0][0] + 1.4 * unit, path[0][1] + 1.4 * unit);
        for (var k = 1; k < path.length; k++) ctx.lineTo(path[k][0] + 1.4 * unit, path[k][1] + 1.4 * unit);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(38,36,34,0.34)';
        ctx.lineWidth = Math.max(1, 2.2 * unit);
        ctx.beginPath();
        ctx.moveTo(path[0][0], path[0][1]);
        for (var j = 1; j < path.length; j++) ctx.lineTo(path[j][0], path[j][1]);
        ctx.stroke();
      });
    }

    grain(ctx, w, h, rng(505), 0.0018, 0.5, 2.3, 0.085);
    vignette(ctx, w, h, 0, 0, 0, 0.3);
  }

  /* ------------------------------------------------------------------ */
  /* Асфальт                                                             */
  /* ------------------------------------------------------------------ */
  function drawAsphalt(ctx, w, h) {
    var random = rng(7310);
    var unit = w / 1080;
    ctx.fillStyle = '#20232b';
    ctx.fillRect(0, 0, w, h);

    softBlobs(ctx, w, h, rng(21), 12, [
      'rgba(120,140,170,0.07)',
      'rgba(0,0,0,0.28)',
      'rgba(255,255,255,0.035)'
    ]);

    // Камешки
    for (var i = 0; i < 260; i++) {
      var px = random() * w;
      var py = random() * h;
      var r = (0.8 + random() * 2.4) * unit;
      ctx.fillStyle = random() < 0.55
        ? 'rgba(255,255,255,' + (0.03 + random() * 0.05).toFixed(3) + ')'
        : 'rgba(0,0,0,' + (0.12 + random() * 0.16).toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(px, py, r, r * (0.5 + random() * 0.5), random() * 3, 0, TAU);
      ctx.fill();
    }

    // Мягкий световой блик сверху слева
    var light = ctx.createRadialGradient(w * 0.25, h * 0.15, 0, w * 0.25, h * 0.15, w * 0.9);
    light.addColorStop(0, 'rgba(130,160,200,0.10)');
    light.addColorStop(0.55, 'rgba(130,160,200,0.025)');
    light.addColorStop(1, 'rgba(130,160,200,0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);

    grain(ctx, w, h, rng(903), 0.0017, 0.64, 1.8, 0.065);
    vignette(ctx, w, h, 0, 0, 0, 0.48);
  }

  var PAINTERS = {
    brick: drawBrick,
    paper: drawPaper,
    concrete: drawConcrete,
    asphalt: drawAsphalt
  };

  function render(ctx, w, h, id) {
    var painter = PAINTERS[id] || PAINTERS.brick;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    painter(ctx, w, h);
    ctx.restore();
  }

  global.BallonWalls = {
    WALLS: WALLS,
    render: render
  };
})(window);

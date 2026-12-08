/* 王茹 · 生日快乐 —— Three.js 3D 粒子生日贺卡（重写版：竖屏优先构图）
 * 0-4s 星光 + 日期 → 4s 零点闪白 → 5-12s 蛋糕粒子成型 → 12-17.4s 小熊升起
 * 18-21.4s 名字浮现 → 18.8/21/23.2s 祝福卡 → 26.4s 拉远 + 生日快乐 → 32.6s 终卡
 */
(function () {
  "use strict";

  var qs = new URLSearchParams(location.search);
  var FIXED_T = qs.has("t") ? parseFloat(qs.get("t")) : null;
  var T = {
    flash: 0.9, build0: 0.3, build1: 4.2,
    bear0: 4.4, bear1: 7.2,
    name0: 4.6, name1: 7.0,
    card0: 0, pull: 0, head: 25.2, final: 30.0
  };

  /* ---------- 工具 ---------- */
  var seed = 20261225;
  function rnd() {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rr(a, b) { return a + (b - a) * rnd(); }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function win(t, a, b) { return clamp01((t - a) / (b - a)); }
  function easeOut(k) { var i = 1 - k; return 1 - i * i * i; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function mixRgb(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
  function randSphere(rMin, rMax) {
    var u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = rr(rMin, rMax);
    var s = Math.sqrt(1 - u * u);
    return [r * s * Math.cos(th), r * u * 0.65, r * s * Math.sin(th)];
  }
  function keyCurve(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (var i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        var k = (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
        k = k * k * (3 - 2 * k);
        return lerp(keys[i - 1][1], keys[i][1], k);
      }
    }
    return keys[keys.length - 1][1];
  }

  /* ---------- 颜色 ---------- */
  var WHITE = [1, 0.975, 0.94];
  var CREAM = [1, 0.93, 0.8];
  var COLD = [0.82, 0.9, 1];
  var RED = [1, 0.3, 0.4];
  var PINK = [1, 0.5, 0.58];
  var GOLD = [1, 0.8, 0.45];

  /* ---------- Three 基础 ---------- */
  var canvas = document.getElementById("scene");
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
  var PR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(PR);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x05060c, 1);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 200);

  var VS = [
    "uniform float uTime; uniform float uPR; uniform float uProj; uniform float uSizeMul; uniform float uAlpha;",
    "attribute float aSize; attribute vec3 aColor; attribute float aPhase;",
    "varying vec3 vColor; varying float vAlpha;",
    "void main(){",
    "  vec4 mv = modelViewMatrix * vec4(position,1.0);",
    "  gl_Position = projectionMatrix * mv;",
    "  float tw = 0.62 + 0.38 * sin(uTime*1.6 + aPhase*6.2831);",
    "  vColor = aColor;",
    "  vAlpha = 0.34 + 0.46*tw;",
    "  float px = aSize * 0.0072 * uSizeMul * uProj * uPR / max(-mv.z, 0.001);",
    "  gl_PointSize = clamp(px, 1.0, 44.0);",
    "}"
  ].join("\n");
  var FS = [
    "uniform float uAlpha;",
    "varying vec3 vColor; varying float vAlpha;",
    "void main(){",
    "  vec2 d = gl_PointCoord - 0.5;",
    "  float r = length(d);",
    "  float a = smoothstep(0.5, 0.03, r);",
    "  a = a*a;",
    "  gl_FragColor = vec4(vColor, a*vAlpha*uAlpha);",
    "}"
  ].join("\n");

  function projFactor() {
    return window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
  var uProjVal = projFactor();

  var ALL_MATS = [];
  function makeMat(sizeMul) {
    var m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uPR: { value: PR }, uProj: { value: uProjVal },
        uSizeMul: { value: sizeMul || 1 }, uAlpha: { value: 1 }
      },
      vertexShader: VS, fragmentShader: FS,
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending
    });
    ALL_MATS.push(m);
    return m;
  }

  /* ---------- 粒子构建器 ---------- */
  function Builder() { this.P = []; this.C = []; this.S = []; }
  Builder.prototype.add = function (x, y, z, c, s) {
    this.P.push(x, y, z); this.C.push(c[0], c[1], c[2]); this.S.push(s);
  };
  Builder.prototype.count = function () { return this.S.length; };
  Builder.prototype.build = function (sizeMul) {
    var n = this.count();
    var g = new THREE.BufferGeometry();
    var pos = new Float32Array(n * 3), col = new Float32Array(n * 3), siz = new Float32Array(n), pha = new Float32Array(n);
    pos.set(this.P); col.set(this.C); siz.set(this.S);
    for (var i = 0; i < n; i++) pha[i] = rnd();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(siz, 1));
    g.setAttribute("aPhase", new THREE.BufferAttribute(pha, 1));
    var mat = makeMat(sizeMul);
    var pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    return {
      obj: pts, mat: mat, n: n, geo: g,
      pos: pos, to: new Float32Array(pos), from: new Float32Array(n * 3),
      st: new Float32Array(n), dur: new Float32Array(n), done: false
    };
  };

  function scatterIn(g, t0, t1, dur, spread, yBias) {
    g.to.set(g.pos);
    for (var i = 0; i < g.n; i++) {
      var ty = g.to[i * 3 + 1];
      var norm = yBias ? clamp01((ty + 0.1) / 1.9) : 0.5;
      var delay = norm * 0.55 + rnd() * 0.45;
      g.st[i] = t0 + delay * Math.max(0.001, t1 - t0 - dur);
      g.dur[i] = dur * rr(0.85, 1.2);
      var f = randSphere(spread * 0.7, spread);
      g.from[i * 3] = f[0];
      g.from[i * 3 + 1] = f[1] + ty * 0.3;
      g.from[i * 3 + 2] = f[2];
    }
    g.t1 = t1 + dur;
    return g;
  }

  function updateGroup(g, t) {
    if (g.done) return;
    if (t > g.t1) t = g.t1;
    var pos = g.pos, to = g.to, from = g.from, st = g.st, dur = g.dur, n = g.n;
    for (var i = 0; i < n; i++) {
      var k = (t - st[i]) / dur[i];
      if (k >= 1) {
        pos[i * 3] = to[i * 3]; pos[i * 3 + 1] = to[i * 3 + 1]; pos[i * 3 + 2] = to[i * 3 + 2];
      } else if (k > 0) {
        var e = easeOut(k);
        pos[i * 3] = from[i * 3] + (to[i * 3] - from[i * 3]) * e;
        pos[i * 3 + 1] = from[i * 3 + 1] + (to[i * 3 + 1] - from[i * 3 + 1]) * e;
        pos[i * 3 + 2] = from[i * 3 + 2] + (to[i * 3 + 2] - from[i * 3 + 2]) * e;
      } else {
        pos[i * 3] = from[i * 3]; pos[i * 3 + 1] = from[i * 3 + 1]; pos[i * 3 + 2] = from[i * 3 + 2];
      }
    }
    g.geo.attributes.position.needsUpdate = true;
    if (t >= g.t1) g.done = true;
  }

  /* ---------- 蛋糕（竖向比例，适合竖屏） ---------- */
  function buildCake(b) {
    var i, a, r, y;
    // 托盘
    for (i = 0; i < 520; i++) {
      a = rnd() * Math.PI * 2; r = 1.5 * Math.sqrt(rnd());
      b.add(r * Math.cos(a), -0.03 + (rnd() - 0.5) * 0.02, r * Math.sin(a), mixRgb(WHITE, COLD, 0.45), rr(1.0, 1.9));
    }
    for (i = 0; i < 220; i++) {
      a = rnd() * Math.PI * 2;
      b.add(Math.cos(a) * 1.5, -0.02, Math.sin(a) * 1.5, WHITE, rr(1.4, 2.6));
    }

    var tiers = [
      { r: 1.14, h: 0.52, y: 0.0 },
      { r: 0.84, h: 0.44, y: 0.52 },
      { r: 0.56, h: 0.38, y: 0.96 }
    ];

    tiers.forEach(function (tr, ti) {
      // 侧壁
      var wallN = Math.round(2 * Math.PI * tr.r * tr.h  * 1500);
      for (i = 0; i < wallN; i++) {
        a = rnd() * Math.PI * 2;
        y = tr.y + rnd() * tr.h;
        var rad = tr.r * (1 - 0.01 * rnd());
        var bright = 0.45 + 0.55 * (y - tr.y) / tr.h;
        b.add(Math.cos(a) * rad, y, Math.sin(a) * rad,
          mixRgb(mixRgb(WHITE, COLD, 0.28), WHITE, bright), rr(0.9, 1.7));
      }
      // 顶面
      var topY = tr.y + tr.h;
      var topN = Math.round(Math.PI * tr.r * tr.r * 660);
      for (i = 0; i < topN; i++) {
        a = rnd() * Math.PI * 2; r = tr.r * Math.sqrt(rnd());
        b.add(Math.cos(a) * r, topY + (rnd() - 0.5) * 0.015, Math.sin(a) * r,
          mixRgb(WHITE, CREAM, 0.3 + 0.45 * rnd()), rr(0.9, 1.7));
      }
      // 轮廓高光：顶圈 + 底圈
      for (i = 0; i < 240; i++) {
        a = rnd() * Math.PI * 2;
        b.add(Math.cos(a) * tr.r, topY + 0.01, Math.sin(a) * tr.r, WHITE, rr(1.7, 3.0));
      }
      for (i = 0; i < 180; i++) {
        a = rnd() * Math.PI * 2;
        b.add(Math.cos(a) * tr.r, tr.y + 0.006, Math.sin(a) * tr.r, mixRgb(WHITE, CREAM, 0.35), rr(1.3, 2.3));
      }
      // 奶油滴落边
      if (ti < 2) {
        for (i = 0; i < 380; i++) {
          a = rnd() * Math.PI * 2;
          var w = 0.5 + 0.5 * Math.sin(a * 9 + ti * 2.3);
          b.add(Math.cos(a) * tr.r * 1.004, topY - 0.008 - w * 0.05, Math.sin(a) * tr.r * 1.004,
            mixRgb(WHITE, CREAM, 0.6), rr(1.3, 2.4));
        }
      }
    });

    // 浆果
    [[1.14, 0.5], [0.84, 0.88]].forEach(function (p, pi) {
      var cnt = pi === 0 ? 10 : 7;
      for (var k = 0; k < cnt; k++) {
        var ang = (k / cnt) * Math.PI * 2 + pi * 0.5;
        var cx = Math.cos(ang) * p[0] * 0.9, cz = Math.sin(ang) * p[0] * 0.9, cy = p[1] + 0.02;
        for (var j = 0; j < 42; j++) {
          var v = randSphere(0.015, 0.06);
          b.add(cx + v[0], cy + Math.abs(v[1]) * 0.8, cz + v[2], mixRgb(RED, PINK, rnd() * 0.55), rr(1.1, 2.1));
        }
      }
    });

    // （蜡烛改用「2」「3」数字蜡烛，见下方 digitCandles）

    // 地面光尘环
    for (i = 0; i < 700; i++) {
      a = rnd() * Math.PI * 2;
      r = 1.7 + rnd() * 1.7;
      b.add(Math.cos(a) * r, -0.04 + rnd() * 0.02, Math.sin(a) * r, mixRgb(COLD, WHITE, rnd() * 0.5), rr(0.8, 1.8));
    }
  }

  var cakeB = new Builder();
  buildCake(cakeB);
  var cake = scatterIn(cakeB.build(1.35), T.build0, T.build1, 1.4, 6.6, true);

  /* ---------- 光晕 ---------- */
  function glowTexture() {
    var s = 256, c = document.createElement("canvas");
    c.width = c.height = s;
    var x = c.getContext("2d");
    var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgba(255,228,182,1)");
    g.addColorStop(0.35, "rgba(255,196,132,0.55)");
    g.addColorStop(1, "rgba(255,170,110,0)");
    x.fillStyle = g; x.fillRect(0, 0, s, s);
    return new THREE.CanvasTexture(c);
  }
  var glowTex = glowTexture();
  function addGlow(x, y, z, scale, opacity, color) {
    var mat = new THREE.SpriteMaterial({
      map: glowTex, color: color || 0xffc98a, transparent: true,
      opacity: opacity, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending
    });
    var sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    scene.add(sp);
    return sp;
  }
  var halo = addGlow(0, 0.9, -0.8, 5.4, 0.05, 0xffb877);
  var flameGlow = addGlow(0, 1.62, 0, 1.9, 0.40, 0xffd9a0);

  /* ---------- 小熊剪影（一圈） ---------- */
  function bearCanvas() {
    var S = 300;
    var c = document.createElement("canvas"); c.width = c.height = S;
    var x = c.getContext("2d");
    function ell(cx, cy, rx, ry, rot) { x.beginPath(); x.ellipse(cx, cy, rx, ry, rot || 0, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = "#eef1f7";
    ell(124, 262, 24, 21); ell(176, 262, 24, 21);       // 腿
    ell(150, 206, 63, 60);                               // 身体
    ell(96, 208, 21, 34, 0.5); ell(204, 208, 21, 34, -0.5); // 手
    ell(101, 82, 25, 25); ell(199, 82, 25, 25);          // 耳
    x.fillStyle = "#ffa4b2"; ell(101, 82, 13, 13); ell(199, 82, 13, 13);
    x.fillStyle = "#eef1f7"; ell(150, 122, 53, 52);       // 头
    x.fillStyle = "#d9dfe9"; ell(150, 140, 25, 17);       // 嘴
    x.fillStyle = "#191919"; ell(131, 116, 5.5, 6); ell(169, 116, 5.5, 6);
    x.fillStyle = "#2a2117"; ell(150, 131, 7.5, 5.5);
    x.fillStyle = "#ff4d62"; x.fillRect(94, 166, 112, 27); ell(112, 218, 16, 27, 0.35);
    return c;
  }
  var bearSrc = bearCanvas();

  function sampleCanvas(src, n, spacing, worldH) {
    var w = src.width, h = src.height;
    var data = src.getContext("2d").getImageData(0, 0, w, h).data;
    var pts = [];
    for (var py = 0; py < h; py += spacing) {
      for (var px = 0; px < w; px += spacing) {
        var idx = (py * w + px) * 4;
        if (data[idx + 3] > 140) {
          pts.push({ x: px, y: py, r: data[idx] / 255, g: data[idx + 1] / 255, b: data[idx + 2] / 255 });
        }
      }
    }
    for (var i = pts.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var tmp = pts[i]; pts[i] = pts[j]; pts[j] = tmp; }
    var sel = pts.slice(0, Math.min(n, pts.length));
    var scale = worldH / h;
    return sel.map(function (p) {
      return { x: (p.x - w / 2) * scale, y: (h / 2 - p.y) * scale, c: [p.r, p.g, p.b] };
    });
  }

  var BEAR_SPOTS = [];
  (function () {
    var cnt = 6;
    for (var i = 0; i < cnt; i++) {
      var a = (i / cnt) * Math.PI * 2 + 0.4 + rr(-0.05, 0.05);
      BEAR_SPOTS.push({ a: a, rad: 1.86 + rr(-0.04, 0.04), s: rr(0.95, 1.08), rot: rr(-0.05, 0.05) });
    }
  })();

  var bearGroups = BEAR_SPOTS.map(function (spot) {
    var pts = sampleCanvas(bearSrc, 1000, 3, 1.12);
    var b = new Builder();
    pts.forEach(function (p) {
      b.add(p.x * spot.s, p.y * spot.s, (rnd() - 0.5) * 0.04, p.c, rr(1.1, 2.1));
    });
    var g = b.build(1.25);
    g.obj.position.set(Math.cos(spot.a) * spot.rad, -0.02, Math.sin(spot.a) * spot.rad);
    return g;
  });

  bearGroups.forEach(function (g, bi) {
    g.to.set(g.pos);
    for (var i = 0; i < g.n; i++) {
      g.st[i] = T.bear0 + bi * 0.18 + rnd() * 0.55;
      g.dur[i] = 1.6;
      g.from[i * 3] = g.to[i * 3];
      g.from[i * 3 + 1] = g.to[i * 3 + 1] - rr(1.0, 1.8);
      g.from[i * 3 + 2] = g.to[i * 3 + 2];
    }
    g.t1 = T.bear1 + 1.8;
  });

  /* ---------- 星野 / 雪 ---------- */
  var starB = new Builder();
  for (var si = 0; si < 700; si++) {
    var sp = randSphere(10, 40);
    sp[1] = sp[1] * 1.2 + 1.4;
    starB.add(sp[0], sp[1], sp[2], mixRgb(WHITE, COLD, rnd()), rr(0.7, 2.0));
  }
  var stars = starB.build(1.1);

  var snowB = new Builder();
  for (var fi = 0; fi < 520; fi++) {
    snowB.add(rr(-8, 8), rr(-1, 8), rr(-8, 8), mixRgb(WHITE, CREAM, rnd() * 0.7), rr(0.8, 2.0));
  }
  var snow = snowB.build(1.0);

  /* ---------- 文字粒子 ---------- */
  function textPoints(str, opt) {
    opt = opt || {};
    var font = opt.font || 'bold 150px "Microsoft YaHei","PingFang SC",sans-serif';
    var gap = opt.gap || 2;
    var worldW = opt.width || 1.6;
    var c = document.createElement("canvas");
    var x = c.getContext("2d");
    x.font = font;
    var w = Math.ceil(x.measureText(str).width) + 60;
    var h = 240;
    c.width = w; c.height = h;
    x = c.getContext("2d");
    x.font = font; x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(str, w / 2, h / 2);
    var data = x.getImageData(0, 0, w, h).data;
    var raw = [], minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (var py = 0; py < h; py += gap) {
      for (var px = 0; px < w; px += gap) {
        if (data[(py * w + px) * 4 + 3] > 150) {
          raw.push([px, py]);
          if (px < minX) minX = px; if (px > maxX) maxX = px;
          if (py < minY) minY = py; if (py > maxY) maxY = py;
        }
      }
    }
    var scale = worldW / Math.max(1, maxX - minX);
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var step = Math.max(1, Math.ceil(raw.length / (opt.max || 99999)));
    var out = [];
    for (var i = 0; i < raw.length; i += step) {
      out.push([(raw[i][0] - cx) * scale, (cy - raw[i][1]) * scale]);
    }
    return out;
  }

  function makeText(str, worldW, maxN, font, gap, sizeMul) {
    var pts = textPoints(str, { width: worldW, max: maxN, font: font, gap: gap });
    var b = new Builder();
    pts.forEach(function (p) {
      b.add(p[0], p[1], (rnd() - 0.5) * 0.05, mixRgb(WHITE, [1, 0.86, 0.66], rnd() * 0.5), rr(1.1, 2.2));
    });
    return b.build(sizeMul || 1);
  }


  /* ---------- 数字蜡烛「2」「3」（插在蛋糕顶层） ---------- */
  var CAKE_TOP = 1.34;
  var digitCandles = (function () {
    var b = new Builder();
    var specs = [["2", -0.155], ["3", 0.155]];
    specs.forEach(function (sp) {
      var pts = textPoints(sp[0], {
        width: 0.20, max: 1400,
        font: 'bold 240px "Microsoft YaHei","PingFang SC",sans-serif', gap: 1
      });
      var minY = 1e9, maxY = -1e9;
      pts.forEach(function (p) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; });
      var shift = 0.05 - minY;
      pts.forEach(function (p) {
        b.add(sp[1] + p[0], p[1] + shift, (rnd() - 0.5) * 0.02,
          mixRgb(WHITE, CREAM, rnd() * 0.45), rr(1.2, 2.3));
      });
      var fh = maxY - minY;
      // 烛焰
      for (var i = 0; i < 80; i++) {
        var fv = randSphere(0.004, 0.045);
        b.add(sp[1] + fv[0] * 0.55, fh + 0.10 + Math.abs(fv[1]) * 0.9 + fv[1] * 0.3, fv[2] * 0.5,
          mixRgb(GOLD, [1, 0.55, 0.22], rnd()), rr(1.7, 3.2));
      }
      b.add(sp[1], fh + 0.09, 0, [1, 0.94, 0.7], 3.4);
      b.add(sp[1], fh + 0.13, 0, [1, 0.7, 0.35], 2.2);
    });
    var g = scatterIn(b.build(1.3), 1.7, 3.7, 0.9, 3.6, false);
    g.obj.position.set(0, CAKE_TOP, 0);
    return g;
  })();

  function animText(g, t0, t1, spread) {
    g.to.set(g.pos);
    for (var i = 0; i < g.n; i++) {
      g.st[i] = t0 + rnd() * (t1 - t0 - 1.1);
      g.dur[i] = 1.1 * rr(0.85, 1.15);
      var f = randSphere(spread * 0.55, spread);
      g.from[i * 3] = f[0]; g.from[i * 3 + 1] = f[1]; g.from[i * 3 + 2] = f[2];
    }
    g.t1 = t1 + 1.3;
  }
  
  /* ---------- 镜头 ---------- */
  // RADIUS 以“竖屏基准距离”给出，横向屏幕按 fit 系数拉远
  var RADIUS = [[0, 10.2], [3, 9.4], [8, 8.9], [12, 9.0], [17, 9.2], [22, 9.2], [26, 9.4], [28, 10.6], [32, 12.2], [40, 12.8]];
  var HEIGHT = [[0, 2.2], [3, 2.0], [8, 2.25], [12, 2.1], [17, 2.2], [22, 2.1], [26, 2.2], [28, 1.9], [32, 1.5], [40, 1.4]];
  var FIT_W = 3.55;                    // 需要装进画面的世界宽度
  function aspect() { return window.innerWidth / Math.max(1, window.innerHeight); }
  function fitRadius() { return FIT_W / Math.max(0.2, aspect()) / (2 * Math.tan((camera.fov * Math.PI) / 360)); }
  function rk() { return Math.max(0.55, Math.min(1.15, fitRadius() / 9.0)); }
  var TARGET_Y = 0.5;
  function camAt(t) {
    var k = rk();
    var th = -0.55 + 0.132 * t;
    var r = keyCurve(RADIUS, t) * k;
    var h = keyCurve(HEIGHT, t) * (0.55 + 0.45 * k);
    var shake = 0;
    var d = Math.abs(t - T.flash);
    if (d < 0.5) shake = (1 - d / 0.5) * 0.05 * k;
    camera.position.set(Math.sin(th) * r + (rnd() - 0.5) * shake, h + (rnd() - 0.5) * shake, Math.cos(th) * r);
    camera.lookAt(0, TARGET_Y, 0);
  }

  /* ---------- DOM 时序 ---------- */
  var elBadge = document.getElementById("badge");
  var elFlash = document.getElementById("flash");
  var elHead = document.getElementById("headline");
  var elFinal = document.getElementById("final");
  var shots = [document.getElementById("shot1"), document.getElementById("shot2"), document.getElementById("shot3")];
  // 三个照片镜头的时间窗 [开始, 结束]
  var SHOT_WIN = [[9.0, 13.8], [13.8, 18.6], [18.6, 23.4]];
  var elIntro = document.getElementById("intro");
  var elOpen = document.getElementById("openword");

  function updateDom(t) {
    elFlash.style.opacity = String(Math.max(0, 1 - Math.abs(t - T.flash) / 0.5) * 0.92);
    elIntro.style.opacity = String(win(t, 0.05, 0.65) * (1 - win(t, 0.95, 1.45)));
    elOpen.style.opacity = String(win(t, 1.0, 1.7) * (1 - win(t, 3.0, 3.9)));
    elBadge.style.opacity = String(win(t, 2.6, 3.4) * (1 - win(t, 8.3, 9.0)) + win(t, 24.0, 24.8) * (1 - win(t, 29.8, 30.6)));
    shots.forEach(function (s, i) {
      var a = SHOT_WIN[i][0], b = SHOT_WIN[i][1];
      var o = win(t, a, a + 0.9) * (1 - win(t, b - 0.75, b));
      s.style.opacity = String(o);
      if (o > 0.05) s.classList.add("on"); else s.classList.remove("on");
    });
    elHead.style.opacity = String(win(t, 25.4, 27.2) * (1 - win(t, 29.4, 30.2)));
    var fo = win(t, T.final, T.final + 1.5);
    elFinal.style.opacity = String(fo);
    elFinal.style.pointerEvents = fo > 0.5 ? "auto" : "none";
  }

  document.getElementById("replay").addEventListener("click", function () {
    location.href = location.pathname + location.hash;
  });

  /* ---------- 主循环 ---------- */
  var start = performance.now();

  function frame(now) {
    var t = (window.__t != null) ? window.__t : (FIXED_T !== null ? FIXED_T : (now - start) / 1000);
    if (t > 60) t = 60;

    camAt(t);
    updateGroup(cake, t);
    bearGroups.forEach(function (g) {
      updateGroup(g, t);
      g.obj.quaternion.copy(camera.quaternion);
    });
    [digitCandles].forEach(function (g) {
      updateGroup(g, t);
      g.obj.quaternion.copy(camera.quaternion);
    });

    // 照片镜头期间，把蛋糕/小熊/名字压暗，让照片成为主角
    var sceneA = 1 - win(t, 8.1, 9.0) + win(t, 23.6, 24.6);
    sceneA = Math.max(0, Math.min(1, sceneA));
    cake.mat.uniforms.uAlpha.value = sceneA;
    digitCandles.mat.uniforms.uAlpha.value = sceneA;
    var bearA = sceneA * 0.9 * win(t, T.bear0 - 0.25, T.bear0 + 0.35);
    bearGroups.forEach(function (g) { g.mat.uniforms.uAlpha.value = bearA; });
    halo.material.opacity = (0.10 + 0.05 * Math.sin(t * 1.1) + 0.05 * win(t, T.build0, T.build1)) * (0.25 + 0.75 * sceneA);
    flameGlow.material.opacity = (0.30 + 0.16 * Math.sin(t * 6.0)) * sceneA;

    var sp = snow.pos;
    for (var i = 0; i < snow.n; i++) {
      sp[i * 3 + 1] = snow.to[i * 3 + 1] - ((t * 0.3 + i * 0.017) % 9);
    }
    snow.geo.attributes.position.needsUpdate = true;

    for (var mi = 0; mi < ALL_MATS.length; mi++) ALL_MATS[mi].uniforms.uTime.value = t;

    updateDom(t);
    renderer.render(scene, camera);
    window.__ready = true;
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", function () {
    camera.aspect = aspect();
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    var pv = projFactor();
    ALL_MATS.forEach(function (m) { m.uniforms.uProj.value = pv; });
  });

  /* ---------- 照片周围的粒子光点 ---------- */
  (function initSparkles() {
    function build() {
      var frames = document.querySelectorAll(".shot .frame");
      var layers = document.querySelectorAll(".shot .sparkles");
      for (var li = 0; li < layers.length; li++) {
        var layer = layers[li], frame = frames[li];
        if (!layer || !frame || layer.childElementCount > 0) continue;
        var r = frame.getBoundingClientRect();
        if (!r.width) continue;
        for (var i = 0; i < 46; i++) {
          var el = document.createElement("i");
          var side = Math.floor(rnd() * 4);
          var t = rnd();
          var x, y;
          if (side === 0) { x = r.left + t * r.width; y = r.top - rr(2, 34); }
          else if (side === 1) { x = r.right + rr(2, 34); y = r.top + t * r.height; }
          else if (side === 2) { x = r.left + t * r.width; y = r.bottom + rr(2, 34); }
          else { x = r.left - rr(2, 34); y = r.top + t * r.height; }
          el.style.left = x + "px";
          el.style.top = y + "px";
          el.style.animationDuration = rr(4.5, 9) + "s";
          el.style.animationDelay = (-rr(0, 9)) + "s";
          var s = rr(2, 5.5);
          el.style.width = s + "px";
          el.style.height = s + "px";
          layer.appendChild(el);
        }
      }
    }
    window.addEventListener("load", build);
    setTimeout(build, 800);
  })();

  /* ---------- 背景音乐：必须用户点一下（微信/浏览器都禁止自动播放） ---------- */
  (function audio() {
    var btn = document.getElementById("sound");
    if (!btn) return;
    var a = new Audio();
    var ready = false;
    a.src = "bgm.mp3";
    a.loop = true;
    a.preload = "auto";
    a.addEventListener("canplaythrough", function () { ready = true; btn.style.display = "block"; });
    a.addEventListener("error", function () { btn.style.display = "none"; });
    btn.addEventListener("click", function () {
      if (!ready) return;
      if (a.paused) {
        a.play().then(function () { btn.textContent = "♪ 关闭声音"; }).catch(function () {});
      } else {
        a.pause(); btn.textContent = "♪ 开启声音";
      }
    });
  })();

  requestAnimationFrame(frame);
})();

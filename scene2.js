/* 王茹 · 生日快乐 —— 点击推进式 3D 粒子贺卡
 * 流程：3-2-1 粒子倒计时 → 礼盒（点击打开）→ 彩色旋转蛋糕 → 三张照片（逐页点击）→ 祝福终卡
 */
(function () {
  "use strict";

  /* ================= 工具 ================= */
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
  var _c = new THREE.Color();
  function rainbow(hue, sat, light) {
    _c.setHSL(hue - Math.floor(hue), sat, light);
    return [_c.r, _c.g, _c.b];
  }

  /* ================= Three 基础 ================= */
  var canvas = document.getElementById("scene");
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
  var PR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(PR);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x04050a, 1);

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
    "  vAlpha = 0.36 + 0.46*tw;",
    "  float px = aSize * 0.0075 * uSizeMul * uProj * uPR / max(-mv.z, 0.001);",
    "  gl_PointSize = clamp(px, 1.0, 22.0);",
    "}"
  ].join("\n");
  var FS = [
    "uniform float uAlpha;",
    "varying vec3 vColor; varying float vAlpha;",
    "void main(){",
    "  vec2 d = gl_PointCoord - 0.5;",
    "  float r = length(d);",
    "  float a = smoothstep(0.5, 0.03, r);",
    "  gl_FragColor = vec4(vColor, a*a*vAlpha*uAlpha);",
    "}"
  ].join("\n");

  function projFactor() {
    return window.innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
  var ALL_MATS = [];
  function makeMat(sizeMul) {
    var m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uPR: { value: PR }, uProj: { value: projFactor() },
        uSizeMul: { value: sizeMul || 1 }, uAlpha: { value: 1 }
      },
      vertexShader: VS, fragmentShader: FS,
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending
    });
    ALL_MATS.push(m);
    return m;
  }

  /* ================= 粒子构建 ================= */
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
      st: new Float32Array(n), dur: new Float32Array(n), done: true,
      target: new Float32Array(pos)
    };
  };

  function schedule(g, base, dur, spread, delayRange, yBias) {
    g.to.set(g.target);
    for (var i = 0; i < g.n; i++) {
      var ty = g.to[i * 3 + 1];
      var norm = yBias ? clamp01((ty + 0.1) / 1.9) : rnd() * 0.6;
      g.st[i] = base + norm * delayRange * rnd() + rnd() * delayRange * 0.4;
      g.dur[i] = dur * rr(0.8, 1.2);
      var f = randSphere(spread * 0.7, spread);
      g.from[i * 3] = f[0];
      g.from[i * 3 + 1] = f[1] + ty * 0.25;
      g.from[i * 3 + 2] = f[2];
    }
    g.done = false;
    g.t1 = base + delayRange + dur * 1.2;
  }

  function updateGroup(g, t) {
    if (g.done) return;
    var pos = g.pos, to = g.to, from = g.from, st = g.st, dur = g.dur, n = g.n;
    var allDone = true;
    for (var i = 0; i < n; i++) {
      var k = (t - st[i]) / dur[i];
      if (k >= 1) {
        pos[i * 3] = to[i * 3]; pos[i * 3 + 1] = to[i * 3 + 1]; pos[i * 3 + 2] = to[i * 3 + 2];
      } else if (k > 0) {
        allDone = false;
        var e = easeOut(k);
        pos[i * 3] = from[i * 3] + (to[i * 3] - from[i * 3]) * e;
        pos[i * 3 + 1] = from[i * 3 + 1] + (to[i * 3 + 1] - from[i * 3 + 1]) * e;
        pos[i * 3 + 2] = from[i * 3 + 2] + (to[i * 3 + 2] - from[i * 3 + 2]) * e;
      } else {
        allDone = false;
        pos[i * 3] = from[i * 3]; pos[i * 3 + 1] = from[i * 3 + 1]; pos[i * 3 + 2] = from[i * 3 + 2];
      }
    }
    g.geo.attributes.position.needsUpdate = true;
    if (allDone) g.done = true;
  }

  /* ================= 光晕 ================= */
  function glowTexture() {
    var s = 256, c = document.createElement("canvas");
    c.width = c.height = s;
    var x = c.getContext("2d");
    var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgba(255,228,182,1)");
    g.addColorStop(0.35, "rgba(255,196,132,0.5)");
    g.addColorStop(1, "rgba(255,170,110,0)");
    x.fillStyle = g; x.fillRect(0, 0, s, s);
    return new THREE.CanvasTexture(c);
  }
  var glowTex = glowTexture();
  function addGlow(x, y, z, scale, opacity, color) {
    var m = new THREE.SpriteMaterial({
      map: glowTex, color: color || 0xffc98a, transparent: true,
      opacity: opacity, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending
    });
    var sp = new THREE.Sprite(m);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    scene.add(sp);
    return sp;
  }

  /* ================= 文字 → 粒子 ================= */
  var WHITE = [1, 0.975, 0.94];
  function textPoints(str, opt) {
    opt = opt || {};
    var font = opt.font || 'bold 150px "Microsoft YaHei","PingFang SC",sans-serif';
    var gap = opt.gap || 2;
    var worldW = opt.width || 1.6;
    var c = document.createElement("canvas");
    var x = c.getContext("2d");
    x.font = font;
    var w = Math.ceil(x.measureText(str).width) + 80;
    var h = 420;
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
    for (var i = 0; i < raw.length; i += step) out.push([(raw[i][0] - cx) * scale, (cy - raw[i][1]) * scale]);
    return out;
  }
  function makeText(str, worldW, maxN, font, gap, sizeMul) {
    var pts = textPoints(str, { width: worldW, max: maxN, font: font, gap: gap });
    var b = new Builder();
    pts.forEach(function (p) {
      b.add(p[0], p[1], (rnd() - 0.5) * 0.04, mixRgb(WHITE, [1, 0.86, 0.66], rnd() * 0.5), rr(1.1, 2.3));
    });
    return b.build(sizeMul || 1);
  }

  /* ================= 彩色蛋糕 ================= */
  function buildCake(b) {
    var i, a, r, y;
    // 托盘
    for (i = 0; i < 520; i++) {
      a = rnd() * Math.PI * 2; r = 1.5 * Math.sqrt(rnd());
      b.add(r * Math.cos(a), -0.03 + (rnd() - 0.5) * 0.02, r * Math.sin(a),
        rainbow(0.64 + a / 6.2831 * 0.12, 0.55, 0.30 + rnd() * 0.22), rr(1.0, 1.9));
    }
    for (i = 0; i < 220; i++) {
      a = rnd() * Math.PI * 2;
      b.add(Math.cos(a) * 1.5, -0.02, Math.sin(a) * 1.5, mixRgb([0.85, 0.9, 1], [1, 1, 1], rnd()), rr(1.5, 2.8));
    }
    var tiers = [
      { r: 1.14, h: 0.52, y: 0.0 },
      { r: 0.84, h: 0.44, y: 0.52 },
      { r: 0.56, h: 0.38, y: 0.96 }
    ];
    tiers.forEach(function (tr, ti) {
      var wallN = Math.round(2 * Math.PI * tr.r * tr.h * 1500);
      for (i = 0; i < wallN; i++) {
        a = rnd() * Math.PI * 2;
        y = tr.y + rnd() * tr.h;
        var rad = tr.r * (1 - 0.01 * rnd());
        var bright = 0.45 + 0.55 * (y - tr.y) / tr.h;
        if (rnd() < 0.085) {
          // 星河星屑：亮色小星
          b.add(Math.cos(a) * rad, y, Math.sin(a) * rad,
            rainbow(rnd(), 0.85, 0.78), rr(1.6, 3.0));
        } else {
          b.add(Math.cos(a) * rad, y, Math.sin(a) * rad,
            mixRgb([0.13, 0.19, 0.42], [0.34, 0.30, 0.62], rnd() * bright), rr(0.9, 1.7));
        }
      }
      var topY = tr.y + tr.h;
      var topN = Math.round(Math.PI * tr.r * tr.r * 660);
      for (i = 0; i < topN; i++) {
        a = rnd() * Math.PI * 2; r = tr.r * Math.sqrt(rnd());
        if (rnd() < 0.1) {
          b.add(Math.cos(a) * r, topY + (rnd() - 0.5) * 0.015, Math.sin(a) * r,
            rainbow(rnd(), 0.8, 0.8), rr(1.5, 2.9));
        } else {
          b.add(Math.cos(a) * r, topY + (rnd() - 0.5) * 0.015, Math.sin(a) * r,
            mixRgb([0.15, 0.2, 0.44], [0.3, 0.26, 0.58], rnd()), rr(0.9, 1.7));
        }
      }
      // 轮廓高光：白色亮圈（星河糖霜感）
      for (i = 0; i < 260; i++) {
        a = rnd() * Math.PI * 2;
        b.add(Math.cos(a) * tr.r, topY + 0.01, Math.sin(a) * tr.r, [1, 1, 1], rr(2.0, 3.4));
      }
      for (i = 0; i < 190; i++) {
        a = rnd() * Math.PI * 2;
        b.add(Math.cos(a) * tr.r, tr.y + 0.006, Math.sin(a) * tr.r,
          mixRgb([0.9, 0.95, 1], [0.75, 0.7, 0.95], rnd()), rr(1.5, 2.8));
      }
      // 彩色糖珠（滴边）
      if (ti < 2) {
        for (i = 0; i < 420; i++) {
          a = rnd() * Math.PI * 2;
          var wave = 0.5 + 0.5 * Math.sin(a * 9 + ti * 2.3);
          b.add(Math.cos(a) * tr.r * 1.004, topY - 0.008 - wave * 0.05, Math.sin(a) * tr.r * 1.004,
            rainbow(rnd(), 0.85, 0.72), rr(1.4, 2.7));
        }
      }
    });
    // 彩色糖碎
    [[1.14, 0.5], [0.84, 0.88], [0.56, 1.3]].forEach(function (p, pi) {
      var cnt = [12, 9, 6][pi];
      for (var k = 0; k < cnt; k++) {
        var ang = rnd() * Math.PI * 2;
        var cx = Math.cos(ang) * p[0] * 0.86, cz = Math.sin(ang) * p[0] * 0.86, cy = p[1] + 0.02;
        for (var j = 0; j < 26; j++) {
          var v = randSphere(0.01, 0.05);
          b.add(cx + v[0], cy + Math.abs(v[1]) * 0.8, cz + v[2],
            rainbow(rnd(), 0.8, 0.62), rr(1.2, 2.3));
        }
      }
    });
    // 地面光尘
    for (i = 0; i < 700; i++) {
      a = rnd() * Math.PI * 2; r = 1.7 + rnd() * 1.7;
      b.add(Math.cos(a) * r, -0.04 + rnd() * 0.02, Math.sin(a) * r,
        mixRgb([0.6, 0.75, 1], [1, 0.85, 0.6], rnd()), rr(0.8, 1.8));
    }
  }

  /* ================= 小熊 ================= */
  function bearCanvas() {
    var S = 300;
    var c = document.createElement("canvas"); c.width = c.height = S;
    var x = c.getContext("2d");
    function ell(cx, cy, rx, ry, rot) { x.beginPath(); x.ellipse(cx, cy, rx, ry, rot || 0, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = "#eef1f7";
    ell(124, 262, 24, 21); ell(176, 262, 24, 21);
    ell(150, 206, 63, 60);
    ell(96, 208, 21, 34, 0.5); ell(204, 208, 21, 34, -0.5);
    ell(101, 82, 25, 25); ell(199, 82, 25, 25);
    x.fillStyle = "#ffa4b2"; ell(101, 82, 13, 13); ell(199, 82, 13, 13);
    x.fillStyle = "#eef1f7"; ell(150, 122, 53, 52);
    x.fillStyle = "#d9dfe9"; ell(150, 140, 25, 17);
    x.fillStyle = "#191919"; ell(131, 116, 5.5, 6); ell(169, 116, 5.5, 6);
    x.fillStyle = "#2a2117"; ell(150, 131, 7.5, 5.5);
    x.fillStyle = "#ff4d62"; x.fillRect(94, 166, 112, 27); ell(112, 218, 16, 27, 0.35);
    return c;
  }
  function sampleCanvas(src, n, spacing, worldH) {
    var w = src.width, h = src.height;
    var data = src.getContext("2d").getImageData(0, 0, w, h).data;
    var pts = [];
    for (var py = 0; py < h; py += spacing) {
      for (var px = 0; px < w; px += spacing) {
        var idx = (py * w + px) * 4;
        if (data[idx + 3] > 140) pts.push({ x: px, y: py, r: data[idx] / 255, g: data[idx + 1] / 255, b: data[idx + 2] / 255 });
      }
    }
    for (var i = pts.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = pts[i]; pts[i] = pts[j]; pts[j] = t; }
    var sel = pts.slice(0, Math.min(n, pts.length));
    var scale = worldH / h;
    return sel.map(function (p) { return { x: (p.x - w / 2) * scale, y: (h / 2 - p.y) * scale, c: [p.r, p.g, p.b] }; });
  }

  /* ================= 礼盒（白蓝冰晶款） ================= */
  function buildGift(bBody, bLid) {
    var W = 1.14, D = 1.14, BODY_H = 0.62, LID_H = 0.22, Y0 = 0.0;
    var ICE = [0.96, 0.99, 1.0];
    var ICE2 = [0.80, 0.90, 1.0];
    var RIBBON = [0.32, 0.60, 0.98];
    var RIB2 = [0.55, 0.80, 1.0];
    var JEWEL = [0.45, 0.85, 1.0];

    function facePoints(b, y0, y1, hw, hd, n, colFn) {
      for (var i = 0; i < n; i++) {
        var face = Math.floor(rnd() * 5);
        var x, y, z, u = rnd(), v = rnd();
        y = y0 + v * (y1 - y0);
        if (face === 0) { x = -hw + u * 2 * hw; z = -hd; }
        else if (face === 1) { x = -hw + u * 2 * hw; z = hd; }
        else if (face === 2) { x = -hw; z = -hd + u * 2 * hd; }
        else if (face === 3) { x = hw; z = -hd + u * 2 * hd; }
        else { x = -hw + u * 2 * hw; z = -hd + v * 2 * hd; y = y0; }
        var ribbonX = Math.abs(x) < 0.065, ribbonZ = Math.abs(z) < 0.065;
        var col = (ribbonX || ribbonZ) ? mixRgb(RIBBON, RIB2, rnd() * 0.6) : colFn(x, y, z);
        b.add(x, y, z, col, (ribbonX || ribbonZ) ? rr(1.2, 2.3) : rr(1.0, 1.9));
      }
    }

    // 盒体：冰白底 + 浅蓝花纹
    facePoints(bBody, Y0, BODY_H, W / 2, D / 2, 5600, function (x, y, z) {
      var pat = Math.sin(x * 9.5) * Math.cos(z * 9.5) + Math.sin(y * 7.0);
      return mixRgb(ICE, ICE2, 0.25 + 0.35 * clamp01((pat + 1) * 0.5));
    });
    // 盒体顶部内衬
    for (var i = 0; i < 1400; i++) {
      var u = rr(-W / 2 + 0.03, W / 2 - 0.03), v = rr(-D / 2 + 0.03, D / 2 - 0.03);
      bBody.add(u, BODY_H - 0.01, v, mixRgb(ICE2, RIBBON, 0.35 * rnd()), rr(1.0, 1.9));
    }
    // 盒盖（略大一圈）
    facePoints(bLid, 0, LID_H, W / 2 + 0.04, D / 2 + 0.04, 3000, function (x, y) {
      return mixRgb(ICE, ICE2, 0.15 + 0.45 * clamp01(y / LID_H));
    });
    for (var k = 0; k < 1400; k++) {
      var u2 = rr(-W / 2 - 0.04, W / 2 + 0.04), v2 = rr(-D / 2 - 0.04, D / 2 + 0.04);
      var rib = Math.abs(u2) < 0.065 || Math.abs(v2) < 0.065;
      bLid.add(u2, LID_H + 0.005, v2, rib ? mixRgb(RIBBON, RIB2, rnd() * 0.5) : mixRgb(ICE, ICE2, 0.2 + rnd() * 0.4), rr(1.0, 2.1));
    }
    // 蝴蝶结：两片环 + 飘带 + 宝石
    for (var loop = 0; loop < 2; loop++) {
      var sgn = loop === 0 ? -1 : 1;
      for (var kk = 0; kk < 760; kk++) {
        var ang = rnd() * Math.PI * 2;
        var rx = 0.16 * (0.6 + 0.4 * rnd()), rz = 0.10 * (0.6 + 0.4 * rnd());
        var cx = sgn * 0.15 + Math.cos(ang) * rx * sgn;
        var cz = Math.sin(ang) * rz * sgn;
        bLid.add(cx, LID_H + 0.06 + Math.sin(ang) * 0.03, cz,
          mixRgb(RIB2, ICE, rnd() * 0.5), rr(1.3, 2.6));
      }
    }
    for (var k3 = 0; k3 < 520; k3++) {
      var ang2 = Math.PI * 0.5 + rr(-0.9, 0.9);
      var len = rnd() * 0.34;
      bLid.add(Math.sin(ang2) * len * 0.8, LID_H + 0.05 - len * 0.55, Math.cos(ang2) * len * 0.35,
        mixRgb(RIBBON, RIB2, rnd()), rr(1.1, 2.2));
    }
    // 中心宝石
    for (var j = 0; j < 420; j++) {
      var jv = randSphere(0, 0.055);
      bLid.add(jv[0] * 1.2, LID_H + 0.075 + jv[1] * 0.8, jv[2] * 0.6,
        mixRgb(JEWEL, ICE, rnd() * 0.55), rr(1.6, 3.0));
    }
    bLid.add(0, LID_H + 0.075, 0.02, ICE, 4.0);
  }

  /* ================= 构建场景对象 ================= */
  // 星空
  var starB = new Builder();
  for (var si = 0; si < 760; si++) {
    var sp = randSphere(10, 40);
    sp[1] = sp[1] * 1.2 + 1.6;
    starB.add(sp[0], sp[1], sp[2], mixRgb([0.85, 0.9, 1], [1, 0.9, 0.8], rnd()), rr(0.7, 2.0));
  }
  var stars = starB.build(1.0);

  // 雪
  var snowB = new Builder();
  for (var fi = 0; fi < 520; fi++) {
    snowB.add(rr(-6, 6), rr(0.2, 7), rr(-6, 6), mixRgb([1, 0.95, 0.9], [0.85, 0.9, 1], rnd()), rr(0.8, 2.0));
  }
  var snow = snowB.build(0.55);
  var snowBase = new Float32Array(snow.to);

  // 彩色光斑
  var bokehB = new Builder();
  var BOKEH_HUES = [0.92, 0.75, 0.55, 0.48, 0.35, 0.08, 0.62];
  for (var bi = 0; bi < 130; bi++) {
    var bp = randSphere(5.5, 17);
    bp[1] = bp[1] * 0.9 + 1.2;
    bokehB.add(bp[0], bp[1], bp[2],
      rainbow(BOKEH_HUES[Math.floor(rnd() * BOKEH_HUES.length)], 0.7, 0.55), rr(3.0, 8.0));
  }
  var bokeh = bokehB.build(1.0);
  bokeh.mat.uniforms.uAlpha.value = 0.10;

  // 蛋糕
  var cakeB = new Builder();
  buildCake(cakeB);
  var cake = cakeB.build(1.3);
  cake.mat.uniforms.uAlpha.value = 0;

  // 小熊
  var bearSrc = bearCanvas();
  var BEAR_SPOTS = [];
  (function () {
    for (var i = 0; i < 6; i++) {
      BEAR_SPOTS.push({ a: (i / 6) * Math.PI * 2 + 0.4 + rr(-0.05, 0.05), rad: 1.86 + rr(-0.04, 0.04), s: rr(0.95, 1.08) });
    }
  })();
  var bearGroups = BEAR_SPOTS.map(function (spot) {
    var pts = sampleCanvas(bearSrc, 1000, 3, 1.12);
    var b = new Builder();
    pts.forEach(function (p) { b.add(p.x * spot.s, p.y * spot.s, (rnd() - 0.5) * 0.04, p.c, rr(1.1, 2.1)); });
    var g = b.build(1.25);
    g.obj.position.set(Math.cos(spot.a) * spot.rad, -0.02, Math.sin(spot.a) * spot.rad);
    g.mat.uniforms.uAlpha.value = 0;
    g.obj.visible = false;
    return g;
  });

  // 清晰版小熊精灵（贴图，非粒子）
  var bearTex = new THREE.CanvasTexture(bearSrc);
  var bearSprites = BEAR_SPOTS.map(function (spot) {
    var m = new THREE.SpriteMaterial({
      map: bearTex, transparent: true, depthWrite: false, depthTest: false, opacity: 0
    });
    var sp = new THREE.Sprite(m);
    sp.position.set(Math.cos(spot.a) * (spot.rad + 0.22), 0.40, Math.sin(spot.a) * (spot.rad + 0.22));
    sp.scale.set(0.80, 0.80, 1);
    sp.renderOrder = -1;
    scene.add(sp);
    return sp;
  });

  // 「2」「3」数字蜡烛
  var CAKE_TOP = 1.34;
  var digitCandles = (function () {
    var b = new Builder();
    [["2", -0.155], ["3", 0.155]].forEach(function (sp) {
      var pts = textPoints(sp[0], { width: 0.20, max: 1400, font: 'bold 240px "Microsoft YaHei","PingFang SC",sans-serif', gap: 1 });
      var minY = 1e9, maxY = -1e9;
      pts.forEach(function (p) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; });
      var shift = 0.05 - minY;
      pts.forEach(function (p) {
        b.add(sp[1] + p[0], p[1] + shift, (rnd() - 0.5) * 0.02, mixRgb([1, 1, 0.96], [1, 0.9, 0.7], rnd() * 0.4), rr(1.2, 2.3));
      });
      for (var i = 0; i < 80; i++) {
        var fv = randSphere(0.004, 0.045);
        b.add(sp[1] + fv[0] * 0.55, maxY - minY + 0.10 + Math.abs(fv[1]) * 0.9 + fv[1] * 0.3, fv[2] * 0.5,
          mixRgb([1, 0.85, 0.45], [1, 0.55, 0.22], rnd()), rr(1.7, 3.2));
      }
      b.add(sp[1], maxY - minY + 0.09, 0, [1, 0.94, 0.7], 3.4);
    });
    var g = b.build(1.35);
    g.obj.position.set(0, CAKE_TOP, 0);
    g.mat.uniforms.uAlpha.value = 0;
    return g;
  })();

  // 倒计时数字
  var countDigits = ["3", "2", "1"].map(function (ch) {
    var pts = textPoints(ch, { width: 1.72, max: 4200, font: 'bold 300px "Microsoft YaHei","PingFang SC",sans-serif', gap: 2 });
    var b = new Builder();
    pts.forEach(function (p) {
      b.add(p[0], p[1], (rnd() - 0.5) * 0.05, mixRgb(WHITE, [1, 0.84, 0.6], rnd() * 0.6), rr(1.2, 2.4));
    });
    var g = b.build(1.55);
    g.obj.position.set(0, 1.30, 0);
    g.mat.uniforms.uAlpha.value = 0;
    return g;
  });

  // 礼盒
  var giftBodyB = new Builder(), giftLidB = new Builder();
  buildGift(giftBodyB, giftLidB);
  var giftBody = giftBodyB.build(1.15);
  var giftLid = giftLidB.build(1.15);
  giftBody.obj.position.set(0, 0.18, 0);
  giftLid.obj.position.set(0, 0.18 + 0.74, 0);
  giftBody.mat.uniforms.uAlpha.value = 0;
  giftLid.mat.uniforms.uAlpha.value = 0;

  // 开盒爆散粒子
  var burstB = new Builder();
  var burstVel = [];
  for (var qi = 0; qi < 1600; qi++) {
    var bv = randSphere(0.05, 0.25);
    burstB.add(bv[0], bv[1] + 0.5, bv[2], rainbow(rnd(), 0.8, 0.62), rr(1.4, 3.0));
    var dir = randSphere(1, 1);
    var dm = Math.sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]) || 1;
    burstVel.push([dir[0] / dm * rr(0.4, 1.4), dir[1] / dm * rr(0.6, 1.8) + 0.5, dir[2] / dm * rr(0.4, 1.4)]);
  }
  var burst = burstB.build(1.2);
  var burstStart = new Float32Array(burst.pos);
  burst.mat.uniforms.uAlpha.value = 0;

  // 光晕
  var halo = addGlow(0, 0.9, -0.8, 5.6, 0.03, 0xffb877);
  var flameGlow = addGlow(0, 1.62, 0, 1.9, 0.0, 0xffd9a0);

  /* ================= 镜头 ================= */
  function aspect() { return window.innerWidth / Math.max(1, window.innerHeight); }
  function fitRadius(worldW) {
    return worldW / Math.max(0.2, aspect()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
  function camFor(step, t) {
    var r, h, ty, th;
    if (step === 0) {            // 倒计时
      r = Math.max(8.6, fitRadius(2.4)); h = 1.35; ty = 1.32; th = 0;
    } else if (step === 1) {     // 礼盒
      r = Math.max(4.6, fitRadius(1.9)); h = 1.7; ty = 0.85; th = 0;
    } else if (step === 2) {     // 蛋糕
      r = Math.max(8.6, fitRadius(4.1)); h = 3.5; ty = 0.45; th = t * 0.12 - 0.5;
    } else {
      r = Math.max(10.5, fitRadius(4.6)); h = 2.4; ty = 0.7; th = 2.4 + t * 0.05;
    }
    camera.position.set(Math.sin(th) * r, h, Math.cos(th) * r);
    camera.lookAt(0, ty, 0);
  }

  /* ================= DOM ================= */
  var el = {
    gate: document.getElementById("gate"),
    loading: document.getElementById("loading"),
    gifttitle: document.getElementById("gifttitle"),
    giftbox: document.getElementById("giftbox"),
    count: document.getElementById("count"),
    countNum: document.getElementById("countNum"),
    badge: document.getElementById("badge"),
    flash: document.getElementById("flash"),
    open: document.getElementById("openword"),
    hint: document.getElementById("hint"),
    dots: document.getElementById("dots"),
    final: document.getElementById("final"),
    shots: [
      document.getElementById("shot1"),
      document.getElementById("shot2"),
      document.getElementById("shot3")
    ]
  };
  var dotEls = el.dots ? Array.prototype.slice.call(el.dots.querySelectorAll("i")) : [];
  var soundBtn = document.getElementById("sound");

  /* ================= 步骤机 ================= */
  var STEP_COUNT = 7;
  var state = { i: -1, t0: 0, ready: false, giftOpened: false, giftOpenAt: 0 };
  var clock = 0;   // 页面启动累计秒数

  var T = {
    load: 1.2,
    countdown: 0.9,       // 每个数字 0.95s
    cakeAssemble: 2.4,
    photoFade: 0.55
  };

  function restartGroup(g, base, dur, spread, delayRange, yBias) {
    g.done = false;
    schedule(g, base, dur, spread, delayRange, yBias);
  }

  function enterStep(i) {
    var now = clock;
    state.i = i;
    if (el.gate) el.gate.classList.toggle("hide", i >= 0);
    state.t0 = now;

    // 默认隐藏
    el.hint.classList.remove("on");
    el.dots.classList.toggle("on", i > 0 && i < 6);
    el.badge.style.opacity = "0";
    el.open.style.opacity = "0";
    el.final.classList.remove("on");
    el.shots.forEach(function (s) { s.classList.remove("on"); });
    dotEls.forEach(function (d, di) { d.classList.toggle("cur", di === i); });

    if (i === 0) {                     // 倒计时
      countDigits.forEach(function (g, gi) { /* disabled */
        restartGroup(g, now + 0.55 + gi * T.countdown, 0.42, 3.4, 0.12, false);
      });
    }

    if (i === 1) {                     // 礼盒
      state.giftOpened = false;
      if (el.giftbox) { el.giftbox.classList.remove("open"); el.giftbox.classList.add("on"); }
      giftBody.obj.visible = false;
      giftLid.obj.visible = false;
      restartGroup(giftBody, now + 0.15, 0.75, 3.2, 0.25, false);
      restartGroup(giftLid, now + 0.15, 0.75, 3.2, 0.25, false);
      burst.mat.uniforms.uAlpha.value = 0;
    }

    if (el.giftbox && i !== 1) el.giftbox.classList.remove("on");

    if (i === 2) {                     // 蛋糕
      cake.obj.visible = true;
      restartGroup(cake, now + 0.25, 1.15, 6.4, 0.55, true);
      bearGroups.forEach(function (g, bi) { restartGroup(g, now + 1.2 + bi * 0.12, 1.0, 2.6, 0.35, false); });
      restartGroup(digitCandles, now + 1.0, 0.8, 2.4, 0.25, false);
      el.open.style.opacity = "1";
    }

    if (i >= 3 && i <= 5) {            // 照片 1..3
      el.shots[i - 3].classList.add("on");
    }

    if (i === 6) {                     // 终卡
      el.final.classList.add("on");
      el.dots.classList.remove("on");
    }
  }

  function advance() {
    if (state.i >= STEP_COUNT - 1) return;
    enterStep(state.i + 1);
  }

  function onTap(e) {
    if (e && e.target && (e.target === soundBtn || e.target.closest && e.target.closest("#final button"))) return;
    startAudio();
    var i = state.i;
    if (i === -1) {                    // 轻触开启：立即开始音乐与 3-2-1
      startAudio();
      enterStep(0);
      return;
    }
    if (i === 0) return;               // 倒计时不可跳过
    if (i === 1) {                     // 点礼盒 → 打开
      if (state.giftOpened) return;
      state.giftOpened = true;
      state.giftOpenAt = clock;
      if (el.giftbox) el.giftbox.classList.add("open");
      burstStart.set(burst.pos);
      burst.mat.uniforms.uAlpha.value = 1;
      setTimeout(function () { if (state.i === 1) enterStep(2); }, 1150);
      return;
    }
    if (i === 6) return;               // 终卡不推进
    advance();
  }
  document.addEventListener("pointerdown", onTap, { passive: true });
  document.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") onTap(null); });

  /* ================= 音频 ================= */
  var audio = new Audio();
  var audioReady = false;
  var audioStarted = false;
  audio.src = "bgm.mp3";
  audio.loop = true;
  audio.preload = "auto";
  audio.addEventListener("canplaythrough", function () { audioReady = true; if (soundBtn) soundBtn.style.display = "block"; });
  audio.addEventListener("error", function () { if (soundBtn) soundBtn.style.display = "none"; });
  function startAudio() {
    if (!audioReady || audioStarted) return;
    audioStarted = true;
    audio.play().then(function () { if (soundBtn) soundBtn.textContent = "♪ 关闭声音"; }).catch(function () { audioStarted = false; });
  }
  if (soundBtn) {
    soundBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!audioReady) return;
      if (audio.paused) {
        audio.play().then(function () { soundBtn.textContent = "♪ 关闭声音"; }).catch(function () {});
      } else {
        audio.pause(); soundBtn.textContent = "♪ 开启声音";
      }
    });
  }
  var replayBtn = document.getElementById("replay");
  if (replayBtn) replayBtn.addEventListener("click", function (e) { e.stopPropagation(); location.reload(); });

  /* ================= 主循环 ================= */
  var startAt = performance.now();
  var lastNow = 0;

  function frame(now) {
    if (!lastNow) lastNow = now;
    var dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    clock = (now - startAt) / 1000;
    var st = clock - state.t0;      // 当前步骤内的时间
    var step = state.i;

    camFor(step, clock);

    // ---- 倒计时数字 ----
    countDigits.forEach(function (g, gi) { /* disabled */
      updateGroup(g, clock);
      g.obj.quaternion.copy(camera.quaternion);
      var w0 = state.t0 + 0.55 + gi * T.countdown;
      var a = win(clock, w0, w0 + 0.3) * (1 - win(clock, w0 + T.countdown - 0.35, w0 + T.countdown));
      g.mat.uniforms.uAlpha.value = 0;
    });

    // ---- 礼盒 ----
    if (step === 1 && !el.giftbox) {
      updateGroup(giftBody, clock);
      updateGroup(giftLid, clock);
      var wob = state.giftOpened ? 0 : 1;
      giftBody.obj.rotation.y = Math.sin(clock * 1.4) * 0.22 * wob;
      giftBody.obj.rotation.z = Math.sin(clock * 2.1) * 0.02 * wob;
      giftLid.obj.rotation.y = Math.sin(clock * 1.4) * 0.22 * wob;
      giftLid.obj.rotation.z = Math.sin(clock * 2.1) * 0.02 * wob;
      var bodyA = win(st, 0.05, 0.7) * 0.95;
      var lidA = win(st, 0.05, 0.7) * 0.95;
      if (state.giftOpened) {
        var ot = clock - state.giftOpenAt;
        var k = clamp01(ot / 0.9);
        var e = easeOut(k);
        giftLid.obj.position.set(0, 0.18 + 0.74 + e * 1.15, 0);
        giftLid.obj.rotation.z = e * 1.9;
        giftLid.obj.rotation.x = e * 0.7;
        lidA *= (1 - win(ot, 0.55, 1.0));
        bodyA *= (1 - win(ot, 0.45, 1.0));
        // 爆散
        var bk = clamp01(ot / 1.25);
        var p = burst.pos;
        for (var i = 0; i < burst.n; i++) {
          var vx = burstVel[i][0], vy = burstVel[i][1], vz = burstVel[i][2];
          p[i * 3] = burstStart[i * 3] + vx * bk * 1.6;
          p[i * 3 + 1] = burstStart[i * 3 + 1] + vy * bk * 1.6 - 1.2 * bk * bk;
          p[i * 3 + 2] = burstStart[i * 3 + 2] + vz * bk * 1.6;
        }
        burst.geo.attributes.position.needsUpdate = true;
        burst.mat.uniforms.uAlpha.value = (1 - bk) * 0.95;
        if (ot > 1.25) { enterStep(2); }
      } else {
        giftLid.obj.position.set(0, 0.18 + 0.74, 0);
        giftLid.obj.rotation.set(0, 0, 0);
      }
      giftBody.mat.uniforms.uAlpha.value = bodyA;
      giftLid.mat.uniforms.uAlpha.value = lidA;
    } else {
      giftBody.mat.uniforms.uAlpha.value = 0;
      giftLid.mat.uniforms.uAlpha.value = 0;
    }

    // ---- 蛋糕 ----
    var cakeA = 0;
    if (step >= 2) {
      updateGroup(cake, clock);
      cake.obj.rotation.y = clock * 0.30;
      cakeA = win(st, 0.05, 0.7);
      if (step >= 3) cakeA *= 0.16;     // 照片页把蛋糕压暗做背景
      cake.mat.uniforms.uAlpha.value = cakeA;
      bearSprites.forEach(function (sp, bi) {
        sp.material.opacity = cakeA;
        sp.position.y = 0.40 + Math.sin(clock * 1.1 + bi * 1.3) * 0.022;
      });
      updateGroup(digitCandles, clock);
      digitCandles.obj.quaternion.copy(camera.quaternion);
      digitCandles.mat.uniforms.uAlpha.value = cakeA;
      flameGlow.material.opacity = 0.3 * cakeA;
      halo.material.opacity = 0.05 + 0.04 * cakeA;
    } else {
      cake.mat.uniforms.uAlpha.value = 0;
      bearGroups.forEach(function (g) { g.mat.uniforms.uAlpha.value = 0; });
      digitCandles.mat.uniforms.uAlpha.value = 0;
      flameGlow.material.opacity = 0;
      halo.material.opacity = 0.02;
    }

    // ---- 雪 ----
    var sp2 = snow.pos;
    for (var si2 = 0; si2 < snow.n; si2++) {
      sp2[si2 * 3 + 1] = snowBase[si2 * 3 + 1] - ((clock * 0.3 + si2 * 0.017) % 9);
    }
    snow.geo.attributes.position.needsUpdate = true;

    // ---- 提示与 DOM ----
    var showHint = false;
    if (step === 1 && !state.giftOpened && st > 0.9) { showHint = true; el.hint.textContent = "轻触礼盒，打开它"; }
    if (step === 2 && st > T.cakeAssemble) { showHint = true; el.hint.textContent = "轻触屏幕继续"; }
    if (step === 3 || step === 4 || step === 5) { showHint = true; el.hint.textContent = "轻触屏幕继续"; }
    el.hint.classList.toggle("on", showHint && step < 6);

    if (el.gifttitle) {
      var gtOn = step === 1 && !state.giftOpened;
      el.gifttitle.style.opacity = gtOn ? String(win(st, 0.3, 0.9) * (1 - win(st, 0.9, 1.35) * 0)) : "0";
    }

    // 3-2-1 倒计时（DOM 大字，稳定清晰）
    if (step === 0) {
      var idx = Math.min(2, Math.max(0, Math.floor((st - 0.30) / T.countdown)));
      el.countNum.textContent = ["3", "2", "1"][idx];
      var inW = win(st, 0.30 + idx * T.countdown, 0.30 + idx * T.countdown + 0.14);
      var pulse = 1 - 0.35 * clamp01(((st - 0.30 - idx * T.countdown) % T.countdown) / T.countdown);
      el.count.style.opacity = String(win(st, 0.25, 0.5) * inW * pulse);
    } else {
      el.count.style.opacity = "0";
    }

    // 开篇「生日快乐」：蛋糕页显示
    el.open.style.opacity = step === 2 ? String(win(st, 0.6, 1.4) * (1 - win(st, 3.4, 4.2))) : "0";
    // 日期角标
    el.badge.style.opacity = step >= 2 && step <= 5 ? "1" : "0";
    // 闪白
    var flashA = 0;
    if (step === 0) {
      var f0 = state.t0 + 0.55 + 3 * T.countdown - 0.15;
      flashA = Math.max(0, 1 - Math.abs(clock - f0) / 0.35);
    }
    if (step === 1 && state.giftOpened) flashA = 0.5 * Math.max(0, 1 - Math.abs((clock - state.giftOpenAt) - 0.12) / 0.3);
    el.flash.style.opacity = String(flashA * 0.9);

    // 光斑
    bokeh.obj.position.y = Math.sin(clock * 0.25) * 0.15;
    bokeh.mat.uniforms.uAlpha.value = 0.09 + 0.03 * Math.sin(clock * 0.7);

    // shader 时间
    for (var mi = 0; mi < ALL_MATS.length; mi++) ALL_MATS[mi].uniforms.uTime.value = clock;

    // 自动推进：倒计时结束 → 礼盒
    if (step === 0 && clock > state.t0 + 0.55 + 3 * T.countdown + 0.35) enterStep(1);

    renderer.render(scene, camera);
    if (!window.__ready) {
      window.__ready = true;
      if (el.loading) {
        el.loading.classList.add("hide");
        setTimeout(function () { if (el.loading) el.loading.style.display = "none"; }, 700);
      }
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", function () {
    camera.aspect = aspect();
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    var pv = projFactor();
    ALL_MATS.forEach(function (m) { m.uniforms.uProj.value = pv; });
  });

  // 调试/截图用
  window.__goto = function (i, t) {
    enterStep(i);
    if (i === 2) { cake.obj.visible = true; }
    if (i === 1) { state.giftOpened = false; }
  };
  window.__dbg = function () { return { count: document.getElementById("count").style.opacity + "/" + document.getElementById("countNum").textContent, i: state.i, st: +(clock - state.t0).toFixed(2), opened: state.giftOpened, clock: +clock.toFixed(2) }; };
  window.__openGift = function () { if (state.i === 1) { state.giftOpened = true; state.giftOpenAt = clock; burstStart.set(burst.pos); } };

  enterStep(-1);
  requestAnimationFrame(frame);
})();

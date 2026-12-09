// «Лепестки» — по мотивам «Галактики частиц» из Доеду. Тысячи лепестков кружат в ночном саду;
// наведение на главную кнопку собирает их в слово «настенька», нажатие — разлёт и сборка заново.
// На узком экране слово не помещается — лепестки просто кружат. Без WebGL — статичный градиент.
(function () {
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches;
  var SEL = '.cta';
  var VS = [
    'attribute vec3 aS;attribute vec2 aG;uniform float uT,uH,uP,uA,uD,uSc,uW;uniform vec2 uM,uC;varying vec3 vC;varying float vA;varying float vR;',
    'void main(){float r=.05+pow(aS.x,1.5)*1.25;float an=aS.y*6.2831+uT*(.13/(r+.12));',
    // спираль-бутон: радиус чуть «дышит» лепестками (5 долей)
    'r*=1.+.12*sin(an*5.+aS.z*2.);',
    'vec2 g=vec2(cos(an)*r*1.15,sin(an)*r*.62);g.y+=(aS.z-.5)*.08*(1.-r*.5);g+=.03*vec2(sin(uT*.9+aS.z*40.),cos(uT*.7+aS.x*30.));',
    'g=g*uSc+uC;float k=smoothstep(0.,1.,clamp(uH*1.5-aS.z*.5,0.,1.))*uW;',
    'vec2 tg=aG+.003*vec2(sin(uT*3.+aS.x*50.),cos(uT*2.7+aS.y*50.));vec2 p=mix(g,tg,k);',
    'p+=normalize(p-uC*(1.-k)+1e-3)*uP*(.25+aS.x*.7)*uSc;vec2 d=p-uM;float dl=length(d);p+=d/(dl+1e-3)*.08*exp(-dl*8.);',
    'gl_Position=vec4(p.x*2./uA,p.y*2.,0.,1.);gl_PointSize=uD*(2.2+aS.z*3.6+k*.2);',
    'vec3 BLUSH=vec3(1.,.69,.75),ROSE=vec3(.93,.33,.45),CREAM=vec3(1.,.96,.9),SAGE=vec3(.56,.8,.64),GOLD=vec3(.98,.8,.5);',
    'vC=aS.x<.18?CREAM:(aS.y<.45?mix(BLUSH,ROSE,aS.z):(aS.y<.8?mix(BLUSH,GOLD,aS.z*.6):SAGE));vC=mix(vC,CREAM,k*.35);',
    'vA=(.4+.6*aS.z)*(1.-.3*r*(1.-k));vR=aS.y*6.28+uT*.3*(aS.z-.5);}'
  ].join('\n');
  // точка-лепесток: вытянутый эллипс, повёрнутый у каждой частицы по-своему
  var FS = 'precision mediump float;varying vec3 vC;varying float vA;varying float vR;void main(){vec2 q=gl_PointCoord-.5;float c=cos(vR),s=sin(vR);q=mat2(c,-s,s,c)*q;q.x*=1.9;float d=length(q);float a=smoothstep(.5,.12,d)*vA;gl_FragColor=vec4(vC*a,a);}';
  var wordPix = null;
  function pixels() {
    if (wordPix) return wordPix;
    var c = document.createElement('canvas'); c.width = 1200; c.height = 300;
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.font = '800 220px Manrope, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('настенька', 600, 150);
    var d = x.getImageData(0, 0, 1200, 300).data, pix = [];
    for (var y = 0; y < 300; y += 2) for (var i = 0; i < 1200; i += 2) if (d[(y * 1200 + i) * 4 + 3] > 140) pix.push(i, y);
    return (wordPix = pix);
  }
  function P(el) {
    var self = this; this.el = el;
    var cv = this.cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:0'; el.prepend(cv);
    var gl = this.gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) { el.style.background = 'radial-gradient(50% 50% at 72% 45%,#5b2a3a,#08120e 70%)'; this.dead = true; return; }
    function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }
    var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    this.u = {}; ['uT', 'uH', 'uP', 'uA', 'uD', 'uSc', 'uW', 'uM', 'uC'].forEach(function (k) { self.u[k] = gl.getUniformLocation(pr, k); });
    var N = this.N = touch ? 9000 : 26000;
    var S = new Float32Array(N * 3); for (var i = 0; i < S.length; i++) S[i] = Math.random();
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, S, gl.STATIC_DRAW);
    var l1 = gl.getAttribLocation(pr, 'aS'); gl.enableVertexAttribArray(l1); gl.vertexAttribPointer(l1, 3, gl.FLOAT, false, 0, 0);
    this.bG = gl.createBuffer(); this.lG = gl.getAttribLocation(pr, 'aG'); gl.enableVertexAttribArray(this.lG);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    this.t = Math.random() * 30; this.h = 0; this.ht = 0; this.p = 0; this.m = [9, 9]; this.mt = [9, 9]; this.idle = 3;
    this.size(); new ResizeObserver(function () { self.size(); }).observe(el);
    el.addEventListener('pointermove', function (e) { var r = el.getBoundingClientRect(); self.mt = [(e.clientX - r.left - r.width / 2) / r.height, (r.height / 2 - (e.clientY - r.top)) / r.height]; self.idle = 10; }, { passive: true });
    el.addEventListener('pointerleave', function () { self.mt = [9, 9]; });
    el.addEventListener('pointerover', function (e) { if (e.target.closest && e.target.closest(SEL)) { self.ht = 1; self.idle = 10; } });
    el.addEventListener('pointerout', function (e) { var b = e.target.closest && e.target.closest(SEL); if (b && !b.contains(e.relatedTarget)) self.ht = 0; });
    el.addEventListener('click', function (e) { if (e.target.closest && e.target.closest(SEL)) { self.p = 1; self.idle = 10; } });
  }
  P.prototype.size = function () {
    var r = this.el.getBoundingClientRect(), dpr = Math.min(1.5, devicePixelRatio || 1);
    this.dpr = dpr; this.w = r.width || 1; this.H = r.height || 1;
    this.cv.width = Math.max(1, this.w * dpr | 0); this.cv.height = Math.max(1, this.H * dpr | 0); this.gl.viewport(0, 0, this.cv.width, this.cv.height);
    var a = this.w / this.H, wide = a > 1.2; this.word = wide;
    this.c = wide ? [a * 0.26, -0.04] : [0, -0.28]; this.sc = wide ? 0.8 : 0.62;
    var ww = Math.min(a * 0.4, 1.0), cx = a * 0.26, cy = 0.02;
    var pix = pixels(), n = pix.length / 2 || 1, N = this.N, G = new Float32Array(N * 2);
    for (var i = 0; i < N; i++) { var j = (Math.random() * n | 0) * 2; G[i * 2] = cx + (pix[j] / 1200 - 0.5) * ww + (Math.random() - 0.5) * 0.004; G[i * 2 + 1] = cy + (0.5 - pix[j + 1] / 300) * ww / 4; }
    var gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.bG); gl.bufferData(gl.ARRAY_BUFFER, G, gl.STATIC_DRAW); gl.vertexAttribPointer(this.lG, 2, gl.FLOAT, false, 0, 0);
    this.draw();
  };
  P.prototype.step = function (dt) {
    var self = this;
    if (this.word) { this.idle -= dt; if (this.idle < 0) { this.idle = 12; this.ht = 1; setTimeout(function () { self.p = 1; setTimeout(function () { self.ht = 0; }, 1400); }, 3200); } }
    this.h += (this.ht - this.h) * Math.min(1, dt * 1.6); this.p = Math.max(0, this.p - dt * 1.1);
    this.m[0] += (this.mt[0] - this.m[0]) * Math.min(1, dt * 6); this.m[1] += (this.mt[1] - this.m[1]) * Math.min(1, dt * 6);
    this.t += dt * (1 + this.h * 0.6 + this.p * 1.5); this.draw();
  };
  P.prototype.draw = function () {
    var gl = this.gl, u = this.u;
    gl.uniform1f(u.uT, this.t); gl.uniform1f(u.uH, this.h); gl.uniform1f(u.uP, this.p); gl.uniform1f(u.uA, this.w / this.H);
    gl.uniform1f(u.uD, this.dpr); gl.uniform1f(u.uSc, this.sc); gl.uniform1f(u.uW, this.word ? 1 : 0);
    gl.uniform2f(u.uM, this.m[0], this.m[1]); gl.uniform2f(u.uC, this.c[0], this.c[1]);
    gl.clearColor(0.035, 0.07, 0.055, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.POINTS, 0, this.N);
  };
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () {
    var list = [];
    document.querySelectorAll('[data-bg=petals]').forEach(function (el) { try { var g = new P(el); if (!g.dead) list.push(g); } catch (e) { console.error(e); } });
    if (!list.length || reduced) return;
    var vis = new Set(); var io = new IntersectionObserver(function (es) { es.forEach(function (e) { var g = list.find(function (x) { return x.el === e.target; }); if (e.isIntersecting) vis.add(g); else vis.delete(g); }); });
    list.forEach(function (g) { io.observe(g.el); });
    var last = performance.now();
    (function loop(now) { var dt = Math.min(0.05, (now - last) / 1000); last = now; if (!document.hidden) vis.forEach(function (g) { g.step(dt); }); requestAnimationFrame(loop); })(last);
  });
})();

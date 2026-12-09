// «Сад» — по мотивам «Рельефа» из Доеду: тонкие горизонтали в цвет листьев на светлом фоне
// и пунктир доставки справа: магазин → сборка → ваш дом. По пунктиру бежит точка,
// у курсора рельеф приподнимается, нажатие на главную кнопку ускоряет точку.
(function () {
  var el = document.querySelector('[data-bg=garden]'); if (!el) return;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches;
  var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FS = [
    'precision highp float;uniform vec2 uR,uM;uniform float uT,uK,uH,uP;',
    'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+1.),u.x),u.y);}',
    'float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*n(p);p=m*p;a*=.5;}return v;}',
    'const vec3 PA=vec3(.98,.965,.945),BAND=vec3(.965,.935,.91),SG=vec3(.24,.42,.32),WN=vec3(.56,.15,.25),WH=vec3(1.);',
    'float H(vec2 o){vec2 d=o-uM;return fbm(o*1.6+vec2(7.3,2.1)+vec2(uT*.004,uT*.003))+.16*exp(-dot(d,d)*12.)*(1.+uH*.5);}',
    'float rt(float y,float A){return A*.36+.06*sin(y*3.+.5)+.025*sin(y*7.3);}',
    'float rd(float y){return .18*cos(y*3.+.5)+.1825*cos(y*7.3);}',
    'void main(){vec2 o=(gl_FragCoord.xy-.5*uR)/uR.y;float A=uR.x/uR.y;float px=1./uR.y;',
    'float e=.004;float h0=H(o),hx=H(o+vec2(e,0.)),hy=H(o+vec2(0.,e));',
    'float K=18.;float v=h0*K;float gr=length(vec2(hx-h0,hy-h0))/e*K+1e-3;',
    'float fl=abs(fract(v)-.5);float dpx=(.5-fl)/(gr*px);bool idx=mod(floor(v+.5),5.)<.5;',
    'float ln=smoothstep(idx?1.6:1.,0.,dpx);',
    'float side=A<1.1?.45:mix(.35,1.,smoothstep(-.6,.45,o.x+(A-1.6)*.3));',
    'vec3 c=mix(PA,BAND,step(.5,fract(v*.2))*.5*side);',
    'c=mix(c,SG,ln*(idx?.36:.16)*side);',
    'float RS=A<1.1?.0:1.;',
    'float x=rt(o.y,A);float r1=rd(o.y);float dd=abs(o.x-x)/sqrt(1.+r1*r1);',
    'float dash=step(.45,fract(o.y*14.+uT*.25));',
    'c=mix(c,WN,smoothstep(2.*px,0.,dd)*dash*.8*RS);',
    'for(int i=0;i<3;i++){float sy=.3-.3*float(i);vec2 sp=vec2(rt(sy,A),sy);float sd=length(o-sp);',
    ' c=mix(c,WH,smoothstep(.014,.011,sd)*RS);c=mix(c,WN,(smoothstep(.017,.014,sd)-smoothstep(.011,.009,sd))*RS);}',
    'float yd=.55-mod(uK,1.1);vec2 dp=vec2(rt(yd,A),yd);float pd=length(o-dp);',
    'c=mix(c,WN,exp(-pd*30.)*(.14+.22*uP)*RS);c=mix(c,WN,smoothstep(.009,.006,pd)*RS);',
    'c=mix(PA,c,smoothstep(0.,.22,gl_FragCoord.y/uR.y));',
    'gl_FragColor=vec4(c,1.);}'
  ].join('\n');
  var cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;display:block';
  var gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) return;
  function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }
  var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var U = {}; ['uR', 'uT', 'uK', 'uH', 'uP', 'uM'].forEach(function (k) { U[k] = gl.getUniformLocation(pr, k); });
  el.prepend(cv);
  // подписи остановок маршрута — HTML поверх холста, в тех же координатах, что и в шейдере
  var stops = ['Магазин · ул. Советская', 'Флорист собирает', 'Ваш дом'];
  var labels = stops.map(function (s, i) { var d = document.createElement('span'); d.className = 'stop'; d.innerHTML = '<b>' + ['09:40', '10:30', '12:00'][i] + '</b>' + s; el.appendChild(d); return d; });
  function place() {
    var r = el.getBoundingClientRect(), A = r.width / r.height;
    labels.forEach(function (d, i) {
      if (A < 1.1) { d.style.display = 'none'; return; }
      var y = 0.3 - 0.3 * i, x = A * 0.36 + 0.06 * Math.sin(y * 3 + 0.5) + 0.025 * Math.sin(y * 7.3);
      d.style.display = ''; d.style.left = (r.width / 2 + x * r.height + 18) + 'px'; d.style.top = (r.height / 2 - y * r.height - 11) + 'px';
    });
  }
  var t = 20, k = 0.35, hv = 0, ht = 0, pulse = 0, m = [9, 9], mt = [9, 9];
  function draw() { gl.uniform2f(U.uR, cv.width, cv.height); gl.uniform1f(U.uT, t); gl.uniform1f(U.uK, k); gl.uniform1f(U.uH, hv); gl.uniform1f(U.uP, pulse); gl.uniform2f(U.uM, m[0], m[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  function size() { var dpr = Math.min(2, devicePixelRatio || 1); var w = Math.max(1, cv.clientWidth * dpr | 0), hh = Math.max(1, cv.clientHeight * dpr | 0); cv.width = w; cv.height = hh; gl.viewport(0, 0, w, hh); place(); draw(); }
  new ResizeObserver(size).observe(cv); size();
  if (reduced) return;
  function toP(x, y) { var r = cv.getBoundingClientRect(); return [(x - r.left - r.width / 2) / r.height, (r.height / 2 - (y - r.top)) / r.height]; }
  if (!touch) { el.addEventListener('pointermove', function (e) { mt = toP(e.clientX, e.clientY); }, { passive: true }); el.addEventListener('pointerleave', function () { mt = [9, 9]; }); }
  el.addEventListener('pointerover', function (e) { if (e.target.closest && e.target.closest('.cta')) ht = 1; });
  el.addEventListener('pointerout', function (e) { if (e.target.closest && e.target.closest('.cta')) ht = 0; });
  el.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.cta')) pulse = 1; });
  var vis = true; new IntersectionObserver(function (es) { vis = es[0].isIntersecting; }).observe(el);
  var last = performance.now();
  (function loop(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (vis && !document.hidden) { hv += (ht - hv) * Math.min(1, dt * 2.5); pulse = Math.max(0, pulse - dt * 0.6); m[0] += (mt[0] - m[0]) * Math.min(1, dt * 2); m[1] += (mt[1] - m[1]) * Math.min(1, dt * 2); t += dt; k += dt * (0.05 + hv * 0.08 + pulse * 0.25); draw(); }
    requestAnimationFrame(loop);
  })(last);
})();

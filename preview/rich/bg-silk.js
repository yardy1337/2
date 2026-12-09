// «Шёлк лепестков» — по мотивам фона «Шёлк 2.0» из Доеду, палитра винной розы.
// Холст живёт внутри блока [data-bg=silk]: складки закручиваются за курсором, клик пускает волну,
// наведение на главную кнопку подсвечивает ткань под ней. Без WebGL — статичный градиент.
(function () {
  var el = document.querySelector('[data-bg=silk]'); if (!el) return;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches;
  var cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;display:block';
  el.prepend(cv);
  var gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) { el.style.background = 'radial-gradient(60% 50% at 75% 30%,#8a1f36,transparent),radial-gradient(50% 50% at 90% 80%,#e9a08f55,transparent),#1d0710'; return; }
  var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FS = [
    'precision highp float;uniform vec2 uR;uniform float uT,uH,uP;uniform vec2 uM,uB;uniform vec4 uW[4];',
    'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+1.),u.x),u.y);}',
    'float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*n(p);p=m*p;a*=.5;}return v;}',
    'vec2 Q,RR;',
    'float F(vec2 p){Q=vec2(fbm(p+vec2(0.,uT*.05)),fbm(p+vec2(5.2,1.3)-uT*.045));RR=vec2(fbm(p+3.4*Q+vec2(1.7,9.2)+uT*.07),fbm(p+3.4*Q+vec2(8.3,2.8)-uT*.06));return fbm(p+3.*RR);}',
    'float Hh(vec2 p){float f=F(p);return f*.55+.09*sin((f+length(Q))*12.);}',
    'vec2 warp(vec2 o){vec2 d=o-uM;float k=exp(-dot(d,d)*7.);float a=k*(.45+uH*.35);vec2 p=uM+mat2(cos(a),-sin(a),sin(a),cos(a))*d;',
    'for(int i=0;i<4;i++){vec4 w=uW[i];if(w.z>0.){vec2 e=o-w.xy;float r=length(e)+1e-4;float x=r-w.z*.9;p+=e/r*sin(x*28.)*exp(-x*x*30.)*w.w*.016;}}return p*.9;}',
    'void main(){vec2 o=(gl_FragCoord.xy-.5*uR)/uR.y;vec2 p=warp(o);float f=F(p);vec2 q=Q,r=RR;',
    // винный фон, бордо, роза, румянец, персиковый блик
    'vec3 G=vec3(.11,.027,.06),C1=vec3(.34,.07,.13),C2=vec3(.68,.17,.27),C3=vec3(.96,.66,.66),C4=vec3(.93,.72,.5),D=vec3(.05,.01,.03),S=vec3(1.,.95,.92);',
    'vec3 c=G;c=mix(c,C1,smoothstep(.25,.6,f)*.9);c=mix(c,C2,smoothstep(.42,.78,f)*.85);c=mix(c,C3,smoothstep(.55,.95,length(q))*.7);',
    'c=mix(c,C4,smoothstep(.6,1.,length(r)*f*1.5)*.5);c=mix(c,D,smoothstep(.68,.95,f)*.45);',
    'float e=.012;float h0=f*.55+.09*sin((f+length(q))*12.);float hx=Hh(p+vec2(e,0.)),hy=Hh(p+vec2(0.,e));',
    'vec3 N=normalize(vec3(-(hx-h0)/e*.11,-(hy-h0)/e*.11,1.));vec3 L=normalize(vec3(uM*.8+vec2(-.35,.55),.9));vec3 Hv=normalize(L+vec3(0,0,1));',
    'float dif=dot(N,L)*.5+.5;float sp=pow(max(dot(N,Hv),0.),36.);float sat=pow(max(dot(N,Hv),0.),6.);',
    'c*=mix(.5,1.2,dif);c=mix(c,S,(sat*.3+sp*.7)*.6);c=mix(c,D,(1.-dif)*(1.-dif)*.18);',
    // слева — темнее, под текстом; справа ткань ярче
    'c=mix(G,c,.65);c*=mix(.45,1.,smoothstep(-.9,.5,o.x+(uR.x/uR.y-1.6)*.3));',
    'c+=C3*exp(-length(o-uB)*3.)*(.1*uH+.4*uP);',
    'c+=(h(gl_FragCoord.xy+fract(uT*7.)*91.)-.5)*.02;',
    'gl_FragColor=vec4(c,1.);}'
  ].join('\n');
  function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }
  var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var U = {}; ['uR', 'uT', 'uH', 'uP', 'uM', 'uB', 'uW'].forEach(function (k) { U[k] = gl.getUniformLocation(pr, k); });
  var scale = touch ? 0.4 : 0.55;
  function size() { var r = el.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.max(1, r.width * dpr * scale | 0); cv.height = Math.max(1, r.height * dpr * scale | 0); gl.viewport(0, 0, cv.width, cv.height); draw(); }
  var t = Math.random() * 40, hv = 0, ht = 0, pulse = 0, m = [0.4, 0.1], mt = [0.4, 0.1], b = [0, -3], waves = [];
  function toP(x, y) { var r = el.getBoundingClientRect(); return [(x - r.left - r.width / 2) / r.height, (r.height / 2 - (y - r.top)) / r.height]; }
  if (!touch) el.addEventListener('pointermove', function (e) { mt = toP(e.clientX, e.clientY); }, { passive: true });
  var SEL = '.cta';
  function aim(x) { var r = x.getBoundingClientRect(); b = toP(r.left + r.width / 2, r.top + r.height / 2); }
  el.addEventListener('pointerover', function (e) { var x = e.target.closest && e.target.closest(SEL); if (x) { aim(x); ht = 1; } });
  el.addEventListener('pointerout', function (e) { var x = e.target.closest && e.target.closest(SEL); if (x && !x.contains(e.relatedTarget)) ht = 0; });
  el.addEventListener('click', function (e) {
    var x = e.target.closest && e.target.closest(SEL);
    if (x) { aim(x); pulse = 1; waves.push({ x: b[0], y: b[1], a: 0 }); }
    else if (!(e.target.closest && e.target.closest('a,button,input,select,label'))) waves.push({ x: toP(e.clientX, e.clientY)[0], y: toP(e.clientX, e.clientY)[1], a: 0 });
    if (waves.length > 4) waves.shift();
  });
  var W = new Float32Array(16);
  function draw() {
    gl.uniform2f(U.uR, cv.width, cv.height); gl.uniform1f(U.uT, t); gl.uniform2f(U.uM, m[0], m[1]);
    gl.uniform1f(U.uH, hv); gl.uniform1f(U.uP, pulse); gl.uniform2f(U.uB, b[0], b[1]);
    W.fill(0); waves.forEach(function (w, i) { W.set([w.x, w.y, w.a, Math.max(0, 1 - w.a / 1.6)], i * 4); }); gl.uniform4fv(U.uW, W);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  new ResizeObserver(size).observe(el); size();
  if (reduced) return;
  var vis = true; new IntersectionObserver(function (es) { vis = es[0].isIntersecting; }).observe(el);
  var last = performance.now();
  (function loop(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (vis && !document.hidden) {
      hv += (ht - hv) * Math.min(1, dt * 2.5); pulse = Math.max(0, pulse - dt * 0.7);
      m[0] += (mt[0] - m[0]) * Math.min(1, dt * 2.2); m[1] += (mt[1] - m[1]) * Math.min(1, dt * 2.2);
      waves.forEach(function (w) { w.a += dt; }); waves = waves.filter(function (w) { return w.a < 1.6; });
      t += dt * (0.3 + hv * 1.0 + pulse * 1.2); draw();
    }
    requestAnimationFrame(loop);
  })(last);
})();

// «Настенька» — интерактив главной: рисунки букетов, лента «Готово сейчас», подбор,
// конструктор «Нежности» с живым чеком (цены из демо-каталога), выбор интервала, появление при прокрутке.
{
  const rub = (n) => n.toLocaleString("ru-RU").replace(/ /g, " ") + " ₽";
  let uid = 0;

  // ── Рисунок букета: SVG с объёмом (градиенты), без фото ──
  const C = {
    red: ["#d8455a", "#a3182f", "#6e0c1d"], white: ["#ffffff", "#efe9df", "#cfc6b8"], cream: ["#fbf1da", "#ecd9b0", "#c9b083"],
    pink: ["#f8c7d0", "#e88fa3", "#b85b72"], yellow: ["#ffe08a", "#f2b630", "#c08410"], lilac: ["#e5d6f2", "#b69ac8", "#7f6496"],
    orange: ["#ffc59a", "#f2814a", "#bb4d1f"], peach: ["#ffe1cf", "#f6b394", "#d07f5e"], purple: ["#d7c4ef", "#9a72c9", "#5f3d8a"],
  };
  function bouquet(o) {
    const id = "b" + uid++;
    const g = (k) => `${id}${k}`;
    const used = new Set();
    let defs = "";
    const grad = (col) => {
      if (used.has(col)) return `url(#${g(col)})`;
      used.add(col);
      const [a, b, c] = C[col];
      defs += `<radialGradient id="${g(col)}" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;
      return `url(#${g(col)})`;
    };
    defs += `<linearGradient id="${g("lf")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7fae73"/><stop offset="1" stop-color="#2f6440"/></linearGradient>`;
    defs += `<linearGradient id="${g("wr")}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${o.wrap?.[0] ?? "#e9dccb"}"/><stop offset=".5" stop-color="${o.wrap?.[1] ?? "#f6eee3"}"/><stop offset="1" stop-color="${o.wrap?.[0] ?? "#e9dccb"}"/></linearGradient>`;
    defs += `<radialGradient id="${g("sh")}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`;
    const dark = (col) => C[col][2];
    const rose = (x, y, r, col) => `<g><circle cx="${x}" cy="${y}" r="${r}" fill="${grad(col)}"/><path d="M${x - r * .62} ${y + r * .08} q${r * .55} ${-r * 1} ${r * 1.15} ${-r * .28} q${-r * .22} ${r * .62} ${-r * .66} ${r * .44} M${x - r * .3} ${y - r * .12} q${r * .32} ${-r * .38} ${r * .55} ${r * .02} q-${r * .1} ${r * .3} ${-r * .38} ${r * .22} M${x - r * .8} ${y + r * .35} q${r * .7} ${r * .55} ${r * 1.5} ${-r * .05}" fill="none" stroke="${dark(col)}" stroke-opacity=".55" stroke-width="${r * .09}" stroke-linecap="round"/><circle cx="${x - r * .35}" cy="${y - r * .4}" r="${r * .22}" fill="#fff" opacity=".22"/></g>`;
    const chr = (x, y, r, col) => {
      let s = "";
      for (let ring = 0; ring < 2; ring++) {
        const rr = r * (ring ? .62 : 1), n = ring ? 12 : 18;
        for (let i = 0; i < n; i++) { const a = (i / n) * 360 + ring * 9; s += `<ellipse cx="${x}" cy="${y - rr * .55}" rx="${rr * .16}" ry="${rr * .5}" transform="rotate(${a} ${x} ${y})" fill="${grad(col)}" stroke="${dark(col)}" stroke-opacity=".25" stroke-width=".8"/>`; }
      }
      return s + `<circle cx="${x}" cy="${y}" r="${r * .22}" fill="${col === "white" ? "#e8d27a" : dark(col)}"/>`;
    };
    const tulip = (x, y, r, col) => `<g><path d="M${x - r} ${y - r * .35} q-.1 ${r * 1.55} ${r} ${r * 1.55} q${r} 0 ${r} ${-r * 1.55} l${-r * .48} ${r * .5} l${-r * .52} ${-r * .78} l${-r * .52} ${r * .78} z" fill="${grad(col)}"/><path d="M${x} ${y - r * .55} q${-r * .25} ${r * .9} 0 ${r * 1.7}" stroke="${dark(col)}" stroke-opacity=".35" stroke-width="${r * .08}" fill="none"/></g>`;
    const cup = (x, y, r, col) => `<g><path d="M${x - r} ${y - r * .2} q0 ${r * 1.3} ${r} ${r * 1.3} q${r} 0 ${r} ${-r * 1.3} q${-r * .5} ${-r * .55} ${-r} 0 q${-r * .5} ${-r * .55} ${-r} 0z" fill="${grad(col)}"/></g>`;
    const leaf = (x, y, a, l) => `<ellipse cx="${x}" cy="${y}" rx="${l}" ry="${l * .3}" transform="rotate(${a} ${x} ${y})" fill="url(#${g("lf")})"/><line x1="${x - l * .85 * Math.cos(a * Math.PI / 180)}" y1="${y - l * .85 * Math.sin(a * Math.PI / 180)}" x2="${x + l * .85 * Math.cos(a * Math.PI / 180)}" y2="${y + l * .85 * Math.sin(a * Math.PI / 180)}" stroke="#ffffff" stroke-opacity=".25" stroke-width="1.2"/>`;
    const gyps = (x, y, n = 18) => { let s = ""; for (let i = 0; i < n; i++) { const a = i * 2.4, d = 6 + i * 2.1; s += `<circle cx="${x + Math.cos(a) * d}" cy="${y + Math.sin(a) * d * .75}" r="${2.4 + (i % 3) * .5}" fill="#fff" stroke="#d9d2c6" stroke-width=".6"/>`; } return s; };

    let back = "", stems = "", heads = "", front = "";
    back += `<ellipse cx="150" cy="352" rx="70" ry="10" fill="url(#${g("sh")})"/>`;
    if (o.kind !== "basket") {
      for (let i = -5; i <= 5; i++) stems += `<line x1="${150 + i * 6}" y1="214" x2="${150 + i * 2.6}" y2="346" stroke="#3d6b45" stroke-width="3.2" stroke-linecap="round"/>`;
      back += `<path d="M46 146 L254 146 L198 300 L102 300 Z" fill="url(#${g("wr")})"/><path d="M46 146 L150 226 L254 146" fill="none" stroke="#00000014" stroke-width="2"/><path d="M102 300 L150 226 L198 300 Z" fill="#00000010"/>`;
      for (const [x, y, a, l] of [[70, 150, -32, 38], [230, 150, 32, 38], [92, 112, -62, 30], [208, 112, 62, 30], [150, 70, 90, 24]]) back += leaf(x, y, a, l);
      front += `<path d="M120 262 q30 16 60 0" stroke="${o.ribbon ?? "#a3182f"}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M150 264 q-30 -26 -36 2 q14 12 36 -2 q30 -26 36 2 q-14 12 -36 -2" fill="${o.ribbon ?? "#a3182f"}"/><path d="M150 266 l-16 36 M150 266 l14 38" stroke="${o.ribbon ?? "#a3182f"}" stroke-width="4" stroke-linecap="round"/>`;
    }
    const k = o.kind;
    if (k === "roses") {
      for (const [x, y, r] of [[150, 84, 30], [112, 108, 27], [188, 108, 27], [130, 146, 27], [170, 146, 27], [150, 120, 25], [96, 150, 22]]) heads += rose(x, y, r, o.c1 ?? "red");
      heads += gyps(212, 160);
    } else if (k === "tulips") {
      const cols = ["yellow", "pink", "white", "orange", "pink", "yellow", "white", "orange", "pink"];
      [[150, 70], [116, 90], [184, 90], [132, 122], [168, 122], [98, 134], [202, 134], [150, 150], [118, 160]].forEach(([x, y], i) => heads += tulip(x, y, 19, cols[i]));
    } else if (k === "autumn") {
      heads += chr(110, 104, 30, "orange") + chr(190, 104, 30, "yellow") + chr(150, 140, 28, "peach") + cup(150, 80, 22, "orange") + cup(112, 148, 18, "peach") + cup(190, 148, 18, "orange") + chr(150, 104, 20, "white");
    } else if (k === "eustoma") {
      heads += cup(114, 98, 26, "purple") + cup(186, 98, 26, "lilac") + cup(150, 140, 24, "purple") + rose(150, 82, 27, "cream") + rose(122, 136, 22, "cream") + rose(180, 136, 22, "cream") + gyps(84, 130, 14);
    } else if (k === "basket") {
      back += `<ellipse cx="150" cy="242" rx="112" ry="28" fill="#b98b55"/><path d="M38 242 Q150 340 262 242 L250 296 Q150 366 50 296 Z" fill="#a8783f"/>`;
      for (let i = 0; i < 9; i++) back += `<path d="M${52 + i * 23} 260 q12 30 0 62" stroke="#8a5f2c" stroke-width="2" fill="none" opacity=".6"/>`;
      back += `<path d="M64 244 Q150 70 236 244" fill="none" stroke="#a8783f" stroke-width="10"/>`;
      heads += leaf(68, 238, -18, 30) + leaf(232, 238, 18, 30) + chr(98, 220, 30, "white") + rose(150, 206, 30, "orange") + chr(202, 220, 30, "yellow") + rose(124, 238, 22, "pink") + rose(178, 238, 22, "red") + chr(150, 244, 18, "white");
    } else { // mix — «Нежность»: розы o.c1 + хризантемы o.c2 + гипсофила
      heads += chr(104, 106, 30, o.c2 ?? "white") + chr(196, 106, 30, o.c2 ?? "white") + chr(150, 154, 27, o.c2 ?? "white") + chr(98, 158, 23, o.c2 ?? "white");
      heads += rose(150, 82, 29, o.c1 ?? "red") + rose(122, 126, 25, o.c1 ?? "red") + rose(178, 126, 25, o.c1 ?? "red") + rose(204, 160, 22, o.c1 ?? "red") + rose(150, 116, 22, o.c1 ?? "red");
      heads += gyps(78, 124, 14) + gyps(224, 128, 14);
    }
    return `<svg viewBox="0 0 300 375" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${defs}</defs>${back}${stems}${heads}${front}</svg>`;
  }

  // ── Каталог (названия и цены — демо-каталог магазина) ──
  const items = [
    { n: "7 красных роз", p: 2600, c: "розы красные × 7, гипсофила", b: { kind: "roses", c1: "red" }, t: ["ready", "love", "birthday"], when: "в магазине" },
    { n: "Тюльпаны микс", p: 2300, c: "тюльпаны × 15", b: { kind: "tulips", ribbon: "#d98b2b" }, t: ["ready", "mom", "budget"], when: "в магазине" },
    { n: "Осенний вальс", p: 2400, c: "хризантемы, альстромерии, эвкалипт", b: { kind: "autumn", ribbon: "#b8612a", wrap: ["#e6d2b5", "#f3e7d3"] }, t: ["ready", "mom", "birthday"], when: "в магазине" },
    { n: "Корзинка «Уют»", p: 3900, c: "герберы, хризантемы, зелень", b: { kind: "basket" }, t: ["ready", "birthday"], when: "в магазине" },
    { n: "Эустома и розы", p: 3500, c: "эустома × 5, розы кремовые × 5", b: { kind: "eustoma", ribbon: "#7f6496" }, t: ["ready", "love", "mom"], when: "в магазине" },
    { n: "Нежность", p: 2680, c: "розы, хризантемы, гипсофила", b: { kind: "mix" }, t: ["order", "birthday", "mom"], when: "соберём к завтра" },
    { n: "Для мамы", p: 2030, c: "альстромерии, эустома", b: { kind: "eustoma", ribbon: "#b85b72", wrap: ["#f1dde0", "#fbeff0"] }, t: ["order", "mom", "budget"], when: "соберём к завтра" },
    { n: "Мини-комплимент", p: 1220, c: "три розы и гипсофила", b: { kind: "roses", c1: "pink", ribbon: "#b85b72" }, t: ["order", "budget", "love"], when: "соберём за 90 мин" },
  ];
  const rail = document.getElementById("rail");
  let filter = "ready", budget = "any";
  function renderRail() {
    const list = items.filter((x) => (filter === "all" || x.t.includes(filter)) && (budget === "any" || x.p <= +budget));
    rail.innerHTML = list.length ? list.map((x, i) => `
      <article class="pc">
        <div class="img">${bouquet(x.b)}<div class="lbl">${x.t.includes("ready") ? '<span class="pill hot">Готов сейчас</span>' : '<span class="pill">Под заказ</span>'}</div></div>
        <div class="body"><h3>${x.n}</h3><div class="cmp">${x.c}</div>
          <div class="row"><div><div class="price">${rub(x.p)}</div><div class="cmp" style="font-size:12.5px;margin-top:4px">${x.when}</div></div>
          <button class="add" data-i="${items.indexOf(x)}" aria-label="В корзину: ${x.n}">+</button></div></div>
      </article>`).join("") : `<div class="empty">Под такой бюджет сейчас ничего нет. <br>Попробуйте «Под заказ» — флорист соберёт из того, что есть.</div>`;
  }
  renderRail();
  const cartN = document.querySelector(".cart b");
  let n = 0;
  rail.addEventListener("click", (e) => {
    const b = e.target.closest(".add"); if (!b || b.classList.contains("done")) return;
    b.classList.add("done"); b.textContent = "✓"; n++; cartN.textContent = n;
    cartN.classList.add("bump"); setTimeout(() => cartN.classList.remove("bump"), 300);
  });
  document.querySelectorAll(".filters button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".filters button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    filter = b.dataset.f; renderRail();
  }));
  document.querySelectorAll("[data-arrow]").forEach((b) => b.addEventListener("click", () => rail.scrollBy({ left: (+b.dataset.arrow) * 300, behavior: "smooth" })));

  // ── Подбор на первом экране ──
  document.querySelectorAll(".seg3").forEach((s) => s.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; s.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); }));
  document.querySelectorAll(".quick button").forEach((b) => b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    document.querySelectorAll(".quick button").forEach((x) => x.setAttribute("aria-pressed", "false"));
    b.setAttribute("aria-pressed", on);
  }));
  document.getElementById("find").addEventListener("submit", (e) => {
    e.preventDefault();
    const occ = document.getElementById("occ").value; budget = document.getElementById("bud").value;
    const q = document.querySelector(".quick button[aria-pressed=true]");
    filter = q ? q.dataset.f : occ;
    document.querySelectorAll(".filters button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.f === filter));
    renderRail();
    setTimeout(() => document.getElementById("ready").scrollIntoView({ behavior: "smooth" }), 450);
  });

  // ── Конструктор «Нежности»: реальный рецепт и цены демо-каталога ──
  const roses = [["red", "Красная", 300, true, "#b3263a"], ["white", "Белая", 280, true, "#f4f1ea"], ["cream", "Кремовая", 290, true, "#efe0c0"], ["pink", "Розовая", 290, false, "#e7a1b0"]];
  const chrys = [["white", "Белая", 200, true, "#f6f3ea"], ["lilac", "Сиреневая", 210, true, "#b69ac8"], ["yellow", "Жёлтая", 190, false, "#e8c34a"]];
  const st = { r: 0, c: 0, q: 1 };
  const sw = (arr, key) => arr.map(([k, name, , ok, hex], i) => `<button type="button" aria-pressed="${st[key] === i}" data-k="${key}" data-i="${i}" ${ok ? "" : "disabled title=\"Сегодня нет в наличии\""}><i style="background:${hex}"></i>${name}</button>`).join("");
  function renderBuilder() {
    document.getElementById("swR").innerHTML = sw(roses, "r");
    document.getElementById("swC").innerHTML = sw(chrys, "c");
    const r = roses[st.r], c = chrys[st.c];
    const lines = [[`Роза ${r[1].toLowerCase()} × 5`, r[2] * 5], [`Хризантема ${c[1].toLowerCase()} × 4`, c[2] * 4], ["Упаковка и лента", 180], ["Работа флориста", 200]];
    const one = lines.reduce((s, l) => s + l[1], 0);
    document.getElementById("rcp").innerHTML = lines.map(([a, b]) => `<div><span>${a}</span><span>${rub(b)}</span></div>`).join("") + (st.q > 1 ? `<div><span>Букетов</span><span>× ${st.q}</span></div>` : "") + `<div class="tot"><span>Итого</span><span>${rub(one * st.q)}</span></div>`;
    document.getElementById("stagePrice").textContent = rub(one * st.q);
    document.getElementById("qn").textContent = st.q;
    document.getElementById("bbtn").textContent = `Отправить флористу · ${rub(one * st.q)}`;
    document.getElementById("stage").innerHTML = bouquet({ kind: "mix", c1: r[0], c2: c[0] });
  }
  document.querySelector(".opt").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]"); if (b && !b.disabled) { st[b.dataset.k] = +b.dataset.i; renderBuilder(); return; }
    const q = e.target.closest("[data-q]"); if (q) { st.q = Math.max(1, Math.min(9, st.q + +q.dataset.q)); renderBuilder(); }
  });
  renderBuilder();

  // ── Интервалы доставки ──
  document.querySelectorAll(".slots").forEach((s) => s.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b || b.disabled) return; s.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); }));

  // ── Появление при прокрутке ──
  const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }), { threshold: .12 });
  document.querySelectorAll(".rv").forEach((x) => io.observe(x));
}

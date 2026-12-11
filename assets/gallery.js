// Galerie des preuves de quêtes (photos et vidéos) : carrousel qui défile tout seul,
// visionneuse plein écran au toucher. Partagée par l'écran joueur et l'écran organisateur.
(function () {
  const { sb, esc, icon } = window.W;

  const STATUS = { en_attente: "à traiter", validee: "validée", refusee: "refusée" };
  const STEP_MS = 3500;   // défilement automatique
  const PAUSE_MS = 8000;  // pause après un geste de l'utilisateur

  // Liens signés en une seule requête (1 h).
  async function signAll(paths) {
    const out = new Map();
    if (!paths.length) return out;
    const { data, error } = await sb.storage.from("media").createSignedUrls(paths, 3600);
    if (error) throw new Error("Galerie indisponible");
    (data || []).forEach(d => { if (d.signedUrl) out.set(d.path, d.signedUrl); });
    return out;
  }

  // items : [{ path, video, pseudo, title, status }] ; opts.showStatus : badge de statut (organisation).
  async function mount(el, items, opts) {
    opts = opts || {};
    if (el._galStop) el._galStop();
    if (!items.length) {
      el.innerHTML = `<p class="muted">${esc(opts.empty || "Aucune photo ni vidéo pour l'instant.")}</p>`;
      return;
    }
    const urls = await signAll(items.map(i => i.path));
    const list = items.filter(i => urls.has(i.path)).map(i => Object.assign({ url: urls.get(i.path) }, i));
    if (!list.length) { el.innerHTML = `<p class="muted">Photos et vidéos indisponibles.</p>`; return; }

    el.innerHTML = `
      <div class="gal">
        <div class="gal-track">${list.map((it, i) => `
          <button class="gal-item" data-i="${i}" aria-label="${it.video ? "Vidéo" : "Photo"} de ${esc(it.pseudo)} : ${esc(it.title)}">
            ${it.video
              ? `<video src="${esc(it.url)}#t=0.1" muted playsinline preload="metadata"></video><span class="gal-play">${icon("play")}</span>`
              : `<img src="${esc(it.url)}" alt="" loading="lazy" />`}
            <span class="gal-cap"><b>${esc(it.pseudo)}</b> · ${esc(it.title)}${opts.showStatus && it.status !== "validee" ? ` <span class="badge ${it.status === "refusee" ? "plain" : "blue"}">${esc(STATUS[it.status] || it.status)}</span>` : ""}</span>
          </button>`).join("")}
        </div>
        <div class="gal-nav">
          <button class="small" data-step="-1" aria-label="Précédent">‹</button>
          <span class="small muted">${list.length} ${list.length > 1 ? "preuves" : "preuve"} · touche pour agrandir</span>
          <button class="small" data-step="1" aria-label="Suivant">›</button>
        </div>
      </div>`;

    const track = el.querySelector(".gal-track");
    let pausedUntil = 0;
    const pause = () => { pausedUntil = Date.now() + PAUSE_MS; };
    const itemW = () => { const f = track.querySelector(".gal-item"); return f ? f.getBoundingClientRect().width + 10 : 200; };
    function step(dir) {
      const max = track.scrollWidth - track.clientWidth;
      let x = track.scrollLeft + dir * itemW();
      if (x > max + 5) x = 0;
      if (x < -5) x = max;
      track.scrollTo({ left: x, behavior: "smooth" });
    }
    const timer = setInterval(() => {
      if (Date.now() < pausedUntil || document.hidden || document.querySelector(".gal-viewer")) return;
      if (!document.body.contains(track) || !track.offsetParent) return; // onglet masqué
      step(1);
    }, STEP_MS);
    el._galStop = () => clearInterval(timer);

    ["pointerdown", "touchstart", "wheel"].forEach(ev => track.addEventListener(ev, pause, { passive: true }));
    el.querySelector(".gal-nav").onclick = e => {
      const b = e.target.closest("button[data-step]");
      if (b) { pause(); step(Number(b.dataset.step)); }
    };
    track.onclick = e => {
      const b = e.target.closest(".gal-item");
      if (b) { pause(); openViewer(list, Number(b.dataset.i), opts); }
    };
  }

  // Visionneuse plein écran : photo agrandie ou vidéo lancée, précédent / suivant, téléchargement.
  function openViewer(list, i, opts) {
    const box = document.createElement("div");
    box.className = "gal-viewer";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    document.body.appendChild(box);
    document.body.classList.add("no-scroll");

    function show() {
      const it = list[i];
      box.innerHTML = `
        <div class="gal-v-top">
          <span class="gal-v-cap"><b>${esc(it.pseudo)}</b> · ${esc(it.title)}</span>
          <a class="small" href="${esc(it.url)}" target="_blank" rel="noopener" download>${icon("upload")} Ouvrir</a>
          <button class="small" data-close aria-label="Fermer">✕</button>
        </div>
        <div class="gal-v-media">
          ${it.video
            ? `<video src="${esc(it.url)}" controls autoplay playsinline></video>`
            : `<img src="${esc(it.url)}" alt="Preuve de ${esc(it.pseudo)} : ${esc(it.title)}" />`}
        </div>
        <div class="gal-v-nav">
          <button data-step="-1" aria-label="Précédent"${list.length > 1 ? "" : " disabled"}>‹</button>
          <span class="small">${i + 1} / ${list.length}</span>
          <button data-step="1" aria-label="Suivant"${list.length > 1 ? "" : " disabled"}>›</button>
        </div>`;
    }
    function close() {
      box.querySelectorAll("video").forEach(v => v.pause());
      box.remove();
      document.body.classList.remove("no-scroll");
      document.removeEventListener("keydown", onKey);
    }
    function go(d) { box.querySelectorAll("video").forEach(v => v.pause()); i = (i + d + list.length) % list.length; show(); }
    function onKey(e) {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    }
    box.onclick = e => {
      if (e.target.closest("[data-close]") || e.target === box || e.target.classList.contains("gal-v-media")) return close();
      const b = e.target.closest("button[data-step]");
      if (b) go(Number(b.dataset.step));
    };
    // Glisser à gauche / à droite sur une photo.
    let x0 = null;
    box.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", e => {
      if (x0 === null || e.target.tagName === "VIDEO") return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener("keydown", onKey);
    show();
  }

  window.WGal = { mount };
})();

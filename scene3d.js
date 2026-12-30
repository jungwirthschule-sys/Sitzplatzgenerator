(function () {
  'use strict';

  const SAP = (window.SAP = window.SAP || {});

  const THEMES = {
    warm: {
      sky: 0xf0e9dc,
      wallTop: '#f6efe3',
      wallNoise: '#ebe1cf',
      wainscot: '#d6b488',
      wainscotLine: '#b89262',
      trim: 0xc29b6b,
      chairSeat: 0x5c8ab5,
      deskTop: 0xf7f1e3,
      sunColor: 0xfff4de,
      hemiSky: 0xfffaf0,
      hemiGround: 0xd9c2a3
    },
    sage: {
      sky: 0xe6ede6,
      wallTop: '#e7eee6',
      wallNoise: '#dae4d8',
      wainscot: '#cfbe9f',
      wainscotLine: '#b39f7e',
      trim: 0xb29e7d,
      chairSeat: 0x588b76,
      deskTop: 0xf6f3ea,
      sunColor: 0xfff9ea,
      hemiSky: 0xf4fbf4,
      hemiGround: 0xc7bea9
    },
    scandi: {
      sky: 0xebeeec,
      wallTop: '#f3f3f0',
      wallNoise: '#e7e7e2',
      wainscot: '#dfd6c7',
      wainscotLine: '#c5b9a5',
      trim: 0xc4b8a5,
      chairSeat: 0x627c99,
      deskTop: 0xfaf9f5,
      sunColor: 0xffffff,
      hemiSky: 0xf8fafc,
      hemiGround: 0xd8d2c7
    }
  };

  let container = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let roomRoot = null;
  let resizeObserver = null;
  let resizeRaf = 0;
  let animRaf = 0;
  let isActive = false;
  let isAvailable = false;

  const cutawayWalls = [];
  const animatedAvatars = [];
  const clickableMeshes = [];
  const disposableTex = [];
  const disposableGeo = [];
  const disposableMat = [];
  let clockHands = null;
  let lastClockMin = -1;

  // Kamera-Steuerung (leichtgewichtiges Orbit/Pan/Zoom + sanfte Übergänge)
  const camState = {
    mode: 'overview', // overview | teacher | back | orbit | pov
    theta: 0.42,
    phi: 1.04,
    radius: 10.5,
    target: null,
    goalTheta: 0.42,
    goalPhi: 1.04,
    goalRadius: 10.5,
    goalTarget: null,
    lerpActive: false,
    povCamPos: null,
    povLookAt: null,
    povStudentName: ''
  };

  function trackGeo(g) { disposableGeo.push(g); return g; }
  function trackMat(m) { disposableMat.push(m); return m; }
  function trackTex(t) { disposableTex.push(t); return t; }

  function dispose3DResources() {
    if (roomRoot && scene) {
      scene.remove(roomRoot);
    }
    roomRoot = null;
    cutawayWalls.length = 0;
    animatedAvatars.length = 0;
    clickableMeshes.length = 0;
    clockHands = null;
    lastClockMin = -1;

    while (disposableGeo.length) {
      const g = disposableGeo.pop();
      try { if (g && g.dispose) g.dispose(); } catch (_) {}
    }
    while (disposableMat.length) {
      const m = disposableMat.pop();
      try {
        if (Array.isArray(m)) m.forEach(x => x && x.dispose && x.dispose());
        else if (m && m.dispose) m.dispose();
      } catch (_) {}
    }
    while (disposableTex.length) {
      const t = disposableTex.pop();
      try { if (t && t.dispose) t.dispose(); } catch (_) {}
    }
  }

  // Prozedurale Texturen
  function createParquetTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d7b585';
    ctx.fillRect(0, 0, 512, 512);

    const rows = 8;
    const cols = 4;
    const pw = 512 / cols;
    const ph = 512 / rows;
    const tones = ['#dbb988', '#d2ae7c', '#cfa974', '#dfc092', '#c9a36f'];

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (pw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * pw + offset;
        const y = r * ph;
        ctx.fillStyle = tones[(r * 3 + col + 8) % tones.length];
        ctx.fillRect(x, y, pw, ph);

        // Dezente Holzmaserung
        ctx.strokeStyle = 'rgba(120, 80, 35, 0.11)';
        ctx.lineWidth = 1;
        for (let g = 6; g < ph; g += 9) {
          ctx.beginPath();
          ctx.moveTo(x, y + g);
          ctx.lineTo(x + pw, y + g + ((col % 2) ? 1.5 : -1.5));
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(95, 62, 26, 0.22)';
        ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, ph - 1);
      }
    }

    const tex = trackTex(new THREE.CanvasTexture(c));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(42, 42);
    tex.anisotropy = 4;
    return tex;
  }

  function createWallTexture(theme) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    // Oberer Putzbereich
    ctx.fillStyle = theme.wallTop;
    ctx.fillRect(0, 0, 512, 355);

    // Feine Putzstruktur
    ctx.fillStyle = theme.wallNoise;
    for (let i = 0; i < 650; i++) {
      const rx = (i * 73) % 512;
      const ry = (i * 41) % 355;
      ctx.fillRect(rx, ry, 2, 2);
    }

    // Holz-Wandvertäfelung unten
    ctx.fillStyle = theme.wainscot;
    ctx.fillRect(0, 355, 512, 157);
    ctx.fillStyle = theme.wainscotLine;
    ctx.fillRect(0, 352, 512, 7);
    ctx.strokeStyle = 'rgba(95, 68, 38, 0.18)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 359);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    // Fußleiste
    ctx.fillStyle = 'rgba(72, 50, 28, 0.35)';
    ctx.fillRect(0, 492, 512, 20);

    const tex = trackTex(new THREE.CanvasTexture(c));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  function createBoardTexture(className) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 384;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 1024, 384);
    grad.addColorStop(0, '#1e4e38');
    grad.addColorStop(0.5, '#194431');
    grad.addColorStop(1, '#153b2a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 384);

    // Feine Kreide-Linien
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let y = 70; y < 350; y += 54) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(984, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(245, 250, 246, 0.92)';
    ctx.font = 'bold 64px "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(className || 'Klasse', 512, 160);

    ctx.fillStyle = 'rgba(220, 238, 226, 0.72)';
    ctx.font = '32px "Segoe UI", Roboto, sans-serif';
    ctx.fillText('Willkommen im Unterricht', 512, 245);

    return trackTex(new THREE.CanvasTexture(c));
  }

  function createPosterTexture(title, accent, lines) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 320;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 256, 62);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 128, 32);

    ctx.fillStyle = '#334155';
    ctx.font = '20px sans-serif';
    lines.forEach((l, i) => ctx.fillText(l, 128, 110 + i * 44));
    ctx.strokeStyle = '#d6cfc2';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 312);
    return trackTex(new THREE.CanvasTexture(c));
  }

  function createWindowTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, '#9bd0f5');
    sky.addColorStop(0.62, '#d8effc');
    sky.addColorStop(1, '#eef7eb');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 256, 256);

    // Wolken
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(72, 68, 22, 0, Math.PI * 2);
    ctx.arc(96, 62, 26, 0, Math.PI * 2);
    ctx.arc(122, 70, 20, 0, Math.PI * 2);
    ctx.fill();

    // Grüne Baumkronen unten
    ctx.fillStyle = '#73ab65';
    ctx.beginPath();
    ctx.arc(48, 232, 48, 0, Math.PI * 2);
    ctx.arc(124, 240, 56, 0, Math.PI * 2);
    ctx.arc(212, 228, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#89bf78';
    ctx.beginPath();
    ctx.arc(88, 244, 42, 0, Math.PI * 2);
    ctx.arc(176, 246, 44, 0, Math.PI * 2);
    ctx.fill();

    return trackTex(new THREE.CanvasTexture(c));
  }

  function createNameplateTexture(name, isPinned) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 68;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 68);

    const r = 22;
    ctx.beginPath();
    ctx.moveTo(8 + r, 8);
    ctx.arcTo(248, 8, 248, 60, r);
    ctx.arcTo(248, 60, 8, 60, r);
    ctx.arcTo(8, 60, 8, 8, r);
    ctx.arcTo(8, 8, 248, 8, r);
    ctx.closePath();
    ctx.fillStyle = 'rgba(20, 26, 36, 0.86)';
    ctx.fill();
    ctx.strokeStyle = isPinned ? '#f87171' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const short = SAP.util.firstName(name);
    ctx.fillText(short, 128, 35, 220);

    return trackTex(new THREE.CanvasTexture(c));
  }

  function createAvatarBadgeTexture(student) {
    const c = document.createElement('canvas');
    c.width = 192;
    c.height = 192;
    const ctx = c.getContext('2d');

    function drawInitials() {
      ctx.clearRect(0, 0, 192, 192);
      ctx.beginPath();
      ctx.arc(96, 96, 90, 0, Math.PI * 2);
      ctx.fillStyle = student.color || '#2563eb';
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 68px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(SAP.util.initials(student.name), 96, 100);
    }

    drawInitials();
    const tex = trackTex(new THREE.CanvasTexture(c));

    if (student.photo) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          ctx.clearRect(0, 0, 192, 192);
          ctx.save();
          ctx.beginPath();
          ctx.arc(96, 96, 88, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 8, 8, 176, 176);
          ctx.restore();
          ctx.beginPath();
          ctx.arc(96, 96, 88, 0, Math.PI * 2);
          ctx.lineWidth = 8;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          tex.needsUpdate = true;
        } catch (_) {
          drawInitials();
          tex.needsUpdate = true;
        }
      };
      img.src = student.photo;
    }

    return tex;
  }

  function addBox(parent, w, h, d, mat, x, y, z, castShadow, receiveShadow) {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = !!castShadow;
    mesh.receiveShadow = !!receiveShadow;
    parent.add(mesh);
    return mesh;
  }

  function buildAnalogClock(parent, x, y, z) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);

    const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 }));
    const faceMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));

    const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 28)), rimMat);
    body.rotation.x = Math.PI / 2;
    grp.add(body);

    const face = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.045, 28)), faceMat);
    face.rotation.x = Math.PI / 2;
    grp.add(face);

    const handMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    const hourPivot = new THREE.Group();
    hourPivot.position.z = 0.03;
    const hMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.11, 0.01)), handMat);
    hMesh.position.y = 0.045;
    hourPivot.add(hMesh);
    grp.add(hourPivot);

    const minPivot = new THREE.Group();
    minPivot.position.z = 0.036;
    const mMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.015, 0.16, 0.01)), handMat);
    mMesh.position.y = 0.07;
    minPivot.add(mMesh);
    grp.add(minPivot);

    parent.add(grp);
    clockHands = { hourPivot, minPivot };
    updateClockHands();
  }

  function updateClockHands() {
    if (!clockHands) return;
    const now = new Date();
    const mins = now.getMinutes();
    if (mins === lastClockMin) return;
    lastClockMin = mins;
    const hrs = (now.getHours() % 12) + mins / 60;
    clockHands.hourPivot.rotation.z = -(hrs / 12) * Math.PI * 2;
    clockHands.minPivot.rotation.z = -(mins / 60) * Math.PI * 2;
  }

  function buildPottedPlant(parent, x, y, z) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const potMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc26d47, roughness: 0.7 }));
    const leafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b8a4b, roughness: 0.65 }));

    const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.07, 0.14, 12)), potMat);
    pot.position.y = 0.07;
    grp.add(pot);

    for (let i = 0; i < 4; i++) {
      const leaf = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 10, 8)), leafMat);
      const a = (i / 4) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.05, 0.18 + (i % 2) * 0.04, Math.sin(a) * 0.05);
      leaf.scale.set(1, 0.75, 1);
      grp.add(leaf);
    }
    parent.add(grp);
  }

  function buildBookshelf(parent, x, y, z, rotY) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc9a374, roughness: 0.65 }));
    addBox(grp, 1.4, 1.25, 0.36, woodMat, 0, 0.625, 0, true, true);
    const bookColors = [0x3b82f6, 0xef4444, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x0ea5e9];
    for (let shelf = 0; shelf < 3; shelf++) {
      const sy = 0.25 + shelf * 0.36;
      for (let b = 0; b < 9; b++) {
        const bm = trackMat(new THREE.MeshStandardMaterial({ color: bookColors[(shelf * 5 + b) % bookColors.length], roughness: 0.6 }));
        const bh = 0.22 + ((b * 3) % 5) * 0.015;
        addBox(grp, 0.09, bh, 0.22, bm, -0.52 + b * 0.13, sy + bh / 2 - 0.08, 0.08, false, false);
      }
    }
    parent.add(grp);
  }

  function buildRoom(cls, theme) {
    const W = cls.room.widthM;
    const D = cls.room.depthM;
    const H = 3.15;
    const t = 0.14;

    // Endloser 120x120m Parkettboden bis zum warmen Horizont (kein grauer Boden!)
    const floorMat = trackMat(new THREE.MeshStandardMaterial({
      map: createParquetTexture(),
      roughness: 0.72,
      metalness: 0.02
    }));
    const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(120, 120)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    roomRoot.add(floor);

    // Dezente Messing-/Eichen-Bodenabschlussleiste um die Raumgrenze
    const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: theme.trim, roughness: 0.5, metalness: 0.15 }));
    const plinthH = 0.14;
    addBox(roomRoot, W + t * 2, plinthH, t, trimMat, 0, plinthH / 2, -D / 2 - t / 2, false, true);
    addBox(roomRoot, W + t * 2, plinthH, t, trimMat, 0, plinthH / 2,  D / 2 + t / 2, false, true);
    addBox(roomRoot, t, plinthH, D, trimMat, -W / 2 - t / 2, plinthH / 2, 0, false, true);
    addBox(roomRoot, t, plinthH, D, trimMat,  W / 2 + t / 2, plinthH / 2, 0, false, true);

    const wallTex = createWallTexture(theme);
    const wallMat = trackMat(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.86 }));

    // Hilfsfunktion: Cutaway-Wand anlegen
    function createWall(id, cx, cz, normalX, normalZ) {
      const upper = new THREE.Group();
      roomRoot.add(upper);
      cutawayWalls.push({
        id,
        center: new THREE.Vector3(cx, H * 0.5, cz),
        normal: new THREE.Vector3(normalX, 0, normalZ),
        upper
      });
      return upper;
    }

    // 1. NORDWAND (Tafelwand)
    const north = createWall('north', 0, -D / 2, 0, -1);
    addBox(north, W + t * 2, H - plinthH, t, wallMat, 0, plinthH + (H - plinthH) / 2, -D / 2 - t / 2, false, true);

    const boardW = Math.min(3.8, W * 0.44);
    const boardH = 1.32;
    const frameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa67c4e, roughness: 0.55 }));
    addBox(north, boardW + 0.14, boardH + 0.14, 0.06, frameMat, 0, 1.66, -D / 2 + 0.03, true, true);
    const boardFaceMat = trackMat(new THREE.MeshStandardMaterial({ map: createBoardTexture(cls.name), roughness: 0.78 }));
    const boardFace = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(boardW, boardH)), boardFaceMat);
    boardFace.position.set(0, 1.66, -D / 2 + 0.066);
    north.add(boardFace);
    // Kreideablage
    addBox(north, boardW + 0.14, 0.05, 0.12, frameMat, 0, 0.96, -D / 2 + 0.08, true, false);

    // Analoge Wanduhr über der Tafel
    buildAnalogClock(north, 0, 2.66, -D / 2 + 0.03);

    // Lernposter links & rechts
    if (W >= 6.8) {
      const p1 = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.75, 0.95)),
        trackMat(new THREE.MeshStandardMaterial({ map: createPosterTexture('ABC', '#2563eb', ['A B C D', 'E F G H', 'I J K L', 'M N O P']), roughness: 0.8 }))
      );
      p1.position.set(-W / 2 + 1.15, 1.78, -D / 2 + 0.02);
      north.add(p1);

      const p2 = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.75, 0.95)),
        trackMat(new THREE.MeshStandardMaterial({ map: createPosterTexture('1 · 2 · 3', '#16a34a', ['2 + 3 = 5', '4 × 5 = 20', '10 − 4 = 6', '12 ÷ 3 = 4']), roughness: 0.8 }))
      );
      p2.position.set(W / 2 - 1.15, 1.78, -D / 2 + 0.02);
      north.add(p2);
    }

    // 2. WESTWAND (Fensterwand mit Ausblick & Pflanzen)
    const west = createWall('west', -W / 2, 0, -1, 0);
    addBox(west, t, H - plinthH, D, wallMat, -W / 2 - t / 2, plinthH + (H - plinthH) / 2, 0, false, true);

    const winCount = D >= 6.4 ? 3 : 2;
    const winTex = createWindowTexture();
    const winGlassMat = trackMat(new THREE.MeshBasicMaterial({ map: winTex }));
    const whiteFrame = trackMat(new THREE.MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.45 }));
    const sillMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9c2a0, roughness: 0.6 }));

    for (let i = 0; i < winCount; i++) {
      const wz = -D / 2 + (D / (winCount + 1)) * (i + 1);
      const ww = 1.45;
      const wh = 1.38;
      const wy = 1.82;
      addBox(west, 0.07, wh + 0.14, ww + 0.14, whiteFrame, -W / 2 + 0.02, wy, wz, false, false);
      const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ww, wh)), winGlassMat);
      pane.rotation.y = Math.PI / 2;
      pane.position.set(-W / 2 + 0.06, wy, wz);
      west.add(pane);
      // Sprossenkreuz
      addBox(west, 0.03, wh, 0.04, whiteFrame, -W / 2 + 0.07, wy, wz, false, false);
      addBox(west, 0.03, 0.04, ww, whiteFrame, -W / 2 + 0.07, wy + 0.08, wz, false, false);
      // Fensterbank + Pflanze
      addBox(west, 0.22, 0.06, ww + 0.26, sillMat, -W / 2 + 0.1, wy - wh / 2 - 0.07, wz, true, true);
      if (i % 2 === 0) {
        buildPottedPlant(west, -W / 2 + 0.14, wy - wh / 2 - 0.04, wz + 0.35);
      }
      // Sonnenlicht-Fleck am Boden
      const sunSpot = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(1.5, 1.35)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xfff8dc, transparent: true, opacity: 0.14, depthWrite: false }))
      );
      sunSpot.rotation.x = -Math.PI / 2;
      sunSpot.position.set(-W / 2 + 1.35, 0.004, wz);
      roomRoot.add(sunSpot);
    }

    // 3. OSTWAND (Tür + Bücherregal)
    const east = createWall('east', W / 2, 0, 1, 0);
    addBox(east, t, H - plinthH, D, wallMat, W / 2 + t / 2, plinthH + (H - plinthH) / 2, 0, false, true);

    const doorZ = -D / 2 + 1.15;
    const doorWood = trackMat(new THREE.MeshStandardMaterial({ color: 0xb98d5c, roughness: 0.6 }));
    const doorFrame = trackMat(new THREE.MeshStandardMaterial({ color: 0x8f663b, roughness: 0.65 }));
    addBox(east, 0.08, 2.16, 1.04, doorFrame, W / 2 - 0.02, 1.08, doorZ, false, false);
    addBox(east, 0.06, 2.08, 0.92, doorWood, W / 2 - 0.04, 1.04, doorZ, false, false);
    const handleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.7, roughness: 0.25 }));
    addBox(east, 0.06, 0.04, 0.12, handleMat, W / 2 - 0.09, 1.02, doorZ + 0.34, false, false);

    buildBookshelf(east, W / 2 - 0.22, 0, D / 2 - 1.5, -Math.PI / 2);

    // 4. SÜDWAND (Rückwand mit Kork-Pinnwand)
    const south = createWall('south', 0, D / 2, 0, 1);
    addBox(south, W + t * 2, H - plinthH, t, wallMat, 0, plinthH + (H - plinthH) / 2, D / 2 + t / 2, false, true);

    const corkFrame = trackMat(new THREE.MeshStandardMaterial({ color: 0x9c7246, roughness: 0.6 }));
    const corkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc89a68, roughness: 0.92 }));
    addBox(south, 2.5, 1.25, 0.06, corkFrame, -0.6, 1.72, D / 2 - 0.03, false, false);
    addBox(south, 2.36, 1.12, 0.07, corkMat, -0.6, 1.72, D / 2 - 0.035, false, false);

    const noteColors = [0xfef08a, 0xfecdd3, 0xbfdbfe, 0xbbf7d0, 0xfde68a];
    for (let n = 0; n < 7; n++) {
      const nm = trackMat(new THREE.MeshStandardMaterial({ color: noteColors[n % noteColors.length], roughness: 0.85 }));
      const nx = -1.45 + (n % 4) * 0.56;
      const ny = 1.92 - Math.floor(n / 4) * 0.44;
      addBox(south, 0.32, 0.34, 0.02, nm, nx, ny, D / 2 - 0.075, false, false);
    }
    buildBookshelf(south, W / 2 - 1.35, 0, D / 2 - 0.22, Math.PI);
  }

  function buildTeacherDesk3D(cls) {
    const td = cls.teacherDesk;
    if (!td || !td.visible) return;
    const spec = SAP.DESK_SPECS.teacher;
    const W = cls.room.widthM;
    const D = cls.room.depthM;

    const grp = new THREE.Group();
    grp.position.set(td.x - W / 2, 0, td.y - D / 2);
    grp.rotation.y = -((td.rot || 0) * Math.PI) / 180;

    const deskWood = trackMat(new THREE.MeshStandardMaterial({ color: 0xb68655, roughness: 0.55 }));
    const darkWood = trackMat(new THREE.MeshStandardMaterial({ color: 0x8d6136, roughness: 0.65 }));
    const metal = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.4, roughness: 0.4 }));

    // Tischplatte & Blende
    addBox(grp, spec.widthM, 0.06, spec.depthM, deskWood, 0, 0.76, 0, true, true);
    addBox(grp, spec.widthM - 0.1, 0.52, 0.05, darkWood, 0, 0.48, spec.depthM / 2 - 0.05, true, true);
    // Seitenteile
    addBox(grp, 0.06, 0.73, spec.depthM - 0.08, darkWood, -spec.widthM / 2 + 0.06, 0.365, 0, true, true);
    addBox(grp, 0.06, 0.73, spec.depthM - 0.08, darkWood,  spec.widthM / 2 - 0.06, 0.365, 0, true, true);

    // Laptop
    const laptopMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.35 }));
    const screenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0c4a6e, emissiveIntensity: 0.35 }));
    addBox(grp, 0.36, 0.02, 0.24, laptopMat, -0.22, 0.8, 0.02, true, false);
    const lid = addBox(grp, 0.36, 0.23, 0.02, laptopMat, -0.22, 0.91, 0.13, true, false);
    lid.rotation.x = -0.18;
    const scr = addBox(grp, 0.32, 0.19, 0.01, screenMat, -0.22, 0.91, 0.118, false, false);
    scr.rotation.x = -0.18;

    // Bücherstapel & Tasse
    addBox(grp, 0.24, 0.04, 0.18, trackMat(new THREE.MeshStandardMaterial({ color: 0x2563eb })), 0.44, 0.81, -0.05, true, false);
    addBox(grp, 0.22, 0.035, 0.17, trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444 })), 0.43, 0.848, -0.04, true, false);
    const mug = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.038, 0.09, 14)), trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff })));
    mug.position.set(0.18, 0.835, -0.14);
    mug.castShadow = true;
    grp.add(mug);

    // Lehrerstuhl (hinter dem Tisch bei z = -0.52)
    const chairMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }));
    addBox(grp, 0.46, 0.06, 0.44, chairMat, 0, 0.48, -0.54, true, true);
    addBox(grp, 0.44, 0.48, 0.06, chairMat, 0, 0.74, -0.74, true, true);
    addBox(grp, 0.06, 0.46, 0.06, metal, 0, 0.23, -0.54, true, false);
    addBox(grp, 0.46, 0.04, 0.06, metal, 0, 0.04, -0.54, false, false);
    addBox(grp, 0.06, 0.04, 0.46, metal, 0, 0.04, -0.54, false, false);

    roomRoot.add(grp);
  }

  function buildStudentDesksAndAvatars(cls, theme) {
    const W = cls.room.widthM;
    const D = cls.room.depthM;
    const studentMap = {};
    cls.students.forEach(s => { studentMap[s.id] = s; });

    const topMat = trackMat(new THREE.MeshStandardMaterial({ color: theme.deskTop, roughness: 0.55 }));
    const edgeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2a988, roughness: 0.65 }));
    const legMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.45, roughness: 0.4 }));
    const chairMat = trackMat(new THREE.MeshStandardMaterial({ color: theme.chairSeat, roughness: 0.65 }));

    cls.desks.forEach((desk, dIdx) => {
      const spec = SAP.DESK_SPECS[desk.type] || SAP.DESK_SPECS.double;
      const grp = new THREE.Group();
      grp.position.set(desk.x - W / 2, 0, desk.y - D / 2);
      grp.rotation.y = -((desk.rot || 0) * Math.PI) / 180;

      // Tischplatte & 4 Beine
      addBox(grp, spec.widthM, 0.045, spec.depthM, topMat, 0, 0.72, 0, true, true);
      addBox(grp, spec.widthM - 0.06, 0.05, spec.depthM - 0.06, edgeMat, 0, 0.68, 0, false, false);
      const lx = spec.widthM / 2 - 0.07;
      const lz = spec.depthM / 2 - 0.07;
      [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]].forEach(([px, pz]) => {
        addBox(grp, 0.04, 0.7, 0.04, legMat, px, 0.35, pz, true, false);
      });

      const seatCount = desk.seats.length;
      const stepX = spec.widthM / seatCount;

      desk.seats.forEach((sid, sIdx) => {
        const sx = -spec.widthM / 2 + stepX * (sIdx + 0.5);
        const cz = spec.depthM / 2 + 0.16;

        // Schülerstuhl
        addBox(grp, 0.38, 0.04, 0.36, chairMat, sx, 0.44, cz, true, true);
        addBox(grp, 0.38, 0.36, 0.04, chairMat, sx, 0.64, cz + 0.16, true, true);
        [[-0.16, -0.14], [0.16, -0.14], [-0.16, 0.14], [0.16, 0.14]].forEach(([cx, czOff]) => {
          addBox(grp, 0.028, 0.44, 0.028, legMat, sx + cx, 0.22, cz + czOff, true, false);
        });

        const st = sid ? studentMap[sid] : null;
        if (!st) return;

        // 3D-Kinder-Avatar
        const avGrp = new THREE.Group();
        avGrp.position.set(sx, 0.46, cz - 0.02);

        const shirtMat = trackMat(new THREE.MeshStandardMaterial({ color: st.color || '#2563eb', roughness: 0.62 }));
        const torso = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.36, 14)), shirtMat);
        torso.position.y = 0.2;
        torso.castShadow = true;
        torso.userData.studentId = st.id;
        avGrp.add(torso);
        clickableMeshes.push(torso);

        // Kopf-Gruppe (dreht sich Richtung Lehrertisch oder Tafel)
        const headGrp = new THREE.Group();
        headGrp.position.y = 0.54;

        const headBall = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.155, 18, 16)),
          trackMat(new THREE.MeshStandardMaterial({ color: 0xf4d3b8, roughness: 0.7 }))
        );
        headBall.castShadow = true;
        headBall.userData.studentId = st.id;
        headGrp.add(headBall);
        clickableMeshes.push(headBall);

        // Foto- oder Initialen-Medaillon vorne & hinten am Kopf gut sichtbar
        const badgeTex = createAvatarBadgeTexture(st);
        const badgeMat = trackMat(new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true }));
        const frontBadge = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.165, 24)), badgeMat);
        frontBadge.position.set(0, 0, -0.158);
        frontBadge.rotation.y = Math.PI;
        frontBadge.userData.studentId = st.id;
        headGrp.add(frontBadge);
        clickableMeshes.push(frontBadge);

        const backBadge = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.155, 24)), badgeMat);
        backBadge.position.set(0, 0, 0.158);
        backBadge.userData.studentId = st.id;
        headGrp.add(backBadge);
        clickableMeshes.push(backBadge);

        avGrp.add(headGrp);

        // Namensschild mit echter Tiefenprüfung (depthTest: true!)
        const npTex = createNameplateTexture(st.name, st.pinned);
        const npMat = trackMat(new THREE.SpriteMaterial({
          map: npTex,
          transparent: true,
          depthTest: true,
          depthWrite: false
        }));
        const sprite = new THREE.Sprite(npMat);
        sprite.position.set(0, 0.88, 0);
        sprite.scale.set(0.68, 0.18, 1);
        avGrp.add(sprite);

        grp.add(avGrp);
        animatedAvatars.push({
          student: st,
          avGrp,
          headGrp,
          baseY: 0.46,
          phase: (dIdx * 2 + sIdx) * 0.9
        });
      });

      roomRoot.add(grp);
    });
  }

  function updateAvatarGaze() {
    const cls = SAP.store.getActiveClass();
    const W = cls.room.widthM;
    const D = cls.room.depthM;
    const gazeBoard = SAP.state.ui.gazeTarget === 'board' || !cls.teacherDesk || !cls.teacherDesk.visible;
    const targetWorld = gazeBoard
      ? new THREE.Vector3(0, 1.5, -D / 2)
      : new THREE.Vector3(cls.teacherDesk.x - W / 2, 1.45, cls.teacherDesk.y - D / 2);

    const headWorld = new THREE.Vector3();
    animatedAvatars.forEach(item => {
      item.headGrp.getWorldPosition(headWorld);
      const localTarget = item.avGrp.worldToLocal(targetWorld.clone());
      const dx = localTarget.x - item.headGrp.position.x;
      const dz = localTarget.z - item.headGrp.position.z;
      // Gesicht schaut lokal Richtung -Z
      const yaw = Math.atan2(-dx, -dz);
      item.headGrp.rotation.y = SAP.util.clamp(yaw, -1.15, 1.15);
    });
  }

  function updateCutawayWalls() {
    if (!camera || !cutawayWalls.length) return;
    const camPos = camera.position;
    cutawayWalls.forEach(w => {
      const toCamX = camPos.x - w.center.x;
      const toCamZ = camPos.z - w.center.z;
      const dot = toCamX * w.normal.x + toCamZ * w.normal.z;
      w.upper.visible = dot < -0.18;
    });
  }

  function applyCameraFromSpherical() {
    if (!camera || !camState.target) return;
    if (camState.mode === 'pov' && camState.povCamPos && camState.povLookAt) {
      camera.position.lerp(camState.povCamPos, 0.14);
      camState.target.lerp(camState.povLookAt, 0.14);
      camera.lookAt(camState.target);
      return;
    }

    if (camState.mode === 'orbit') {
      camState.theta += 0.0045;
      camState.goalTheta = camState.theta;
    }

    if (camState.lerpActive) {
      const k = 0.12;
      camState.theta += (camState.goalTheta - camState.theta) * k;
      camState.phi += (camState.goalPhi - camState.phi) * k;
      camState.radius += (camState.goalRadius - camState.radius) * k;
      camState.target.lerp(camState.goalTarget, k);
      if (
        Math.abs(camState.goalTheta - camState.theta) < 0.003 &&
        Math.abs(camState.goalPhi - camState.phi) < 0.003 &&
        Math.abs(camState.goalRadius - camState.radius) < 0.02 &&
        camState.target.distanceTo(camState.goalTarget) < 0.02
      ) {
        camState.lerpActive = false;
      }
    }

    camState.phi = SAP.util.clamp(camState.phi, 0.18, 1.48);
    camState.radius = SAP.util.clamp(camState.radius, 2.2, 26);

    const sinPhi = Math.sin(camState.phi);
    camera.position.set(
      camState.target.x + camState.radius * sinPhi * Math.sin(camState.theta),
      camState.target.y + camState.radius * Math.cos(camState.phi),
      camState.target.z + camState.radius * sinPhi * Math.cos(camState.theta)
    );
    camera.lookAt(camState.target);
  }

  function setCameraPreset(preset) {
    if (!camera) return;
    const cls = SAP.store.getActiveClass();
    const W = cls.room.widthM;
    const D = cls.room.depthM;
    camState.mode = preset;
    camState.povCamPos = null;
    camState.povLookAt = null;
    document.getElementById('pov-banner').classList.add('hidden');

    ['overview', 'teacher', 'back', 'orbit'].forEach(id => {
      const b = document.getElementById('btn-cam-' + id);
      if (b) b.classList.toggle('active', id === preset);
    });

    if (preset === 'overview' || preset === 'orbit') {
      // Exaktes Bounding-Box-Framing (~85% Fensterausnutzung)
      const diag = Math.hypot(W, D);
      const fovRad = (camera.fov * Math.PI) / 180;
      const fitDist = (diag * 0.56) / Math.tan(fovRad / 2);
      camState.goalTarget = new THREE.Vector3(0, 0.72, 0.1);
      camState.goalRadius = SAP.util.clamp(fitDist * 0.94, 7.2, 16.5);
      camState.goalPhi = 1.02;
      camState.goalTheta = preset === 'orbit' ? camState.theta : 0.46;
      camState.lerpActive = true;
    } else if (preset === 'teacher') {
      // Dynamischer 3D-Lehrerblick vom aktuellen Standort des Lehrertischs!
      const td = cls.teacherDesk && cls.teacherDesk.visible
        ? cls.teacherDesk
        : { x: W / 2, y: 1.0, rot: 0 };
      const tx = td.x - W / 2;
      const tz = td.y - D / 2;
      const rotRad = ((td.rot || 0) * Math.PI) / 180;
      // Blickrichtung bei rot=0 ist +Z (in die Klasse hinein)
      const fwdX = -Math.sin(rotRad);
      const fwdZ = Math.cos(rotRad);
      camState.mode = 'pov';
      camState.povCamPos = new THREE.Vector3(tx - fwdX * 0.55, 1.62, tz - fwdZ * 0.55);
      camState.povLookAt = new THREE.Vector3(tx + fwdX * 3.8, 0.92, tz + fwdZ * 3.8);
    } else if (preset === 'back') {
      camState.goalTarget = new THREE.Vector3(0, 1.1, -D * 0.15);
      camState.goalRadius = D * 0.86;
      camState.goalPhi = 1.24;
      camState.goalTheta = 0.0;
      camState.lerpActive = true;
    }
  }

  function enterStudentPov(studentId) {
    const item = animatedAvatars.find(a => a.student.id === studentId);
    if (!item) return;
    const cls = SAP.store.getActiveClass();
    const W = cls.room.widthM;
    const D = cls.room.depthM;

    const headWorld = new THREE.Vector3();
    item.headGrp.getWorldPosition(headWorld);

    const gazeBoard = SAP.state.ui.gazeTarget === 'board' || !cls.teacherDesk || !cls.teacherDesk.visible;
    const lookTarget = gazeBoard
      ? new THREE.Vector3(0, 1.55, -D / 2)
      : new THREE.Vector3(cls.teacherDesk.x - W / 2, 1.35, cls.teacherDesk.y - D / 2);

    const dir = lookTarget.clone().sub(headWorld).normalize();
    camState.mode = 'pov';
    camState.povCamPos = headWorld.clone().addScaledVector(dir, 0.24).add(new THREE.Vector3(0, 0.16, 0));
    camState.povLookAt = lookTarget;
    camState.povStudentName = item.student.name;

    ['overview', 'teacher', 'back', 'orbit'].forEach(id => {
      const b = document.getElementById('btn-cam-' + id);
      if (b) b.classList.remove('active');
    });

    document.getElementById('pov-banner-text').textContent = '👁 Sicht von ' + item.student.name;
    document.getElementById('pov-banner').classList.remove('hidden');
  }

  function bindPointerControls() {
    const dom = renderer.domElement;
    let dragging = false;
    let dragMode = 'orbit';
    let startX = 0, startY = 0;
    let lastX = 0, lastY = 0;
    let movedDist = 0;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    dom.addEventListener('contextmenu', e => e.preventDefault());

    dom.addEventListener('pointerdown', e => {
      dragging = true;
      dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
      movedDist = 0;
      try { dom.setPointerCapture(e.pointerId); } catch (_) {}
    });

    dom.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      movedDist += Math.hypot(dx, dy);

      if (movedDist > 4 && (camState.mode === 'orbit' || camState.mode === 'pov')) {
        // Zurück in freien Orbit-Modus bei manueller Bewegung
        const offset = camera.position.clone().sub(camState.target);
        camState.radius = offset.length();
        camState.theta = Math.atan2(offset.x, offset.z);
        camState.phi = Math.acos(SAP.util.clamp(offset.y / Math.max(0.01, camState.radius), -1, 1));
        camState.mode = 'free';
        camState.lerpActive = false;
        document.getElementById('pov-banner').classList.add('hidden');
        document.getElementById('btn-cam-orbit').classList.remove('active');
      }

      if (dragMode === 'orbit') {
        camState.lerpActive = false;
        camState.theta -= dx * 0.0068;
        camState.phi -= dy * 0.0068;
      } else {
        camState.lerpActive = false;
        const panScale = camState.radius * 0.0014;
        const right = new THREE.Vector3(Math.cos(camState.theta), 0, -Math.sin(camState.theta));
        const forward = new THREE.Vector3(-Math.sin(camState.theta), 0, -Math.cos(camState.theta));
        camState.target.addScaledVector(right, -dx * panScale);
        camState.target.addScaledVector(forward, dy * panScale);
      }
    });

    dom.addEventListener('pointerup', e => {
      try { dom.releasePointerCapture(e.pointerId); } catch (_) {}
      const wasClick = dragging && movedDist < 6 && e.button === 0;
      dragging = false;

      if (wasClick && clickableMeshes.length) {
        const rect = dom.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointerNdc, camera);
          const hits = raycaster.intersectObjects(clickableMeshes, false);
          if (hits.length && hits[0].object && hits[0].object.userData.studentId) {
            enterStudentPov(hits[0].object.userData.studentId);
          }
        }
      }
    });

    dom.addEventListener('wheel', e => {
      e.preventDefault();
      if (camState.mode === 'pov') {
        setCameraPreset('overview');
        return;
      }
      camState.lerpActive = false;
      camState.radius *= e.deltaY > 0 ? 1.08 : 0.92;
    }, { passive: false });
  }

  function handleResize() {
    if (!renderer || !camera || !container) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function animate(time) {
    if (!isActive || !renderer || !scene || !camera) return;
    animRaf = requestAnimationFrame(animate);

    const t = time * 0.0022;
    for (let i = 0; i < animatedAvatars.length; i++) {
      const a = animatedAvatars[i];
      a.avGrp.position.y = a.baseY + Math.sin(t + a.phase) * 0.012;
    }

    updateClockHands();
    applyCameraFromSpherical();
    updateCutawayWalls();
    renderer.render(scene, camera);
  }

  function rebuild() {
    if (!isAvailable || !scene) return;
    dispose3DResources();

    const cls = SAP.store.getActiveClass();
    const theme = THEMES[SAP.state.ui.theme3d] || THEMES.warm;

    scene.background = new THREE.Color(theme.sky);
    scene.fog = new THREE.Fog(theme.sky, 17, 54);

    roomRoot = new THREE.Group();
    scene.add(roomRoot);

    // Beleuchtung passend zum Theme
    const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, 0.85);
    roomRoot.add(hemi);

    const sun = new THREE.DirectionalLight(theme.sunColor, 0.78);
    sun.position.set(-8, 12, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 36;
    const sc = Math.max(cls.room.widthM, cls.room.depthM) * 0.9;
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    sun.shadow.bias = -0.0006;
    roomRoot.add(sun);

    const fill = new THREE.DirectionalLight(0xffffff, 0.25);
    fill.position.set(7, 6, -6);
    roomRoot.add(fill);

    buildRoom(cls, theme);
    buildTeacherDesk3D(cls);
    buildStudentDesksAndAvatars(cls, theme);
    updateAvatarGaze();
  }

  function takeSnapshot() {
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    try {
      const url = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = 'klassenraum_3d.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      SAP.app.toast('3D-Foto heruntergeladen', 'success');
    } catch (_) {
      SAP.app.toast('3D-Foto konnte nicht erstellt werden', 'error');
    }
  }

  function toggleFullscreen() {
    const view3d = document.getElementById('view-3d');
    const isNative = !!document.fullscreenElement;
    const isPseudo = view3d.classList.contains('is-pseudo-fullscreen');

    if (isNative) {
      try { document.exitFullscreen(); } catch (_) {}
      return;
    }
    if (isPseudo) {
      view3d.classList.remove('is-pseudo-fullscreen');
      setTimeout(handleResize, 60);
      return;
    }

    if (view3d.requestFullscreen) {
      try {
        const p = view3d.requestFullscreen();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            view3d.classList.add('is-pseudo-fullscreen');
            setTimeout(handleResize, 60);
          });
        }
      } catch (_) {
        view3d.classList.add('is-pseudo-fullscreen');
        setTimeout(handleResize, 60);
      }
    } else {
      view3d.classList.add('is-pseudo-fullscreen');
      setTimeout(handleResize, 60);
    }
  }

  function initThree() {
    if (isAvailable) return true;
    container = document.getElementById('three-container');
    if (typeof window.THREE === 'undefined') {
      document.getElementById('three-fallback').classList.remove('hidden');
      return false;
    }
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 140);
      camState.target = new THREE.Vector3(0, 0.72, 0.1);
      camState.goalTarget = camState.target.clone();

      bindPointerControls();

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          if (resizeRaf) cancelAnimationFrame(resizeRaf);
          resizeRaf = requestAnimationFrame(handleResize);
        });
        resizeObserver.observe(container);
      } else {
        window.addEventListener('resize', handleResize);
      }

      isAvailable = true;
      document.getElementById('three-fallback').classList.add('hidden');
      return true;
    } catch (_) {
      document.getElementById('three-fallback').classList.remove('hidden');
      return false;
    }
  }

  function init() {
    document.getElementById('btn-cam-overview').addEventListener('click', () => setCameraPreset('overview'));
    document.getElementById('btn-cam-teacher').addEventListener('click', () => setCameraPreset('teacher'));
    document.getElementById('btn-cam-back').addEventListener('click', () => setCameraPreset('back'));
    document.getElementById('btn-cam-orbit').addEventListener('click', () => setCameraPreset('orbit'));
    document.getElementById('btn-exit-pov').addEventListener('click', () => setCameraPreset('overview'));

    ['warm', 'sage', 'scandi'].forEach(t => {
      document.getElementById('btn-theme-' + t).addEventListener('click', () => {
        SAP.state.ui.theme3d = t;
        SAP.store.save();
        SAP.app.syncUiState();
        rebuild();
      });
    });

    document.getElementById('btn-gaze-toggle').addEventListener('click', () => {
      SAP.state.ui.gazeTarget = SAP.state.ui.gazeTarget === 'board' ? 'teacher' : 'board';
      SAP.store.save();
      SAP.app.syncUiState();
      updateAvatarGaze();
    });

    document.getElementById('btn-3d-snapshot').addEventListener('click', takeSnapshot);
    document.getElementById('btn-3d-fullscreen').addEventListener('click', toggleFullscreen);
  }

  function activate() {
    if (!initThree()) return;
    isActive = true;
    rebuild();
    handleResize();
    setCameraPreset('overview');
    if (animRaf) cancelAnimationFrame(animRaf);
    animRaf = requestAnimationFrame(animate);
  }

  function deactivate() {
    isActive = false;
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
  }

  SAP.scene3d = {
    init,
    activate,
    deactivate,
    rebuild,
    handleResize,
    setCameraPreset
  };
})();

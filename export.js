(function () {
  'use strict';

  const SAP = (window.SAP = window.SAP || {});

  function loadCorsImage(url) {
    return new Promise(resolve => {
      if (!url) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function renderA4Canvas() {
    const cls = SAP.store.getActiveClass();
    const W = 1754; // A4 Querformat 150 DPI
    const H = 1240;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Fotos vorladen
    const photoMap = {};
    await Promise.all(cls.students.map(async st => {
      if (st.photo) photoMap[st.id] = await loadCorsImage(st.photo);
    }));

    const studentMap = {};
    cls.students.forEach(s => { studentMap[s.id] = s; });

    // Weißer Papierhintergrund
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Kopfzeile
    const padX = 64;
    const headY = 56;
    ctx.fillStyle = '#1f242c';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Sitzplan · ' + cls.name, padX, headY);

    const isTeacherView = SAP.state.ui.perspective === 'back';
    const seatedCount = cls.desks.reduce((acc, d) => acc + d.seats.filter(Boolean).length, 0);
    const today = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

    ctx.fillStyle = '#64748b';
    ctx.font = '18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(
      'Ansicht: ' + (isTeacherView ? 'Lehrerblick' : 'Schülerblick') +
      '   |   Raum: ' + cls.room.widthM.toFixed(1).replace('.', ',') + ' × ' + cls.room.depthM.toFixed(1).replace('.', ',') + ' m' +
      '   |   Platziert: ' + seatedCount + '/' + cls.students.length,
      padX, headY + 28
    );

    ctx.textAlign = 'right';
    ctx.fillText('Stand: ' + today, W - padX, headY);

    // Trennlinie
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, 104);
    ctx.lineTo(W - padX, 104);
    ctx.stroke();

    // Raum-Box berechnen
    const boxTop = 128;
    const boxBottom = H - 70;
    const availW = W - padX * 2;
    const availH = boxBottom - boxTop;
    const scale = Math.min(availW / cls.room.widthM, availH / cls.room.depthM);
    const roomW = cls.room.widthM * scale;
    const roomH = cls.room.depthM * scale;
    const roomX = (W - roomW) / 2;
    const roomY = boxTop + (availH - roomH) / 2;

    // Raumfläche
    roundRect(ctx, roomX, roomY, roomW, roomH, 16);
    ctx.fillStyle = '#f8f5ee';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#c9bea9';
    ctx.stroke();

    function mapPt(mx, my) {
      if (isTeacherView) {
        return { x: roomX + (cls.room.widthM - mx) * scale, y: roomY + (cls.room.depthM - my) * scale };
      }
      return { x: roomX + mx * scale, y: roomY + my * scale };
    }

    // Tafel
    const boardW = Math.max(220, roomW * 0.42);
    const boardH = 30;
    const boardCenter = mapPt(cls.room.widthM / 2, 0.22);
    roundRect(ctx, boardCenter.x - boardW / 2, boardCenter.y - boardH / 2, boardW, boardH, 6);
    ctx.fillStyle = '#1b4734';
    ctx.fill();
    ctx.strokeStyle = '#b58d58';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAFEL · ' + cls.name, boardCenter.x, boardCenter.y);

    // Lehrertisch
    if (cls.teacherDesk && cls.teacherDesk.visible) {
      const td = cls.teacherDesk;
      const spec = SAP.DESK_SPECS.teacher;
      const pt = mapPt(td.x, td.y);
      const tw = spec.widthM * scale;
      const th = spec.depthM * scale;
      const rotRad = (((td.rot || 0) + (isTeacherView ? 180 : 0)) * Math.PI) / 180;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(rotRad);
      roundRect(ctx, -tw / 2, -th / 2, tw, th, 10);
      ctx.fillStyle = '#a37243';
      ctx.fill();
      ctx.strokeStyle = '#6f4824';
      ctx.lineWidth = 3;
      ctx.stroke();
      // Stuhl-Indikator
      roundRect(ctx, -tw * 0.16, -th / 2 - 14, tw * 0.32, 11, 5);
      ctx.fillStyle = '#334155';
      ctx.fill();
      ctx.rotate(-rotRad);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Lehrertisch', 0, 0);
      ctx.restore();
    }

    // Schülertische
    cls.desks.forEach(desk => {
      const spec = SAP.DESK_SPECS[desk.type] || SAP.DESK_SPECS.double;
      const pt = mapPt(desk.x, desk.y);
      const dw = spec.widthM * scale;
      const dh = spec.depthM * scale;
      const rotRad = (((desk.rot || 0) + (isTeacherView ? 180 : 0)) * Math.PI) / 180;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(rotRad);

      roundRect(ctx, -dw / 2, -dh / 2, dw, dh, 10);
      ctx.fillStyle = '#fffdf8';
      ctx.fill();
      ctx.strokeStyle = '#b4a388';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const seatCount = desk.seats.length;
      const slotW = (dw - 14) / seatCount;
      const slotH = dh - 14;

      desk.seats.forEach((sid, idx) => {
        const sx = -dw / 2 + 7 + idx * slotW;
        const sy = -dh / 2 + 7;
        const cx = sx + slotW / 2;
        const cy = sy + slotH / 2;

        // Stuhl
        roundRect(ctx, cx - 14, dh / 2 + 3, 28, 8, 4);
        ctx.fillStyle = '#8aa7c7';
        ctx.fill();

        // Platzbox
        roundRect(ctx, sx + 2, sy, slotW - 4, slotH, 6);
        ctx.fillStyle = sid ? '#ffffff' : '#f7f4ed';
        ctx.fill();
        ctx.strokeStyle = sid ? '#d6cbb9' : '#d9d1c2';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const st = sid ? studentMap[sid] : null;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-rotRad);

        if (st) {
          const r = Math.min(20, Math.max(12, slotH * 0.24));
          const avatarY = -10;
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, avatarY, r, 0, Math.PI * 2);
          ctx.closePath();
          ctx.fillStyle = st.color || '#2563eb';
          ctx.fill();

          const img = photoMap[st.id];
          if (img) {
            ctx.clip();
            try {
              ctx.drawImage(img, -r, avatarY - r, r * 2, r * 2);
            } catch (_) {
              ctx.fillStyle = '#fff';
              ctx.font = 'bold ' + Math.round(r * 0.85) + 'px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(SAP.util.initials(st.name), 0, avatarY + 1);
            }
          } else {
            ctx.fillStyle = '#fff';
            ctx.font = 'bold ' + Math.round(r * 0.85) + 'px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(SAP.util.initials(st.name), 0, avatarY + 1);
          }
          ctx.restore();

          ctx.fillStyle = '#1f242c';
          ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const label = (st.pinned ? '• ' : '') + SAP.util.firstName(st.name);
          ctx.fillText(label, 0, avatarY + r + 13, Math.max(48, slotW - 10));
        } else {
          ctx.fillStyle = '#a89f91';
          ctx.font = '12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Frei', 0, 0);
        }

        ctx.restore();
      });

      ctx.restore();
    });

    // Fußzeile
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Erstellt mit Sitzplatz Atelier Pro', padX, H - 26);

    return canvas;
  }

  function safeToDataURL(canvas, mime, quality) {
    try {
      return canvas.toDataURL(mime, quality);
    } catch (_) {
      return null;
    }
  }

  // Abhängigkeitsfreier Pure-JS-PDF-Generator (A4 Querformat 842 x 595 pt)
  function buildSinglePagePdfFromJpeg(jpegDataUrl, imgW, imgH) {
    const b64 = jpegDataUrl.split(',')[1];
    const binStr = atob(b64);
    const jpegBytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) jpegBytes[i] = binStr.charCodeAt(i);

    const enc = new TextEncoder();
    const parts = [];
    const offsets = [0];
    let length = 0;

    function pushStr(s) {
      const b = enc.encode(s);
      parts.push(b);
      length += b.length;
    }
    function pushBytes(b) {
      parts.push(b);
      length += b.length;
    }

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    offsets.push(length);
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets.push(length);
    pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    offsets.push(length);
    pushStr('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');

    offsets.push(length);
    pushStr('4 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + imgW + ' /Height ' + imgH + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpegBytes.length + ' >>\nstream\n');
    pushBytes(jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const content = 'q\n842 0 0 595 0 0 cm\n/Im0 Do\nQ\n';
    offsets.push(length);
    pushStr('5 0 obj\n<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream\nendobj\n');

    const xrefPos = length;
    pushStr('xref\n0 6\n0000000000 65535 f \n');
    for (let i = 1; i <= 5; i++) {
      pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    }
    pushStr('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF');

    return new Blob(parts, { type: 'application/pdf' });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function slug(name) {
    return (name || 'sitzplan').toLowerCase().replace(/[^a-z0-9äöüß]+/gi, '_').replace(/^_|_$/g, '');
  }

  SAP.exporter = {
    async exportPNG() {
      const cls = SAP.store.getActiveClass();
      const canvas = await renderA4Canvas();
      const url = safeToDataURL(canvas, 'image/png');
      if (!url) {
        SAP.app.toast('PNG-Export wegen Bild-Sicherheitsrichtlinie fehlgeschlagen', 'error');
        return;
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sitzplan_' + slug(cls.name) + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      SAP.app.toast('A4-PNG heruntergeladen', 'success');
    },

    async exportPDF() {
      const cls = SAP.store.getActiveClass();
      const canvas = await renderA4Canvas();
      const jpg = safeToDataURL(canvas, 'image/jpeg', 0.92);
      if (!jpg) {
        SAP.app.toast('PDF-Export wegen Bild-Sicherheitsrichtlinie fehlgeschlagen', 'error');
        return;
      }
      const blob = buildSinglePagePdfFromJpeg(jpg, canvas.width, canvas.height);
      downloadBlob(blob, 'sitzplan_' + slug(cls.name) + '.pdf');
      SAP.app.toast('A4-PDF heruntergeladen', 'success');
    },

    async printDirect() {
      const canvas = await renderA4Canvas();
      const url = safeToDataURL(canvas, 'image/png');
      if (!url) {
        SAP.app.toast('Druckvorschau konnte nicht erzeugt werden', 'error');
        return;
      }
      const win = window.open('', '_blank', 'width=1050,height=760');
      if (!win) {
        SAP.app.toast('Pop-up blockiert – bitte PDF herunterladen', 'warn');
        return;
      }
      win.document.write(
        '<!DOCTYPE html><html><head><title>Sitzplan drucken</title>' +
        '<style>@page{size:A4 landscape;margin:0}html,body{margin:0;padding:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#fff}img{max-width:100%;max-height:100%;object-fit:contain}</style>' +
        '</head><body><img src="' + url + '" onload="window.print();"/></body></html>'
      );
      win.document.close();
    }
  };
})();

/* ---- Sellos del club, visto por sala (script 016) ----
   Se escanea la tarjeta del socio (o se teclean su número y los 6 dígitos): queda sellada la visita de
   hoy y aparecen las ventajas que hay que entregar. La base de datos comprueba cada permiso. */
const SE = { r: null, cam: null, leyendo: false, ocupado: false, msg: '' };
const puedeSellar = () => nivel !== 'view';
const errSe = (e) => (/does not exist|schema cache|PGRST202|42883/i.test(((e && e.message) || '') + ((e && e.code) || '')) ? 'Falta instalar el script 016 en la base de datos.' : errTxt(e));
function pararLector() {
  if (SE.cam) SE.cam.getTracks().forEach((t) => t.stop());
  SE.cam = null;
  SE.leyendo = false;
}
function socioHTML() {
  const r = SE.r;
  return (
    '<section class="card se-res"><span class="rotulo">Socio ' + String(r.numero).padStart(6, '0') + '</span><span class="cifra">' + esc(r.nombre) + '</span>' +
    '<span class="est ' + (!r.hoy ? 'aviso">Sin sello hoy' : r.nuevo === false ? 'aviso">Ya tenía el sello de hoy' : 'ok">Visita sellada') + '</span>' +
    '<ol class="se-sellos" aria-label="' + r.progreso + ' de 8 sellos">' + [1, 2, 3, 4, 5, 6, 7, 8].map((n) => '<li' + (n <= r.progreso ? ' class="si"' : '') + '>' + (n <= r.progreso ? '✓' : n) + '</li>').join('') + '</ol>' +
    '<span class="hint">' + r.visitas + (r.visitas === 1 ? ' visita en total' : ' visitas en total') + '</span></section>' +
    (r.premios.length
      ? '<section class="card"><h3>Por entregar</h3><ul class="fich-lista">' + r.premios.map((p) => '<li><span><b>' + esc(p.texto) + '</b></span><button type="button" class="btn small oro" data-se="canje" data-t="' + esc(p.tipo) + '"' + (r.hoy ? '' : ' disabled') + '>Entregar</button></li>').join('') + '</ul></section>'
      : '') +
    '<p class="hint" id="se-msg" role="status">' + esc(SE.msg) + '</p>' +
    '<button type="button" class="btn primary grande" data-se="otro">Siguiente socio</button>' +
    (r.hoy ? '<button type="button" class="link" data-se="deshacer">Quitar el sello de hoy (error)</button>' : '')
  );
}
function sellosHTML() {
  if (SE.r) return socioHTML();
  if (SE.leyendo)
    return (
      '<h3 style="text-align:center">Apunta a la tarjeta del socio</h3><div class="fich-cam"><video id="se-video" playsinline muted></video></div>' +
      '<p class="hint" id="se-msg" role="status">' + esc(SE.msg || 'Abriendo la cámara…') + '</p><button type="button" class="btn" data-se="cancelar">Cancelar</button>'
    );
  return (
    '<button type="button" class="btn oro grande" data-se="escanear">Escanear tarjeta</button>' +
    '<form id="se-form" class="card col" novalidate><h3>¿No lee el código?</h3>' +
    '<label>Número de socio<input id="se-num" type="text" inputmode="numeric" maxlength="9" autocomplete="off" placeholder="000127"></label>' +
    '<label>Código de 6 números de su tarjeta<input id="se-cod" class="fich-cod" type="text" inputmode="numeric" maxlength="7" autocomplete="off" placeholder="000000"></label>' +
    '<button class="btn primary" type="submit">Sellar visita</button></form>' +
    '<p class="hint" id="se-msg" role="status">' + esc(SE.msg) + '</p><p class="hint">Un sello por socio y día. Pide la tarjeta al traer la cuenta.</p>'
  );
}
function pintaSellos() {
  if (pant === 'sellos') ponPantalla('sellos', sellosHTML());
}
function vSellos() {
  if (!hayFichaje()) return ponPantalla('sellos', '<section class="card estado"><strong>Los sellos necesitan usuario e internet</strong><span>Entra con tu cuenta del restaurante.</span></section>');
  if (!puedeSellar()) return ponPantalla('sellos', '<section class="card estado"><strong>Tu acceso es de solo consulta</strong></section>');
  if (SE.leyendo && $('se-video')) return;
  pintaSellos();
}
const diSe = (t) => {
  SE.msg = t;
  if ($('se-msg')) $('se-msg').textContent = t;
};
async function llamaSello(nombre, datos) {
  if (SE.ocupado) return null;
  SE.ocupado = true;
  try {
    const q = await sb.rpc(nombre, Object.assign({ p_rid: rid }, datos));
    if (q.error) throw q.error;
    return q.data;
  } catch (e) {
    diSe(esRed(e) ? 'Sin conexión: no se ha guardado. Inténtalo de nuevo.' : errSe(e));
    return null;
  } finally {
    SE.ocupado = false;
  }
}
async function sellar(numero, codigo) {
  diSe('Sellando…');
  const r = await llamaSello('club_sellar', { p_numero: numero, p_codigo: codigo });
  if (!r) return false;
  if (!r.ok) {
    diSe(r.error);
    return false;
  }
  pararLector();
  SE.r = r;
  SE.msg = '';
  if (navigator.vibrate) navigator.vibrate(120);
  pintaSellos();
  window.scrollTo(0, 0);
  return true;
}
async function leerTarjeta() {
  SE.leyendo = true;
  SE.msg = '';
  pintaSellos();
  try {
    const cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    const v = $('se-video');
    if (!v || !SE.leyendo) return cam.getTracks().forEach((t) => t.stop());
    SE.cam = cam;
    v.srcObject = cam;
    await v.play();
    let lector = null;
    if ('BarcodeDetector' in window) {
      try {
        lector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch (e) {}
    }
    if (!lector) await cargarLib('jsqr.js?v=40', 'jsQR');
    const lienzo = document.createElement('canvas'),
      cx = lienzo.getContext('2d', { willReadFrequently: true });
    let ultimo = '';
    diSe('Buscando el código…');
    const mira = async () => {
      if (!v.isConnected || !SE.leyendo) return pararLector();
      let texto = '';
      try {
        if (v.videoWidth) {
          if (lector) {
            const r = await lector.detect(v);
            texto = r.length ? r[0].rawValue : '';
          } else {
            const e = Math.min(1, 640 / v.videoWidth);
            lienzo.width = Math.round(v.videoWidth * e);
            lienzo.height = Math.round(v.videoHeight * e);
            cx.drawImage(v, 0, 0, lienzo.width, lienzo.height);
            const r = window.jsQR(cx.getImageData(0, 0, lienzo.width, lienzo.height).data, lienzo.width, lienzo.height);
            texto = r ? r.data : '';
          }
        }
      } catch (e) {
        lector = null;
        await cargarLib('jsqr.js?v=40', 'jsQR').catch(() => {});
      }
      /* Un código rechazado no se vuelve a mandar: se espera a que la tarjeta lo cambie */
      if (/^BBCS1\./.test(texto) && texto !== ultimo) {
        ultimo = texto;
        if (await sellar(null, texto)) return;
      }
      setTimeout(mira, 250);
    };
    mira();
  } catch (e) {
    pararLector();
    SE.msg = 'No hay acceso a la cámara. Escribe el número y el código del socio.';
    pintaSellos();
  }
}
$('vista').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-se]');
  if (!b || pant !== 'sellos') return;
  const a = b.dataset.se;
  if (a === 'escanear') leerTarjeta();
  else if (a === 'cancelar' || a === 'otro') {
    pararLector();
    SE.r = null;
    SE.msg = '';
    pintaSellos();
  } else if ((a === 'canje' || a === 'deshacer') && SE.r) {
    if (a === 'deshacer' && !confirmar(b, '¿Quitar el sello de hoy?')) return;
    const r = await llamaSello(a === 'canje' ? 'club_canjear' : 'club_deshacer', Object.assign({ p_numero: SE.r.numero }, a === 'canje' ? { p_tipo: b.dataset.t } : {}));
    if (!r) return;
    if (!r.ok) return diSe(r.error);
    SE.r = Object.assign(r, { nuevo: SE.r.nuevo });
    SE.msg = a === 'canje' ? '✓ Ventaja entregada.' : 'Sello de hoy quitado.';
    pintaSellos();
  }
});
$('vista').addEventListener('submit', (e) => {
  if (e.target.id !== 'se-form') return;
  e.preventDefault();
  const n = Number($('se-num').value.replace(/\D/g, '')),
    c = $('se-cod').value.replace(/\D/g, '');
  if (!n || c.length !== 6) return diSe('Pon el número de socio y los 6 números de su código.');
  document.activeElement.blur();
  sellar(n, c);
});
/* Al salir de la pantalla se apaga la cámara y no se queda el socio anterior a la vista */
window.addEventListener('hashchange', () => {
  if (location.hash === '#inicio-sellos') return;
  pararLector();
  SE.r = null;
  SE.msg = '';
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && SE.leyendo) {
    pararLector();
    pintaSellos();
  }
});

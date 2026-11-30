/* ---- Cola de albaranes ----
   Se suben muchos de una vez (cada archivo es un albarán), se leen solos de dos en dos y se revisan
   uno detrás de otro. La cola se guarda en este móvil: si se cierra la app, sigue al volver a abrirla. */
let cola = [],
  colaDe = null;
const COLA_A_LA_VEZ = 2;
const claveCola = () => 'cola.alb.' + (rid || 'local');
function guardaCola() {
  if (colaDe === null) return;
  idb.set(
    claveCola(),
    cola.map((x) => ({ id: x.id, files: x.files, zona: x.zona, creada: x.creada, d: x.d, fuente: x.fuente, revision: x.revision, msg: x.msg, estado: x.estado === 'leyendo' ? 'espera' : x.estado })),
  );
}
async function cargarCola() {
  const de = rid || 'local';
  if (colaDe === de) return;
  colaDe = de;
  const g = (await idb.get(claveCola())) || [];
  /* Lo que se haya añadido mientras se leía lo guardado se conserva */
  cola = g.filter((x) => !cola.some((y) => y.id === x.id)).concat(cola);
  pintaCola();
  seguirCola();
}
/* La zona de un albarán de la cola: la elegida al subirlo o, ya leído, la del proveedor */
const zonaDeCola = (x) => x.zona || (x.d ? zonaProveedor(x.d.proveedor) : '');
const colaVista = () => cola.filter((x) => !zonaDeCola(x) || verZona(zonaDeCola(x)));
/* Cada archivo es un albarán */
function ponerEnCola(files) {
  const zona = miArea() !== 'todas' ? miArea() : area === 'barra' || area === 'sala' ? area : '';
  files.forEach((f, k) =>
    cola.push({ id: 'q' + Date.now().toString(36) + k + Math.random().toString(36).slice(2, 6), files: [f], zona: zona, creada: Date.now(), estado: 'espera' }),
  );
  guardaCola();
  pintaCola();
  seguirCola();
}
async function subirACola() {
  if (!sAPI) return toast('La lectura de albaranes necesita la IA activada.');
  await cargarCola();
  const fs = await elegirArchivos('image/*,.pdf', true);
  if (!fs.length) return;
  ponerEnCola(fs);
  toast(fs.length === 1 ? '1 albarán en la cola' : fs.length + ' albaranes en la cola');
}
function seguirCola() {
  if (!sAPI) return;
  let libres = COLA_A_LA_VEZ - cola.filter((x) => x.estado === 'leyendo').length;
  cola
    .filter((x) => x.estado === 'espera' && !(x.noAntes > Date.now()))
    .forEach((x) => {
      if (libres-- > 0) leerDeCola(x);
    });
}
async function leerDeCola(x) {
  x.estado = 'leyendo';
  x.desde = Date.now();
  const vivo = () => cola.indexOf(x) >= 0;
  pintaCola();
  try {
    const f = await prepararLectura(x.files);
    const d = await leerAlbaran(f.pr, f.imgs, {}, vivo);
    if (!vivo()) return;
    x.d = d;
    x.fuente = f;
    x.estado = 'lista';
    x.msg = '';
    if (pant !== 'compras' || escaneo) toast('Albarán listo para revisar' + (d.proveedor ? ': ' + d.proveedor : ''));
  } catch (e) {
    if (!vivo()) return;
    /* Sin conexión, o demasiadas consultas seguidas: se espera y se vuelve a intentar solo */
    const luego = e && (e.code === 'red' || e.code === 'rate_limited') && (x.intentos = (x.intentos || 0) + 1) <= 3;
    x.estado = luego ? 'espera' : 'error';
    x.msg = errIA(e);
    if (luego) {
      x.noAntes = Date.now() + 60000;
      setTimeout(seguirCola, 61000);
    }
  } finally {
    guardaCola();
    pintaCola();
    seguirCola();
  }
}
function quitarDeCola(id) {
  cola = cola.filter((x) => x.id !== id);
  guardaCola();
  pintaCola();
  seguirCola();
}
/* Abre la revisión de un albarán de la cola. La pantalla se monta ahora, no al leerlo: así lleva
   lo aprendido de los que se han revisado antes en la misma tanda */
function revisarCola(id) {
  const x = cola.find((y) => y.id === id);
  if (!x || x.estado !== 'lista') return;
  const r = x.revision || montarRevision(x.d, x.files, x.fuente, x.zona);
  r.cola = x.id;
  r.guardando = false;
  escaneo = r;
  if (pant !== 'compras') location.hash = '#almacen-compras';
  else vCompras();
  scrollTo(0, 0);
}
const siguienteDeCola = () => colaVista().find((x) => x.estado === 'lista');
/* Al guardar uno se pasa solo al siguiente que esté leído */
function trasGuardarCola(id) {
  quitarDeCola(id);
  const s = siguienteDeCola();
  if (s) revisarCola(s.id);
}
/* «Dejar para luego»: vuelve a la cola con lo que se haya corregido */
function dejarParaLuego() {
  const x = escaneo && cola.find((y) => y.id === escaneo.cola);
  if (x) {
    x.revision = escaneo;
    /* Al final de la fila, para seguir con los demás */
    cola = cola.filter((y) => y !== x).concat(x);
    guardaCola();
  }
  escaneo = null;
  vCompras();
}
function estadoCola(x) {
  if (x.estado === 'leyendo') return 'Leyendo… <b data-cola-seg="' + x.id + '">' + Math.round((Date.now() - x.desde) / 1000) + ' s</b>';
  if (x.estado === 'error') return '<span style="color:var(--crit)">' + esc(x.msg || 'No se pudo leer') + '</span>';
  if (x.estado === 'espera') return x.msg ? 'En espera: se volverá a intentar' : 'En espera';
  const d = x.d || {},
    n = Array.isArray(d.lineas) ? d.lineas.length : 0;
  return (
    '<b style="color:var(--ok)">Listo para revisar</b> · ' + n + (n === 1 ? ' línea' : ' líneas') + (Number(d.base_imponible) ? ' · ' + fEur.format(Number(d.base_imponible)) : '') +
    (desvio(d) > 0.03 ? ' · revisa las cuentas' : '') + (x.revision ? ' · empezado' : '')
  );
}
function colaHTML() {
  const l = colaVista();
  if (!l.length) return '';
  const listos = l.filter((x) => x.estado === 'lista').length,
    boton = (act, txt, id, cls) => '<button class="btn small' + (cls ? ' ' + cls : '') + '" type="button" data-act="' + act + '"' + (id ? ' data-id="' + id + '"' : '') + '>' + txt + '</button>';
  return (
    '<section class="card cola"><div class="acciones" style="justify-content:space-between"><h3>Albaranes en cola (' + l.length + ')</h3>' +
    (listos ? boton('cola-todos', 'Revisar todos (' + listos + ')', '', 'primary') : '') +
    '</div><p class="hint">Se leen solos y se quedan en este móvil hasta que los revises.</p><div class="rows">' +
    l
      .map((x, k) => {
        const titulo = (x.revision && x.revision.proveedor) || (x.d && x.d.proveedor) || x.files[0].name || 'Albarán ' + (k + 1);
        return (
          '<div class="row cola-f"><span class="n"><b>' + esc(titulo) + '</b><span>' + estadoCola(x) + '</span></span><span class="d">' +
          (x.estado === 'lista' ? boton('cola-revisar', 'Revisar', x.id) : '') +
          (x.estado === 'error' ? boton('cola-reintentar', 'Reintentar', x.id) : '') +
          boton('cola-quitar', 'Quitar', x.id) +
          '</span></div>'
        );
      })
      .join('') +
    '</div></section>'
  );
}
function pintaCola() {
  const el = $('cola-w');
  if (el) el.innerHTML = colaHTML();
}
V.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act^="cola-"]');
  if (!b || b.hidden) return;
  const a = b.dataset.act,
    id = b.dataset.id;
  if (a === 'cola-subir') subirACola();
  else if (a === 'cola-todos') {
    const s = siguienteDeCola();
    if (s) revisarCola(s.id);
  } else if (a === 'cola-revisar') revisarCola(id);
  else if (a === 'cola-reintentar') {
    const x = cola.find((y) => y.id === id);
    if (x) Object.assign(x, { estado: 'espera', msg: '', intentos: 0, noAntes: 0 });
    pintaCola();
    seguirCola();
  } else if (a === 'cola-quitar') {
    if (confirmar(b, '¿Quitar?')) quitarDeCola(id);
  }
});
/* Los segundos de los que se están leyendo; y, al entrar o cambiar de restaurante, la cola guardada */
setInterval(() => {
  cola.forEach((x) => {
    if (x.estado !== 'leyendo') return;
    const el = document.querySelector('[data-cola-seg="' + x.id + '"]');
    if (el) el.textContent = Math.round((Date.now() - x.desde) / 1000) + ' s';
  });
  if (listo() && colaDe !== (rid || 'local')) cargarCola();
  /* Si la IA o la conexión llegan después, se sigue leyendo */
  else if (cola.some((x) => x.estado === 'espera' && !(x.noAntes > Date.now()))) seguirCola();
}, 1000);
window.addEventListener('online', () => setTimeout(() => {
  cola.forEach((x) => x.estado === 'espera' && (x.noAntes = 0));
  seguirCola();
}, 2000));

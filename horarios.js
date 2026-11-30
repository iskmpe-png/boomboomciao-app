/* ---- Horarios (usuario maestro) ----
   Una semana a la vista: cada persona con sus siete días. Se toca un día para cambiarlo, o se sube la
   hoja (foto, PDF o Excel) y la IA propone las horas para revisarlas antes de guardar.
   Lo guardado aquí es lo que cada persona ve al fichar (tabla jornadas_plan, scripts 010 y 015). */
const HO = {
  sem: '',
  plan: null,
  de: '',
  leido: 0,
  edita: null,
  lectura: null,
  leyendo: '',
  mensaje: '',
};
const DIA_LETRA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DIA_LARGO = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const semHor = () => HO.sem || (HO.sem = lunesDe(diaMad()));
const diasSem = (lun) => [0, 1, 2, 3, 4, 5, 6].map((n) => sumaDias(lun, n));
const horaCorta = (h) => (h.slice(3, 5) === '00' ? h.slice(0, 2) : h.slice(0, 5));
const turnosDe = (u, f) => (HO.plan || []).filter((p) => p.user_id === u && p.fecha === f);
const errPlan = (e) => (/plan_fijar|PGRST202|42883/i.test(((e && e.message) || '') + ((e && e.code) || '')) ? 'Falta instalar el script 015 en la base de datos.' : errFi(e));

/* «9», «9:30», «24:00» → «HH:MM», o '' si no es una hora */
function horaLimpia(v) {
  const m = String(v == null ? '' : v).trim().match(/^(\d{1,2})(?:[:.h](\d{2}))?h?$/);
  if (!m) return '';
  const h = Number(m[1]) % 24,
    min = Number(m[2] || 0);
  return Number(m[1]) > 24 || min > 59 ? '' : pad(h) + ':' + pad(min);
}

/* ======== Lectura y guardado ======== */
async function leerSemana(lun) {
  const l = await leerPlan(sumaDias(lun, -7), sumaDias(lun, 6));
  HO.plan = l;
  HO.de = lun;
  HO.leido = Date.now();
}
/* Sustituye de una vez los turnos de esos huecos (persona y día) por los nuevos */
async function fijarPlan(huecos, filas) {
  for (let i = 0; i < huecos.length; i += 200) {
    const h = huecos.slice(i, i + 200),
      claves = new Set(h.map((x) => x.u + x.f));
    const r = await sb.rpc('plan_fijar', { p_rid: rid, p_huecos: h, p_filas: filas.filter((x) => claves.has(x.u + x.f)) });
    if (r.error) throw r.error;
  }
  HO.leido = 0;
  FI.leido = 0;
  FI.datos = null;
}

/* ======== Pantalla ======== */
/* Los horarios que más se usan, para ponerlos de un toque */
function atajos() {
  const n = {};
  (HO.plan || []).forEach((p) => {
    const k = p.inicio.slice(0, 5) + '-' + p.fin.slice(0, 5);
    n[k] = (n[k] || 0) + 1;
  });
  const usados = Object.keys(n).sort((a, z) => n[z] - n[a]);
  return [...new Set(usados.concat(['10:00-16:00', '16:00-00:00', '12:00-20:00']))].slice(0, 4);
}
function editorDiaHTML(m) {
  const e = HO.edita,
    dias = diasSem(semHor()),
    tramo = (k) =>
      '<div class="ho-tramo"><label>Entrada<input type="time" data-ho-t="' + k + '" data-c="0" value="' + esc((e.tramos[k] || [])[0] || '') + '"></label><label>Salida<input type="time" data-ho-t="' + k + '" data-c="1" value="' + esc((e.tramos[k] || [])[1] || '') + '"></label></div>';
  return (
    '<div class="ho-edit"><h4>' + esc(m.nombre) + ' · ' + DIA_LARGO[e.dia] + ' ' + Number(dias[e.dia].slice(8)) + '</h4>' +
    '<div class="ho-atajos">' +
    atajos().map((a) => '<button type="button" class="chipg" data-ho="atajo" data-v="' + a + '">' + a.replace('-', '–') + '</button>').join('') +
    '<button type="button" class="chipg" data-ho="libre">Libre</button></div>' +
    tramo(0) +
    (e.partido ? tramo(1) : '<button type="button" class="link" data-ho="partido">＋ Turno partido</button>') +
    '<div class="seg" role="radiogroup" aria-label="Dónde trabaja"><button type="button" data-ho="modo" data-v="presencial" aria-pressed="' + (e.modo === 'presencial') + '">En el local (ficha con QR)</button><button type="button" data-ho="modo" data-v="distancia" aria-pressed="' + (e.modo === 'distancia') + '">Teletrabajo</button></div>' +
    '<span class="lbl">Aplicar a estos días</span><div class="ho-repite">' +
    DIA_LETRA.map((l, i) => '<button type="button" data-ho="repite" data-d="' + i + '" aria-pressed="' + e.dias.includes(i) + '" aria-label="' + DIA_LARGO[i] + '">' + l + '</button>').join('') +
    '</div><div class="acciones"><button type="button" class="btn primary" data-ho="guardar">Guardar</button><button type="button" class="link" data-ho="cerrar">Cancelar</button></div><span class="hint" id="ho-msg" role="status"></span></div>'
  );
}
function personaHTML(m) {
  const dias = diasSem(semHor()),
    total = dias.reduce((a, f) => a + turnosDe(m.user_id, f).reduce((b, p) => b + minPlan(p), 0), 0),
    abierta = HO.edita && HO.edita.u === m.user_id;
  return (
    '<li class="ho-p"><div class="ho-cab"><b>' + esc(m.nombre) + '</b><span class="hint">' + (total ? hm(total) : 'Sin horario') + '</span></div><div class="ho-dias">' +
    dias
      .map((f, i) => {
        const t = turnosDe(m.user_id, f),
          dist = t.some((p) => p.modo === 'distancia'),
          texto = t.length ? t.map((p) => horaCorta(p.inicio) + '<br>' + horaCorta(p.fin)).join('<br>') : '—';
        return (
          '<button type="button" class="ho-d' + (t.length ? ' con' : '') + (dist ? ' dist' : '') + '" data-ho="dia" data-u="' + esc(m.user_id) + '" data-d="' + i + '" aria-pressed="' + !!(abierta && HO.edita.dia === i) + '" aria-label="' + esc(m.nombre) + ', ' + DIA_LARGO[i] + ': ' + (t.length ? t.map(tramoTxt).join(' y ') + (dist ? ', teletrabajo' : '') : 'libre') + '"><small>' + DIA_LETRA[i] + ' ' + Number(f.slice(8)) + '</small><span>' + texto + '</span></button>'
        );
      })
      .join('') +
    '</div>' + (abierta ? editorDiaHTML(m) : '') + '</li>'
  );
}
function lecturaHTML() {
  const L = HO.lectura,
    ops = (sel) => '<option value="">No pasar</option>' + miembros.map((m) => '<option value="' + esc(m.user_id) + '"' + (m.user_id === sel ? ' selected' : '') + '>' + esc(m.nombre) + '</option>').join(''),
    n = L.personas.filter((p) => p.u).length;
  return (
    '<section class="card col"><h3>Revisa antes de guardar</h3><p class="hint">Leído de «' + esc(L.nombre) + '». Semana del ' + esc(fRango(L.sem)) + '. La IA puede equivocarse: compara con la hoja.</p>' +
    '<div class="acciones"><button type="button" class="btn small" data-ho="lsem" data-n="-7">‹ Semana anterior</button><button type="button" class="btn small" data-ho="lsem" data-n="7">Semana siguiente ›</button></div>' +
    '<ul class="ho-lista">' +
    L.personas
      .map(
        (p, k) =>
          '<li class="ho-p"><div class="ho-cab"><b>' + esc(p.nombre) + '</b><select data-ho-quien="' + k + '" aria-label="Quién es ' + esc(p.nombre) + ' en la app">' + ops(p.u) + '</select></div><div class="ho-dias">' +
          p.dias.map((t, i) => '<span class="ho-d' + (t.length ? ' con' : '') + '"><small>' + DIA_LETRA[i] + '</small><span>' + (t.length ? t.map((x) => horaCorta(x[0]) + '<br>' + horaCorta(x[1])).join('<br>') : '—') + '</span></span>').join('') +
          '</div></li>',
      )
      .join('') +
    '</ul><p class="hint">Se sustituyen los turnos de esa semana de las personas elegidas. Los días con «—» quedan libres.</p>' +
    '<div class="acciones"><button type="button" class="btn primary grande" data-ho="aplicar"' + (n ? '' : ' disabled') + '>' + (n ? 'Guardar el horario de ' + n + (n === 1 ? ' persona' : ' personas') : 'Elige quién es cada persona') + '</button><button type="button" class="link" data-ho="descartar">Descartar</button></div><span class="hint" id="ho-msg" role="status"></span></section>'
  );
}
function horariosHTML() {
  const lun = semHor(),
    actual = lun === lunesDe(diaMad()),
    listo = HO.plan && HO.de === lun;
  if (HO.leyendo) return '<section class="card estado"><strong>Leyendo el horario…</strong><span>' + esc(HO.leyendo) + ' Tarda unos segundos.</span></section>';
  if (HO.lectura) return lecturaHTML();
  const hayAnterior = listo && HO.plan.some((p) => p.fecha < lun),
    hayEsta = listo && HO.plan.some((p) => p.fecha >= lun);
  return (
    '<div class="ho-semana"><button type="button" class="btn small" data-ho="sem" data-n="-7" aria-label="Semana anterior">‹</button><div><b>' + esc(fRango(lun)) + '</b>' + (actual ? '<span class="est ok">Esta semana</span>' : '<button type="button" class="link" data-ho="sem" data-n="0">Ir a esta semana</button>') + '</div><button type="button" class="btn small" data-ho="sem" data-n="7" aria-label="Semana siguiente">›</button></div>' +
    '<button type="button" class="btn primary grande" data-ho="subir">Subir horario (foto, PDF o Excel)</button>' +
    (hayAnterior && !hayEsta ? '<button type="button" class="btn" data-ho="copiar">Copiar la semana anterior</button>' : '') +
    (HO.mensaje ? '<p class="est ok">' + esc(HO.mensaje) + '</p>' : '') +
    (listo
      ? '<p class="hint">O toca un día para ponerlo a mano.</p>' +
        ['cocina', 'barra', 'sala', 'todas']
          .map((a) => {
            const g = miembros.filter((m) => (m.area || 'todas') === a);
            return g.length ? '<span class="area-chip" data-a="' + a + '">' + AREA_F[a] + '</span><ul class="ho-lista">' + g.map(personaHTML).join('') + '</ul>' : '';
          })
          .join('')
      : '<section class="card estado"><strong>Cargando la semana…</strong></section>') +
    '<p class="hint">Si el teletrabajo llega al 30 % de la jornada en tres meses, la ley pide un acuerdo firmado antes (Ley 10/2021). Jornadas avisa desde el 25 %.</p>'
  );
}
function pintaHorarios() {
  if (pant === 'plan') ponPantalla('plan', horariosHTML());
}
function vPlan() {
  if (!hayFichaje()) return sinNube('plan');
  if (!esMaestro()) return ponPantalla('plan', '<section class="card estado"><strong>Solo el usuario maestro asigna horas</strong></section>');
  pintaHorarios();
  const lun = semHor();
  if (HO.de === lun && Date.now() - HO.leido < 20000) return;
  leerSemana(lun)
    .then(pintaHorarios)
    .catch((e) => ponPantalla('plan', '<section class="card estado"><strong>No se pudieron cargar los horarios</strong><span>' + esc(errPlan(e)) + '</span></section>'));
}

/* ======== Subir la hoja y leerla ======== */
const PROMPT_HORAS =
  'Es el horario semanal del personal de un restaurante. Devuelve SOLO JSON:\n' +
  '{"semana_desde":"AAAA-MM-DD" o null,"personas":[{"nombre":"tal como aparece","dias":{"lunes":[["10:00","16:00"]],"martes":[],"miercoles":[],"jueves":[],"viernes":[["12:00","16:00"],["20:00","00:00"]],"sabado":[],"domingo":[]}}]}\n' +
  'Cada día es una lista de tramos [entrada, salida] en formato de 24 horas. Lista vacía si libra, descansa, está de vacaciones o la celda está vacía.\n' +
  'Si un turno solo dice una palabra (mañana, tarde) sin horas, deja la lista vacía: no inventes horas. Incluye a todas las personas.';
function normalizaLectura(r) {
  return (Array.isArray(r && r.personas) ? r.personas : [])
    .map((p) => {
      const dias = DIA_LARGO.map(() => []);
      Object.keys((p && p.dias) || {}).forEach((k) => {
        const i = DIA_LARGO.findIndex((d) => norm(d) === norm(k));
        if (i < 0) return;
        (Array.isArray(p.dias[k]) ? p.dias[k] : []).slice(0, 3).forEach((t) => {
          const a = horaLimpia(t && t[0]),
            z = horaLimpia(t && t[1]);
          if (a && z && a !== z && !dias[i].some((x) => x[0] === a)) dias[i].push([a, z]);
        });
      });
      const nombre = String((p && p.nombre) || '').trim().slice(0, 60),
        m = nombre ? quienEs(nrmP(nombre)) : [];
      return { nombre: nombre, u: m.length === 1 ? m[0].user_id : '', dias: dias };
    })
    .filter((p) => p.nombre);
}
async function pasarAlFichaje(file, lun) {
  if (!esMaestro()) return;
  if (!sAPI) return toast('La lectura automática no está disponible. Pon las horas a mano.');
  HO.sem = lun || semHor();
  HO.lectura = null;
  HO.mensaje = '';
  HO.leyendo = file.name + '.';
  if (location.hash !== '#fichar-plan') location.hash = '#fichar-plan';
  else pintaHorarios();
  try {
    const d = await leerDocumento(file),
      textos = d.textos.map((t) => t.slice(0, 12000)),
      r = await sAPI.json(PROMPT_HORAS + (textos.length ? '\nHORARIO (las columnas van separadas por ;):\n' + textos.join('\n').slice(0, 14000) : '\nLee la foto adjunta.'), { images: d.imagenes.slice(0, 4), cache: false }),
      personas = normalizaLectura(r);
    if (!personas.some((p) => p.dias.some((x) => x.length))) throw Object.assign(new Error('x'), { msgIA: 'No he encontrado horas en la hoja. Prueba con una foto más nítida, con el Excel, o pon las horas a mano.' });
    const desde = r && /^\d{4}-\d{2}-\d{2}$/.test(r.semana_desde) ? lunesDe(r.semana_desde) : '';
    /* Solo se usa la fecha leída si es cercana: un año mal leído no debe esconder el horario */
    HO.lectura = { personas: personas, nombre: file.name, file: file, sem: desde && Math.abs(Date.parse(desde) - Date.parse(HO.sem)) < 22 * 864e5 ? desde : HO.sem };
  } catch (e) {
    toast(errIA(e));
    HO.mensaje = '';
  }
  HO.leyendo = '';
  pintaHorarios();
}
async function aplicarLectura() {
  const L = HO.lectura,
    elegidas = L.personas.filter((p) => p.u),
    repetida = elegidas.find((p, i) => elegidas.findIndex((x) => x.u === p.u) !== i),
    dice = (t) => {
      if ($('ho-msg')) $('ho-msg').textContent = t;
    };
  if (!elegidas.length) return;
  if (repetida) return dice('Hay dos filas para la misma persona: deja una en «No pasar».');
  const huecos = [],
    filas = [],
    dias = diasSem(L.sem);
  elegidas.forEach((p) =>
    dias.forEach((f, i) => {
      huecos.push({ u: p.u, f: f });
      p.dias[i].forEach((t) => filas.push({ u: p.u, f: f, i: t[0], z: t[1], m: 'presencial' }));
    }),
  );
  dice('Guardando…');
  try {
    await fijarPlan(huecos, filas);
  } catch (e) {
    return dice(errPlan(e));
  }
  /* La hoja queda a la vista del equipo en cada área que aparece en ella */
  const areas = [...new Set(elegidas.map((p) => (miembros.find((m) => m.user_id === p.u) || {}).area))].filter((a) => AREA_TU[a]);
  let mal = '';
  for (const a of areas.length ? areas : ['cocina']) mal = (await guardarHoja(L.file, L.sem, a)) || mal;
  HO.sem = L.sem;
  HO.lectura = null;
  HO.mensaje = 'Horario guardado: ya sale en Fichar de cada persona.' + (mal ? ' La hoja no se pudo adjuntar.' : '');
  toast(HO.mensaje);
  vPlan();
}

/* ======== Pulsaciones ======== */
function abrirDia(u, dia) {
  const f = diasSem(semHor())[dia],
    t = turnosDe(u, f),
    par = (p) => (p ? [p.inicio.slice(0, 5), p.fin.slice(0, 5)] : ['', '']);
  HO.edita = { u: u, dia: dia, dias: [dia], tramos: [par(t[0]), par(t[1])], partido: t.length > 1, modo: t[0] ? t[0].modo : 'presencial' };
}
async function guardarDia() {
  const e = HO.edita,
    dice = (t) => {
      if ($('ho-msg')) $('ho-msg').textContent = t;
    };
  const tramos = e.tramos.slice(0, e.partido ? 2 : 1).filter((t) => t[0] || t[1]);
  if (tramos.some((t) => !t[0] || !t[1] || t[0] === t[1])) return dice('Revisa las horas: falta la entrada o la salida.');
  if (tramos.length === 2 && tramos[0][0] === tramos[1][0]) return dice('Los dos turnos empiezan a la misma hora.');
  if (!e.dias.length) return dice('Marca al menos un día.');
  const dias = diasSem(semHor()),
    huecos = e.dias.map((i) => ({ u: e.u, f: dias[i] })),
    filas = [];
  huecos.forEach((h) => tramos.forEach((t) => filas.push({ u: h.u, f: h.f, i: t[0], z: t[1], m: e.modo })));
  dice('Guardando…');
  try {
    await fijarPlan(huecos, filas);
  } catch (er) {
    return dice(errPlan(er));
  }
  HO.edita = null;
  HO.mensaje = '';
  toast(filas.length ? 'Horario guardado.' : 'Marcado como libre.');
  vPlan();
}
$('vista').addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-ho]');
  if (!b || pant !== 'plan') return;
  const a = b.dataset.ho,
    e = HO.edita;
  if (a === 'sem') {
    HO.sem = Number(b.dataset.n) ? sumaDias(semHor(), Number(b.dataset.n)) : lunesDe(diaMad());
    HO.edita = null;
    HO.mensaje = '';
    return vPlan();
  }
  if (a === 'dia') {
    const d = Number(b.dataset.d);
    if (e && e.u === b.dataset.u && e.dia === d) HO.edita = null;
    else abrirDia(b.dataset.u, d);
  } else if (a === 'atajo' && e) {
    e.tramos[0] = b.dataset.v.split('-');
    e.tramos[1] = ['', ''];
    e.partido = false;
  } else if (a === 'libre' && e) {
    e.tramos = [['', ''], ['', '']];
    e.partido = false;
  } else if (a === 'partido' && e) e.partido = true;
  else if (a === 'modo' && e) e.modo = b.dataset.v;
  else if (a === 'repite' && e) {
    const d = Number(b.dataset.d);
    e.dias = e.dias.includes(d) ? e.dias.filter((x) => x !== d) : e.dias.concat(d).sort();
  } else if (a === 'cerrar') HO.edita = null;
  else if (a === 'guardar' && e) return guardarDia();
  else if (a === 'subir') {
    const f = await pedirArchivo('image/*,.pdf,.xlsx,.xls,.csv,.ods', false);
    if (f && f[0]) pasarAlFichaje(f[0], semHor());
    return;
  } else if (a === 'lsem' && HO.lectura) HO.lectura.sem = sumaDias(HO.lectura.sem, Number(b.dataset.n));
  else if (a === 'descartar') HO.lectura = null;
  else if (a === 'aplicar' && HO.lectura) {
    b.disabled = true;
    await aplicarLectura();
    b.disabled = false;
    return;
  } else if (a === 'copiar') {
    if (!confirmar(b, '¿Copiar los turnos de la semana anterior a esta?')) return;
    const lun = semHor(),
      previos = HO.plan.filter((p) => p.fecha < lun && miembros.some((m) => m.user_id === p.user_id)),
      huecos = [],
      vistos = new Set();
    const filas = previos.map((p) => {
      const f = sumaDias(p.fecha, 7);
      if (!vistos.has(p.user_id + f)) {
        vistos.add(p.user_id + f);
        huecos.push({ u: p.user_id, f: f });
      }
      return { u: p.user_id, f: f, i: p.inicio.slice(0, 5), z: p.fin.slice(0, 5), m: p.modo };
    });
    b.disabled = true;
    try {
      await fijarPlan(huecos, filas);
      HO.mensaje = 'Semana copiada.';
    } catch (er) {
      b.disabled = false;
      return toast(errPlan(er));
    }
    return vPlan();
  }
  pintaHorarios();
});
$('vista').addEventListener('input', (ev) => {
  const t = ev.target;
  if (pant !== 'plan' || !HO.edita || t.dataset.hoT === undefined) return;
  HO.edita.tramos[Number(t.dataset.hoT)][Number(t.dataset.c)] = t.value;
});
$('vista').addEventListener('change', (ev) => {
  const t = ev.target;
  if (pant !== 'plan' || t.dataset.hoQuien === undefined || !HO.lectura) return;
  HO.lectura.personas[Number(t.dataset.hoQuien)].u = t.value;
  t.blur();
  pintaHorarios();
});

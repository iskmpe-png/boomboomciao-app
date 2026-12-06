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
  ledit: null,
  vista: '',
  hist: null,
  histSem: '',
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
  /* Hasta 28:59: en bares y cocinas las horas pasan de 24 (24:30 = 00:30 del día siguiente) */
  return Number(m[1]) > 28 || min > 59 ? '' : pad(h) + ':' + pad(min);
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
const minTr = (a, z) => {
  const m = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const d = m(z) - m(a);
  return d <= 0 ? d + 1440 : d;
};
const minPers = (p) => p.dias.reduce((s, t) => s + t.reduce((b, x) => b + minTr(x[0], x[1]), 0), 0);
const hTxt = (min) => (Math.round(min / 6) / 10).toString().replace('.', ',') + ' h';
/* Avisos de la lectura: lo que suma cada persona y cada día contra los totales que trae la hoja */
function avisosLectura(L) {
  const av = [];
  L.personas.forEach((p) => {
    const s = minPers(p);
    if (p.horas != null && Math.abs(s / 60 - p.horas) > 0.26) av.push(p.nombre + ': la hoja dice ' + hTxt(p.horas * 60) + ' a la semana y lo leído suma ' + hTxt(s) + '.');
  });
  if (L.horasDia)
    DIA_LARGO.forEach((d, i) => {
      if (L.horasDia[i] == null) return;
      const s = L.personas.reduce((a, p) => a + p.dias[i].reduce((b, x) => b + minTr(x[0], x[1]), 0), 0);
      if (Math.abs(s / 60 - L.horasDia[i]) > 0.26) av.push('El ' + d + ': «Horas por día» dice ' + hTxt(L.horasDia[i] * 60) + ' y lo leído suma ' + hTxt(s) + '.');
    });
  return av;
}
function editorLecturaHTML(p) {
  const e = HO.ledit,
    tramo = (k) =>
      '<div class="ho-tramo"><label>Entrada<input type="time" data-ho-lt="' + k + '" data-c="0" value="' + esc((e.tramos[k] || [])[0] || '') + '"></label><label>Salida<input type="time" data-ho-lt="' + k + '" data-c="1" value="' + esc((e.tramos[k] || [])[1] || '') + '"></label></div>';
  return (
    '<div class="ho-edit"><h4>' + esc(p.nombre) + ' · ' + DIA_LARGO[e.d] + '</h4>' +
    tramo(0) + tramo(1) +
    '<p class="hint">Si las horas pasan de medianoche, pon la hora real (24:30 = 00:30). Deja las dos filas vacías para «libre».</p>' +
    '<div class="acciones"><button type="button" class="btn primary" data-ho="lok">Aceptar</button><button type="button" class="btn" data-ho="llibre">Libre</button><button type="button" class="link" data-ho="lno">Cancelar</button></div></div>'
  );
}
function lecturaHTML() {
  const L = HO.lectura,
    ops = (sel) => '<option value="">No pasar</option>' + miembros.map((m) => '<option value="' + esc(m.user_id) + '"' + (m.user_id === sel ? ' selected' : '') + '>' + esc(m.nombre) + '</option>').join(''),
    n = L.personas.filter((p) => p.u).length,
    av = avisosLectura(L);
  let seccion = null;
  return (
    '<section class="card col"><h3>Revisa antes de guardar</h3><p class="hint">Leído de «' + esc(L.nombre) + '». Semana del ' + esc(fRango(L.sem)) + '. La IA puede equivocarse: compara con la hoja y toca cualquier día para corregirlo.</p>' +
    (L.avisoSemana ? '<p class="est aviso">' + esc(L.avisoSemana) + '</p>' : '') +
    '<div class="acciones"><button type="button" class="btn small" data-ho="lsem" data-n="-7">‹ Semana anterior</button><button type="button" class="btn small" data-ho="lsem" data-n="7">Semana siguiente ›</button></div>' +
    (av.length ? '<div class="ho-avisos" role="status"><b>Conviene revisar</b><ul>' + av.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') +
    '<ul class="ho-lista">' +
    L.personas
      .map((p, k) => {
        const cab = p.seccion && p.seccion !== seccion ? '<li class="ho-sec">' + esc(p.seccion) + '</li>' : '',
          abierta = HO.ledit && HO.ledit.k === k;
        if (p.seccion) seccion = p.seccion;
        return (
          cab +
          '<li class="ho-p"><div class="ho-cab"><span><b>' + esc(p.nombre) + '</b>' + (p.puesto ? ' <span class="hint">' + esc(p.puesto) + '</span>' : '') + '<br><span class="hint">' + (minPers(p) ? hTxt(minPers(p)) + ' a la semana' : 'Sin horas') + '</span></span><select data-ho-quien="' + k + '" aria-label="Quién es ' + esc(p.nombre) + ' en la app">' + ops(p.u) + '</select></div><div class="ho-dias">' +
          p.dias
            .map((t, i) => '<button type="button" class="ho-d' + (t.length ? ' con' : '') + (p.cambio[i] ? ' cambio' : '') + '" data-ho="ldia" data-k="' + k + '" data-d="' + i + '" aria-pressed="' + !!(abierta && HO.ledit.d === i) + '" aria-label="' + esc(p.nombre) + ', ' + DIA_LARGO[i] + ': ' + (t.length ? t.map((x) => x[0] + ' a ' + x[1]).join(' y ') : 'libre') + (p.cambio[i] ? ', turno distinto' : '') + '"><small>' + DIA_LETRA[i] + '</small><span>' + (t.length ? t.map((x) => horaCorta(x[0]) + '<br>' + horaCorta(x[1])).join('<br>') : '—') + '</span></button>')
            .join('') +
          '</div>' + (abierta ? editorLecturaHTML(p) : '') + '</li>'
        );
      })
      .join('') +
    '</ul><p class="hint">Se sustituyen los turnos de esa semana de las personas elegidas. Los días con «—» quedan libres. Borde azul: turno distinto o cambio en la hoja.</p>' +
    '<div class="acciones"><button type="button" class="btn primary grande" data-ho="aplicar"' + (n ? '' : ' disabled') + '>' + (n ? 'Guardar el horario de ' + n + (n === 1 ? ' persona' : ' personas') : 'Elige quién es cada persona') + '</button><button type="button" class="link" data-ho="descartar">Descartar</button></div><span class="hint" id="ho-msg" role="status"></span></section>'
  );
}
/* ======== Historial de semanas anteriores (solo lectura) ======== */
const HIST_SEM = 26;
async function abrirHist() {
  HO.vista = 'hist';
  HO.histSem = '';
  HO.hist = null;
  HO.edita = null;
  pintaHorarios();
  try {
    const lun = lunesDe(diaMad()),
      l = await leerPlan(sumaDias(lun, -HIST_SEM * 7), sumaDias(lun, -1)),
      g = {};
    l.forEach((p) => (g[lunesDe(p.fecha)] || (g[lunesDe(p.fecha)] = [])).push(p));
    /* También aparecen las semanas que solo conservan la hoja (foto o PDF) */
    S.turnos.forEach((t) => {
      const w = /^(?:barra-)?(\d{4}-\d{2}-\d{2})$/.exec(String(t.id));
      if (w && w[1] < lun && w[1] >= sumaDias(lun, -HIST_SEM * 7) && t.hoja && !g[w[1]]) g[w[1]] = [];
    });
    HO.hist = { g: g, semanas: Object.keys(g).sort().reverse() };
  } catch (e) {
    HO.hist = { error: errPlan(e) };
  }
  if (pant === 'plan') pintaHorarios();
}
const hojasDeSemana = (w) =>
  ['cocina', 'barra', 'sala']
    .map((a) => ({ a: a, d: S.turnos.find((t) => t.id === idSem(w, a)) }))
    .filter((x) => x.d && (x.d.hoja || (x.d.hojasAntes && x.d.hojasAntes.length)));
function histHTML() {
  const H = HO.hist,
    volver = '<button type="button" class="btn small" data-ho="hist-cerrar">‹ Volver a horarios</button>';
  if (!H) return '<section class="card estado"><strong>Cargando el historial…</strong></section>';
  if (H.error) return volver + '<section class="card estado"><strong>No se pudo cargar el historial</strong><span>' + esc(H.error) + '</span></section>';
  if (!HO.histSem)
    return (
      volver + '<h3>Historial de horarios</h3><p class="hint">Las últimas ' + HIST_SEM + ' semanas. Solo se consultan: para cambiar algo, vuelve a la semana en «Horarios».</p>' +
      (H.semanas.length
        ? '<ul class="ho-lista">' +
          H.semanas
            .map((w) => {
              const l = H.g[w],
                personas = new Set(l.map((p) => p.user_id)).size,
                min = l.reduce((a, p) => a + minPlan(p), 0),
                hojas = hojasDeSemana(w).length;
              return '<li><button type="button" class="ho-p ho-sem" data-ho="hist-sem" data-w="' + w + '"><b>' + esc(fRango(w)) + '</b><span class="hint">' + (personas ? personas + (personas === 1 ? ' persona' : ' personas') + ' · ' + hm(min) : 'Solo la hoja') + (hojas ? ' · con hoja' : '') + '</span></button></li>';
            })
            .join('') +
          '</ul>'
        : '<section class="card estado"><strong>Aún no hay semanas anteriores guardadas</strong></section>')
    );
  const w = HO.histSem,
    i = H.semanas.indexOf(w),
    l = H.g[w] || [],
    dias = diasSem(w),
    ids = [...new Set(miembros.map((m) => m.user_id).concat(l.map((p) => p.user_id)))].filter((u) => l.some((p) => p.user_id === u)),
    nombreDe = (u) => (miembros.find((m) => m.user_id === u) || {}).nombre || 'Persona que ya no está en el equipo';
  return (
    volver +
    '<div class="ho-semana"><button type="button" class="btn small" data-ho="hist-nav" data-n="1" aria-label="Semana anterior"' + (i >= H.semanas.length - 1 ? ' disabled' : '') + '>‹</button><div><b>' + esc(fRango(w)) + '</b><span class="est">Solo lectura</span></div><button type="button" class="btn small" data-ho="hist-nav" data-n="-1" aria-label="Semana siguiente"' + (i <= 0 ? ' disabled' : '') + '>›</button></div>' +
    hojasDeSemana(w)
      .map((x) => {
        const nom = AREA_TU[x.a].toLowerCase();
        return '<div class="acciones">' + (x.d.hoja ? '<button type="button" class="btn small" data-ho="hist-hoja" data-a="' + x.a + '" data-w="' + w + '" data-k="-1">Ver la hoja de ' + nom + '</button>' : '') + (x.d.hojasAntes || []).map((h, k) => '<button type="button" class="link" data-ho="hist-hoja" data-a="' + x.a + '" data-w="' + w + '" data-k="' + k + '">Hoja anterior de ' + nom + ' (' + esc(fFecha(String(h.subido).slice(0, 10))) + ')</button>').join('') + '</div>';
      })
      .join('') +
    (ids.length
      ? '<ul class="ho-lista">' +
        ids
          .map((u) => {
            const total = dias.reduce((a, f) => a + l.filter((p) => p.user_id === u && p.fecha === f).reduce((b, p) => b + minPlan(p), 0), 0);
            return (
              '<li class="ho-p"><div class="ho-cab"><b>' + esc(nombreDe(u)) + '</b><span class="hint">' + hm(total) + '</span></div><div class="ho-dias">' +
              dias
                .map((f, k) => {
                  const t = l.filter((p) => p.user_id === u && p.fecha === f);
                  return '<span class="ho-d' + (t.length ? ' con' : '') + (t.some((p) => p.modo === 'distancia') ? ' dist' : '') + '"><small>' + DIA_LETRA[k] + ' ' + Number(f.slice(8)) + '</small><span>' + (t.length ? t.map((p) => horaCorta(p.inicio) + '<br>' + horaCorta(p.fin)).join('<br>') : '—') + '</span></span>';
                })
                .join('') +
              '</div></li>'
            );
          })
          .join('') +
        '</ul>'
      : '<p class="hint">Esa semana no tiene turnos guardados en el fichaje, solo la hoja.</p>')
  );
}
function horariosHTML() {
  const lun = semHor(),
    actual = lun === lunesDe(diaMad()),
    listo = HO.plan && HO.de === lun;
  if (HO.leyendo) return '<section class="card estado"><strong>Leyendo el horario…</strong><span>' + esc(HO.leyendo) + ' Tarda unos segundos.</span></section>';
  if (HO.lectura) return lecturaHTML();
  if (HO.vista === 'hist') return histHTML();
  const hayAnterior = listo && HO.plan.some((p) => p.fecha < lun),
    hayEsta = listo && HO.plan.some((p) => p.fecha >= lun);
  return (
    '<div class="ho-semana"><button type="button" class="btn small" data-ho="sem" data-n="-7" aria-label="Semana anterior">‹</button><div><b>' + esc(fRango(lun)) + '</b>' + (actual ? '<span class="est ok">Esta semana</span>' : '<button type="button" class="link" data-ho="sem" data-n="0">Ir a esta semana</button>') + '</div><button type="button" class="btn small" data-ho="sem" data-n="7" aria-label="Semana siguiente">›</button></div>' +
    '<button type="button" class="btn primary grande" data-ho="subir">Subir horario (foto, PDF o Excel)</button>' +
    '<button type="button" class="btn" data-ho="hist">Historial de semanas anteriores</button>' +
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
  'Es el HORARIO GENERAL SEMANAL del personal de un restaurante (foto, PDF u hoja de cálculo). Devuelve SOLO JSON.\n' +
  'Cómo es la hoja:\n' +
  '- La cabecera dice «SEMANA ... del 7 al 13» (días del mes; el mes y el año pueden no aparecer).\n' +
  '- Tiene secciones (RESPONSABLES, EQUIPO, PRODUCCION) y columnas LUNES, MARTES, MIERCOLES, JUEVES, VIERNES, SABADO, DOMINGO.\n' +
  '- Cada persona lleva su nombre y su puesto (por ejemplo «JUNIOR» «jefe cocina», o «COCINERO 20H») y ocupa DOS filas. Cada fila es un turno con un par ENTRADA-SALIDA por día. Si hace turno partido, la primera fila es el primer tramo (p. ej. 8:00-15:30) y la segunda el segundo (p. ej. 16:00-16:30): ponlos los dos en la lista de ese día.\n' +
  '- Las horas pueden pasar de 24:00: «24:30» es la 00:30 del día siguiente. Devuélvelas tal como están escritas, en formato H:MM.\n' +
  '- Una celda verde y vacía significa libre (lista vacía); una celda vacía también.\n' +
  '- Una celda azul es un turno distinto o un cambio: lee sus horas igual y marca ese día con "cambio":true.\n' +
  '- La fila «HORAS POR DÍA» (horas de todo el equipo cada día) y la columna «HORAS/SEMANA» (total de cada persona) NO son personas ni turnos: ponlas en "horas_por_dia" y "horas_semana" (números en horas, 31.5 = 31 h 30 min).\n' +
  'Formato exacto:\n' +
  '{"semana":{"dia_inicio":7,"dia_fin":13,"mes":null,"anio":null,"fecha_lunes":null},"horas_por_dia":{"lunes":null,"martes":null,"miercoles":null,"jueves":null,"viernes":null,"sabado":null,"domingo":null},' +
  '"personas":[{"nombre":"JUNIOR","puesto":"jefe cocina","seccion":"RESPONSABLES","horas_semana":null,"dias":{"lunes":{"tramos":[["8:00","15:30"],["16:00","16:30"]],"cambio":false},"martes":{"tramos":[]},"miercoles":{"tramos":[]},"jueves":{"tramos":[]},"viernes":{"tramos":[]},"sabado":{"tramos":[]},"domingo":{"tramos":[]}}}]}\n' +
  '«mes» (1 a 12), «anio» y «fecha_lunes» (AAAA-MM-DD) solo si salen escritos en la hoja; si no, null. «nombre» es solo el nombre (sin el puesto). Si una celda solo dice una palabra (mañana, tarde, vacaciones) sin horas, deja el día vacío: no inventes horas. Incluye a todas las personas, de todas las secciones.';
const horasNum = (v) => {
  if (v == null || v === '') return null;
  const t = String(v).trim().replace(',', '.'),
    hm2 = t.match(/^(\d{1,3}):(\d{2})$/);
  const n = hm2 ? Number(hm2[1]) + Number(hm2[2]) / 60 : parseFloat(t);
  return Number.isFinite(n) && n >= 0 && n < 200 ? n : null;
};
/* Un tramo puede llegar como ["8:00","15:30"] o como «8:00-15:30» */
function tramoLeido(t) {
  if (typeof t === 'string') {
    /* «8:00-15:30», «8-15:30», «8/15:30», «8 a 15:30», «8:00 15:30» (sin separador exige un espacio) */
    const m = t.match(/(\d{1,2}(?:[:.h]\d{2})?)(?:\s*(?:-|–|—|\/|a|hasta)\s*|\s+)(\d{1,2}(?:[:.h]\d{2})?)/i);
    t = m ? [m[1], m[2]] : [];
  }
  return [horaLimpia(t && t[0]), horaLimpia(t && t[1])];
}
function normalizaLectura(r) {
  return (Array.isArray(r && r.personas) ? r.personas : [])
    .map((p) => {
      const dias = DIA_LARGO.map(() => []),
        cambio = DIA_LARGO.map(() => false);
      /* Los días pueden venir como objeto (lunes, lun, mié…) o como lista de 7 (de lunes a domingo) */
      const crudo = (p && p.dias) || {},
        entradas = Array.isArray(crudo) ? crudo.map((v, i) => [DIA_LARGO[i], v]) : Object.keys(crudo).map((k) => [k, crudo[k]]);
      entradas.forEach(([k, v]) => {
        const nk = norm(k).replace(/[^a-z]/g, ''),
          i = nk.length === 1 ? 'lmxjvsd'.indexOf(nk) : DIA_LARGO.findIndex((d) => nk.length >= 3 && norm(d).startsWith(nk.slice(0, 3)));
        if (i < 0) return;
        let lista = Array.isArray(v) ? v : v && Array.isArray(v.tramos) ? v.tramos : typeof v === 'string' ? [v] : [];
        /* un tramo plano ["8:00","15:30"] es un solo tramo */
        if (lista.length === 2 && lista.every((x) => typeof x === 'string' && /^\s*\d{1,2}(?:[:.h]\d{2})?\s*h?\s*$/i.test(x))) lista = [lista];
        if (v && !Array.isArray(v) && v.cambio === true) cambio[i] = true;
        lista.slice(0, 3).forEach((t) => {
          const [a, z] = tramoLeido(t);
          if (a && z && a !== z && !dias[i].some((x) => x[0] === a)) dias[i].push([a, z]);
        });
      });
      const nombre = String((p && p.nombre) || '').trim().slice(0, 60),
        m = nombre ? quienEs(nrmP(nombre)) : [];
      return { nombre: nombre, puesto: String((p && p.puesto) || '').trim().slice(0, 60), seccion: String((p && p.seccion) || '').trim().toUpperCase().slice(0, 30), horas: horasNum(p && p.horas_semana), u: m.length === 1 ? m[0].user_id : '', dias: dias, cambio: cambio };
    })
    .filter((p) => p.nombre && !/^horas\b/i.test(p.nombre));
}
/* El lunes de la semana leída: «del 7 al 13» sin mes se resuelve con la semana que se está mirando */
function semanaLeida(r, base) {
  const s = (r && r.semana) || {};
  const f = [s.fecha_lunes, r && r.semana_desde].find((x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')));
  if (f) return lunesDe(f);
  const di = Math.round(Number(s.dia_inicio));
  if (!(di >= 1 && di <= 31)) return '';
  const b = new Date(base + 'T12:00:00Z'),
    anio = Math.round(Number(s.anio)) >= 2000 ? Math.round(Number(s.anio)) : 0,
    mes = Math.round(Number(s.mes)) >= 1 && Math.round(Number(s.mes)) <= 12 ? Math.round(Number(s.mes)) - 1 : -1;
  let mejor = '',
    dist = Infinity;
  (mes >= 0 ? [[anio || b.getUTCFullYear(), mes]] : [-1, 0, 1].map((o) => [b.getUTCFullYear(), b.getUTCMonth() + o])).forEach(([y, mo]) => {
    const d = new Date(Date.UTC(y, mo, di, 12));
    if (d.getUTCDate() !== di) return;
    if (Math.abs(d - b) < dist) {
      dist = Math.abs(d - b);
      mejor = d.toISOString().slice(0, 10);
    }
  });
  return mejor ? lunesDe(mejor) : '';
}
async function pasarAlFichaje(file, lun) {
  if (!esMaestro()) return;
  if (!sAPI) return toast('La lectura automática no está disponible. Pon las horas a mano.');
  HO.sem = lun || semHor();
  HO.lectura = null;
  HO.ledit = null;
  HO.vista = '';
  HO.mensaje = '';
  HO.leyendo = file.name + '.';
  if (location.hash !== '#fichar-plan') location.hash = '#fichar-plan';
  else pintaHorarios();
  try {
    const d = await leerDocumento(file, 3200),
      textos = d.textos.map((t) => t.slice(0, 12000)),
      r = await sAPI.json(PROMPT_HORAS + (textos.length ? '\nHORARIO (las columnas van separadas por ;):\n' + textos.join('\n').slice(0, 14000) : '\nLee la foto adjunta.'), { images: d.imagenes.slice(0, 4), cache: false, nivel: 'alto' }),
      personas = normalizaLectura(r);
    if (!personas.some((p) => p.dias.some((x) => x.length))) {
      console.error('Lector de horarios: sin horas. Personas leídas: ' + personas.length + '. Respuesta de la IA:', JSON.stringify(r).slice(0, 3000));
    }
    if (!personas.some((p) => p.dias.some((x) => x.length))) throw Object.assign(new Error('x'), { msgIA: 'No he encontrado horas en la hoja. Prueba con una foto más nítida, con el Excel, o pon las horas a mano.' });
    const desde = semanaLeida(r, HO.sem),
      cerca = desde && Math.abs(Date.parse(desde) - Date.parse(HO.sem)) < 22 * 864e5,
      hd = (r && r.horas_por_dia) || {};
    /* Solo se usa la fecha leída si es cercana: un año mal leído no debe esconder el horario */
    HO.lectura = {
      personas: personas,
      nombre: file.name,
      file: file,
      sem: cerca ? desde : HO.sem,
      avisoSemana: cerca ? '' : desde ? 'La hoja parece de otra semana (' + fRango(desde) + '); se ha puesto la que estabas mirando. Cámbiala con las flechas si no es esa.' : 'No he podido leer la fecha de la hoja: se ha puesto la semana que estabas mirando. Cámbiala con las flechas si no es esa.',
      horasDia: DIA_LARGO.map((n) => horasNum(hd[n] != null ? hd[n] : hd[n.normalize('NFD').replace(/[\u0300-\u036f]/g, '')])),
    };
    if (!HO.lectura.horasDia.some((x) => x != null)) HO.lectura.horasDia = null;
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
  HO.ledit = null;
  HO.hist = null;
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
  else if (a === 'descartar') {
    HO.lectura = null;
    HO.ledit = null;
  } else if (a === 'ldia' && HO.lectura) {
    const k = Number(b.dataset.k),
      d = Number(b.dataset.d);
    if (HO.ledit && HO.ledit.k === k && HO.ledit.d === d) HO.ledit = null;
    else {
      const t = HO.lectura.personas[k].dias[d];
      HO.ledit = { k: k, d: d, tramos: [t[0] ? t[0].slice() : ['', ''], t[1] ? t[1].slice() : ['', '']] };
    }
  } else if (a === 'llibre' && HO.ledit) {
    HO.lectura.personas[HO.ledit.k].dias[HO.ledit.d] = [];
    HO.ledit = null;
  } else if (a === 'lno') HO.ledit = null;
  else if (a === 'lok' && HO.ledit) {
    const le = HO.ledit,
      tr = le.tramos.filter((t) => t[0] || t[1]);
    if (tr.some((t) => !t[0] || !t[1] || t[0] === t[1]) || (tr.length === 2 && tr[0][0] === tr[1][0])) {
      if ($('ho-msg')) $('ho-msg').textContent = 'Revisa las horas: falta una entrada o una salida, o dos turnos empiezan igual.';
      return;
    }
    HO.lectura.personas[le.k].dias[le.d] = tr.map((t) => [t[0], t[1]]);
    HO.ledit = null;
  } else if (a === 'hist') return abrirHist();
  else if (a === 'hist-cerrar') {
    if (HO.histSem) HO.histSem = '';
    else HO.vista = '';
  } else if (a === 'hist-sem') HO.histSem = b.dataset.w;
  else if (a === 'hist-nav' && HO.hist && HO.hist.semanas) {
    const i = HO.hist.semanas.indexOf(HO.histSem) + Number(b.dataset.n);
    if (HO.hist.semanas[i]) HO.histSem = HO.hist.semanas[i];
  } else if (a === 'hist-hoja') {
    const d = S.turnos.find((t) => t.id === idSem(b.dataset.w, b.dataset.a)),
      k = Number(b.dataset.k),
      f = d && (k < 0 ? d.hoja : (d.hojasAntes || [])[k]);
    if (f) verFicheroHoja(f, 'Horario semanal de ' + AREA_TU[b.dataset.a].toLowerCase(), 'Semana del ' + fRango(b.dataset.w) + (k < 0 ? '' : ' · hoja anterior'));
    return;
  }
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
  if (pant === 'plan' && HO.ledit && t.dataset.hoLt !== undefined) {
    HO.ledit.tramos[Number(t.dataset.hoLt)][Number(t.dataset.c)] = t.value;
    return;
  }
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

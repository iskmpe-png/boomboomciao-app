// @ts-nocheck
// Boom Boom Ciao · función "ia" (Supabase Edge Function)
// Hace de puente entre la app y Gemini.
// Coste controlado: modelo barato para lo simple, tope de tamaño y de respuesta, como mucho
// 15 consultas por persona y minuto y el límite diario del restaurante (script 9), y un tiempo
// máximo por consulta (120 s) con reintentos acotados (3 vueltas como mucho). La clave de Gemini vive aquí, en el
// servidor (secreto GEMINI_API_KEY), y nunca llega a la app ni a GitHub.
// Solo responde a usuarios que han entrado y pertenecen al restaurante,
// y respeta el límite diario de consultas de cada restaurante.

const CLAVE = Deno.env.get("GEMINI_API_KEY") || "";
const SB_URL = Deno.env.get("SUPABASE_URL") || "";
const API = "https://generativelanguage.googleapis.com/v1beta/models/";
// Modelos por orden de preferencia. Si uno no existe o está saturado, se prueba el siguiente.
// Para fijar uno concreto, guarda el secreto GEMINI_MODEL con su nombre.
const MODELOS = [Deno.env.get("GEMINI_MODEL") || "", "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-3.5-flash"]
  .filter((m, i, a) => m && a.indexOf(m) === i);
let preferido = 0;
// Modelos que se han quedado colgados hace poco: se prueban los últimos durante diez minutos
const lento = {};
// Coste: lo simple (agrupar productos, emparejar ingredientes, el chat) va con el modelo «lite», que es
// el más barato; leer documentos (albaranes, escandallos en foto) empieza por el más preciso.
const esLite = (m) => /lite/.test(m);
const ordenPara = (nivel) =>
  nivel === 'alto' ? MODELOS.filter((m) => !esLite(m)).concat(MODELOS.filter(esLite))
  : nivel === 'simple' ? MODELOS.filter(esLite).concat(MODELOS.filter((m) => !esLite(m)))
  : MODELOS;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const textoDe = (j) => {
  const c = j && Array.isArray(j.candidates) ? j.candidates[0] : null;
  const ps = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
  return ps.map((p) => (p && !p.thought && typeof p.text === "string" ? p.text : "")).join("");
};
const errorDe = (j, status) => {
  if (status === 429) return "La IA ha llegado a su límite de uso por ahora. Prueba en unos minutos.";
  const m = j && j.error && j.error.message;
  if (status === 503 || status === 504 || (m && /overloaded|high demand|unavailable|try again later/i.test(m))) {
    return "La IA de Google está saturada en este momento. No es un fallo de la app ni de tu archivo: espera un par de minutos y vuelve a intentarlo.";
  }
  if (m && /api key/i.test(m)) return "La clave de Gemini no es válida. Revisa el secreto GEMINI_API_KEY en Supabase.";
  if (j && j.promptFeedback && j.promptFeedback.blockReason) return "La IA no pudo responder a esa petición.";
  return "La IA no pudo responder" + (m ? ": " + String(m).slice(0, 300) : ".");
};

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const saturada = () => new Response(JSON.stringify({ error: { message: "unavailable" } }), { status: 503 });

// Llama a Gemini probando los modelos en orden. Devuelve la primera respuesta válida.
// Si Google está saturado (503) o un modelo se queda colgado, se pasa al siguiente y,
// tras probarlos todos, se espera un poco y se da otra vuelta. Todo dentro de un tiempo
// máximo, para contestar antes de que Supabase corte la función (150 s).
async function gemini(cuerpo, enDirecto, nivel = '') {
  const colgado = (m) => (lento[m] > Date.now() ? 1 : 0);
  const LISTA = ordenPara(nivel).slice().sort((a, b) => colgado(a) - colgado(b)), fija = nivel === 'alto' || nivel === 'simple';
  // Lo que se espera a cada modelo antes de pasar al siguiente
  const tope = enDirecto ? 30000 : nivel === 'simple' ? 22000 : nivel === 'alto' ? 40000 : 75000;
  const fin = Date.now() + 120000;
  let ultima = null;
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    let saturado = false;
    for (let k = 0; k < LISTA.length; k++) {
      const queda = fin - Date.now();
      if (queda < 4000) return ultima || saturada();
      const i = fija ? k : (preferido + k) % LISTA.length;
      const corte = new AbortController();
      // En directo solo se espera a que empiece a contestar; en una respuesta entera, a que termine.
      const reloj = setTimeout(() => corte.abort(), Math.min(queda, tope));
      const t0 = Date.now();
      let r;
      try {
        r = await fetch(API + LISTA[i] + (enDirecto ? ":streamGenerateContent?alt=sse" : ":generateContent"), {
          method: "POST",
          headers: { "x-goog-api-key": CLAVE, "Content-Type": "application/json" },
          body: JSON.stringify(cuerpo),
          signal: corte.signal,
        });
      } catch (_e) {
        r = saturada(); // se colgó o se cortó: cuenta como saturado
        if (Date.now() - t0 >= tope - 500) lento[LISTA[i]] = Date.now() + 600000;
      }
      clearTimeout(reloj);
      // Para medir en los registros qué modelo contesta y cuánto tarda (sin datos de nadie)
      console.log(JSON.stringify({ ia: nivel || "normal", modelo: LISTA[i], ms: Date.now() - t0, estado: r.status }));
      if (r.ok) { if (!fija) preferido = i; return r; }
      if (!ultima || r.status !== 404) ultima = r; // si todos fallan, se informa del fallo más útil
      if (r.status === 503 || r.status === 500) saturado = true;
      // 404: el modelo no existe. 429, 500 y 503: sin cupo o saturado. En esos casos se prueba otro.
      else if (r.status !== 404 && r.status !== 429) return r;
    }
    if (!saturado) break; // sin cupo o sin modelos: repetir no arregla nada
    if (fin - Date.now() < 12000) break;
    await espera(2500 * (vuelta + 1));
  }
  return ultima;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    if (!CLAVE) return json({ error: "Falta guardar la clave GEMINI_API_KEY en los secretos de Supabase." }, 500);

    // 1. Quién llama: tiene que ser un usuario con sesión iniciada.
    const auth = req.headers.get("Authorization") || "", apikey = req.headers.get("apikey") || "";
    if (!auth.startsWith("Bearer ") || !apikey) return json({ error: "Entra con tu cuenta para usar la IA." }, 401);
    const cab = { Authorization: auth, apikey };
    const ru = await fetch(SB_URL + "/auth/v1/user", { headers: cab });
    if (!ru.ok) return json({ error: "Tu sesión ha caducado. Sal y vuelve a entrar." }, 401);
    const usuario = await ru.json();

    // 2. Qué pide y si pertenece a ese restaurante.
    const b = await req.json().catch(() => null);
    if (!b || typeof b.texto !== "string" || !b.texto.trim()) return json({ error: "Petición vacía." }, 400);
    if (!/^[0-9a-f-]{36}$/i.test(String(b.rid || "")) || !/^[0-9a-f-]{36}$/i.test(String(usuario.id || ""))) return json({ error: "Restaurante no válido." }, 400);
    const rm = await fetch(SB_URL + "/rest/v1/miembros?select=rol&restaurante_id=eq." + b.rid + "&user_id=eq." + usuario.id, { headers: cab });
    const filas = rm.ok ? await rm.json() : [];
    if (!Array.isArray(filas) || !filas.length) return json({ error: "No tienes acceso a este restaurante." }, 403);

    // 3. Cupo diario del restaurante: la base de datos suma una consulta y dice si queda margen.
    //    Si esa parte aún no está instalada (script 4), se deja pasar.
    const rc = await fetch(SB_URL + "/rest/v1/rpc/contar_ia", {
      method: "POST",
      headers: { ...cab, "Content-Type": "application/json" },
      body: JSON.stringify({ p_rid: b.rid }),
    });
    if (rc.ok && (await rc.json().catch(() => true)) === false) {
      return json({ error: "Este restaurante ha llegado a su límite de consultas a la IA por hoy. Mañana se renueva; el administrador puede ampliarlo en Menú › Usuarios." }, 429);
    }

    // 4. Petición a Gemini.
    const imgs = (Array.isArray(b.imagenes) ? b.imagenes : []).slice(0, 4)
      .filter((i) => i && typeof i.data === "string" && /^image\/(jpeg|png|webp)$/.test(i.mime));
    // Tope de tamaño: nadie necesita mandar más de ~120.000 letras en una consulta
    if (b.texto.length > 120000) return json({ error: "La consulta es demasiado larga. Divide el documento en partes." }, 413);
    const nivel = b.nivel === "alto" || b.nivel === "simple" ? b.nivel : "";
    const partes = [{ text: b.texto }, ...imgs.map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } }))];
    const cuerpo = { contents: [{ role: "user", parts: partes }] };

    if (b.modo === "json") {
      const ajustes = { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 32768 };
      // Leer un documento es copiar lo que pone: con poco «razonamiento» responde mucho antes
      const rapido = imgs.length ? { ...ajustes, thinkingConfig: { thinkingLevel: "low" } } : ajustes;
      let r = await gemini({ ...cuerpo, generationConfig: rapido }, false, nivel);
      if (r.status === 400 && rapido !== ajustes) r = await gemini({ ...cuerpo, generationConfig: ajustes }, false, nivel);
      if (r.status === 400) r = await gemini(cuerpo, false, nivel); // por si algún ajuste opcional no se acepta
      const j = await r.json().catch(() => null);
      if (!r.ok) return json({ error: errorDe(j, r.status) }, r.status === 429 ? 429 : r.status === 503 || r.status === 500 ? 503 : 502);
      const t = textoDe(j);
      if (!t) return json({ error: errorDe(j, 200) }, 502);
      return json({ text: t });
    }

    // Chat: la respuesta se envía a la app según se va escribiendo.
    const r = await gemini({ ...cuerpo, generationConfig: { maxOutputTokens: 8192 } }, true, nivel || "simple");
    if (!r.ok || !r.body) {
      const j = await r.json().catch(() => null);
      return json({ error: errorDe(j, r.status) }, r.status === 429 ? 429 : r.status === 503 || r.status === 500 ? 503 : 502);
    }
    const dec = new TextDecoder(), enc = new TextEncoder(), lector = r.body.getReader();
    const salida = new ReadableStream({
      async start(c) {
        let buf = "", n = 0;
        const linea = (l) => {
          l = l.trim();
          if (!l.startsWith("data:")) return;
          const d = l.slice(5).trim();
          if (!d || d === "[DONE]") return;
          try { const t = textoDe(JSON.parse(d)); if (t) { n++; c.enqueue(enc.encode(t)); } } catch (_e) { /* línea no JSON */ }
        };
        try {
          for (;;) {
            const { done, value } = await lector.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf("\n")) >= 0) { linea(buf.slice(0, i)); buf = buf.slice(i + 1); }
          }
          if (buf) linea(buf);
          if (!n) { // si no llegó texto por partes, se pide la respuesta entera
            const r2 = await gemini({ ...cuerpo, generationConfig: { maxOutputTokens: 8192 } }, false, nivel || "simple"), j2 = await r2.json().catch(() => null);
            c.enqueue(enc.encode((r2.ok && textoDe(j2)) || errorDe(j2, r2.status)));
          }
        } catch (_e) {
          if (!n) c.enqueue(enc.encode("Se cortó la conexión con la IA. Vuelve a preguntar."));
        }
        c.close();
      },
    });
    return new Response(salida, { headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" } });
  } catch (e) {
    return json({ error: "Error en el servidor de IA: " + String((e && e.message) || e).slice(0, 200) }, 500);
  }
});

/* =====================================================================
   Limpieza y análisis: 10.000 empresas más grandes de Colombia (2021–2025)
   Traducción a JavaScript del notebook de Colab. Todo corre en el navegador.
   Secciones:
     1. Utilidades (formato, estadística, tablas)
     2. Estado y carga del CSV
     3. Pasos de limpieza (0–16)
     4. Interfaz de pasos
     5. Gráficos SVG
     6. Módulo 2: preguntas de análisis
     7. Registro, diccionario y exportación
     8. Módulo 3: contexto y decisiones del negocio
   ===================================================================== */
"use strict";

/* ---------------------------------------------------------------------
   1. UTILIDADES
   --------------------------------------------------------------------- */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const NF = (d = 0) => new Intl.NumberFormat("es-CO", { minimumFractionDigits: d, maximumFractionDigits: d });
const fInt = (n) => NF(0).format(n);
const fNum = (x, d = 2) => (x == null || Number.isNaN(x) ? "—" : NF(d).format(x));
const fPct = (x, d = 0) => (x == null || Number.isNaN(x) ? "—" : NF(d).format(x * 100) + " %");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isNum = (x) => typeof x === "number" && Number.isFinite(x);

/** Cuantil con interpolación lineal (igual que pandas.quantile). Recibe un arreglo ORDENADO. */
function cuantil(ord, q) {
  if (!ord.length) return NaN;
  const pos = (ord.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return ord[lo] + (ord[hi] - ord[lo]) * (pos - lo);
}
const ordenar = (arr) => arr.filter(isNum).sort((a, b) => a - b);
const mediana = (arr) => cuantil(ordenar(arr), 0.5);
const media = (arr) => { const v = arr.filter(isNum); return v.reduce((a, b) => a + b, 0) / v.length; };
const suma = (arr) => arr.reduce((a, b) => a + (isNum(b) ? b : 0), 0);
/** Asimetría ajustada de Fisher-Pearson (la misma que pandas.skew). */
function asimetria(arr) {
  const v = arr.filter(isNum), n = v.length, m = media(v);
  const s = Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1));
  const m3 = v.reduce((a, x) => a + ((x - m) / s) ** 3, 0);
  return (n / ((n - 1) * (n - 2))) * m3;
}
/** Conteo de valores ordenado de mayor a menor: [[valor, n], ...] */
function conteo(arr) {
  const m = new Map();
  for (const v of arr) m.set(v, (m.get(v) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
/** Agrupa filas por una clave y suma una columna: Map(clave -> suma) */
function sumaPor(rows, clave, col) {
  const m = new Map();
  for (const r of rows) m.set(r[clave], (m.get(r[clave]) || 0) + (isNum(r[col]) ? r[col] : 0));
  return m;
}
function describir(rows, cols) {
  const enc = ["estadístico", ...cols];
  const est = cols.map((c) => {
    const o = ordenar(rows.map((r) => r[c]));
    return { n: o.length, media: media(o), min: o[0], q1: cuantil(o, .25), med: cuantil(o, .5), q3: cuantil(o, .75), max: o[o.length - 1] };
  });
  const filas = [["registros", "n", 0], ["media", "media", 4], ["mínimo", "min", 4], ["25 %", "q1", 4], ["mediana", "med", 4], ["75 %", "q3", 4], ["máximo", "max", 4]]
    .map(([lab, k, d]) => [lab, ...est.map((e) => (k === "n" ? fInt(e[k]) : fNum(e[k], d)))]);
  return tabla(enc, filas, { num: cols.map((_, i) => i + 1) });
}
/** Tabla HTML. opts.num = índices de columnas numéricas (alineadas a la derecha). */
function tabla(enc, filas, opts = {}) {
  const num = new Set(opts.num || []);
  const th = enc.map((h, i) => `<th class="${num.has(i) ? "num" : ""}">${esc(h)}</th>`).join("");
  const tb = filas.map((f) => `<tr>${f.map((v, i) => `<td class="${num.has(i) ? "num" : ""}">${opts.html ? v : esc(v)}</td>`).join("")}</tr>`).join("");
  return `<div class="tabla-wrap"${opts.alto ? ` style="max-height:${opts.alto}px"` : ""}><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`;
}
const kpis = (items) => `<div class="kpis">${items.map(([v, l]) => `<div class="kpi"><div class="kpi__v">${v}</div><div class="kpi__l">${esc(l)}</div></div>`).join("")}</div>`;
const tablaConteo = (pares, enc) => tabla(enc, pares.map(([k, n]) => [k, fInt(n)]), { num: [1] });

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 3500);
}
function ocupado(on, txt = "Procesando…") { $("#ocupadoTxt").textContent = txt; $("#ocupado").hidden = !on; }
const pausa = () => new Promise((r) => setTimeout(r, 20));

/* Textos legibles para categorías normalizadas */
const NOMBRE_SECTOR = { COMERCIO: "Comercio", SERVICIOS: "Servicios", MANUFACTURA: "Manufactura", MINERO: "Minero", CONSTRUCCION: "Construcción", AGROPECUARIO: "Agropecuario" };
const NOMBRE_REGION = { "BOGOTA - CUNDINAMARCA": "Bogotá–Cundinamarca", ANTIOQUIA: "Antioquia", "COSTA PACIFICA": "Costa Pacífica", "COSTA ATLANTICA": "Costa Atlántica", "CENTRO - ORIENTE": "Centro-Oriente", "EJE CAFETERO": "Eje Cafetero", "CENTRO - SUR": "Centro-Sur", LLANOS: "Llanos", OTROS: "Otros" };
const nSector = (s) => NOMBRE_SECTOR[s] || s;
const nRegion = (s) => NOMBRE_REGION[s] || s;
/* Color fijo por sector (orden categórico validado; cada sector conserva su color) */
/* Paleta corporativa (validada para daltonismo): azul institucional, dorado, verde azulado, terracota, violeta, oliva */
const COLOR_SECTOR = { COMERCIO: "#2c62a8", SERVICIOS: "#d08c2a", MANUFACTURA: "#2a9d8f", MINERO: "#b5483a", CONSTRUCCION: "#6c5b9e", AGROPECUARIO: "#5c8a3a" };
const AZUL = "#2c62a8";          // serie principal
const AZUL_OSCURO = "#1d3f66";   // valor destacado (el mayor)
const AZUL_MEDIO = "#6f97cf";    // resto de categorías
const GRIS_CONTEXTO = "#b8bec8"; // «Otros» y referencias
const DORADO = "#d08c2a";        // segunda serie

/* ---------------------------------------------------------------------
   2. ESTADO Y CARGA DEL CSV
   --------------------------------------------------------------------- */
const COLS_ORIGINALES = ["NIT", "RAZÓN SOCIAL", "SUPERVISOR", "REGIÓN", "DEPARTAMENTO DOMICILIO", "CIUDAD DOMICILIO", "CIIU", "MACROSECTOR",
  "INGRESOS OPERACIONALES", "GANANCIA (PÉRDIDA)", "TOTAL ACTIVOS", "TOTAL PASIVOS", "TOTAL PATRIMONIO", "Año de Corte"];
const COLS_FIN = ["ingresos_billones", "ganancia_billones", "activos_billones", "pasivos_billones", "patrimonio_billones"];

const S = {
  nombreArchivo: "",
  encabezados: [],
  crudo: [],        // filas originales (objetos con encabezados originales, todo texto)
  df: [],           // filas en proceso de limpieza
  hechos: new Set(),// pasos ejecutados
  resultados: {},   // HTML de resultado por paso
  registro: [],     // {paso, accion, afectadas}
  actual: 0,        // paso visible
  umbral: 0.5,
  limpio: null,     // base final exportable
  diccionario: null,
};

function registrar(paso, accion, afectadas) {
  S.registro.push({ paso, accion, afectadas: Math.round(afectadas) });
  return `<li><b>[${paso}]</b> ${esc(accion)}: <b>${fInt(afectadas)}</b> registros</li>`;
}

/** Parser CSV con soporte de comillas; detecta coma o punto y coma como separador. */
function parsearCSV(texto) {
  if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1);
  const primera = texto.slice(0, texto.indexOf("\n"));
  const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ";" : ",";
  const filas = []; let fila = [], campo = "", q = false;
  for (let i = 0, n = texto.length; i < n; i++) {
    const c = texto[i];
    if (q) {
      if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else q = false; }
      else campo += c;
    } else if (c === '"') q = true;
    else if (c === sep) { fila.push(campo); campo = ""; }
    else if (c === "\n") { fila.push(campo); filas.push(fila); fila = []; campo = ""; }
    else if (c !== "\r") campo += c;
  }
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
  return filas.filter((f) => f.length > 1 || f[0] !== "");
}

async function cargarArchivo(file) {
  if (!file) return;
  const est = $("#estadoCarga");
  ocupado(true, "Leyendo el archivo…"); await pausa();
  try {
    const texto = await file.text();
    const filas = parsearCSV(texto);
    const enc = filas[0].map((h) => h.trim());
    const faltan = COLS_ORIGINALES.filter((c) => !enc.includes(c));
    if (faltan.length) throw new Error(`Faltan columnas esperadas: ${faltan.join(", ")}`);
    S.nombreArchivo = file.name;
    S.encabezados = enc;
    S.crudo = filas.slice(1).map((f) => Object.fromEntries(enc.map((h, i) => [h, f[i] ?? ""])));
    reiniciar(false);
    est.innerHTML = `<span class="ok">✓ ${esc(file.name)}</span> · ${fInt(S.crudo.length)} filas × ${enc.length} columnas cargadas`;
    irATab("limpieza");
    $("#btnTodo").disabled = false; $("#btnReiniciar").disabled = false;
    await ejecutarPaso(0);
  } catch (e) {
    est.innerHTML = `<span class="err">No se pudo cargar el archivo.</span> ${esc(e.message)}`;
  } finally { ocupado(false); }
}

function reiniciar(render = true) {
  S.df = S.crudo.map((r) => ({ ...r }));
  S.hechos = new Set(); S.resultados = {}; S.registro = []; S.limpio = null; S.diccionario = null; S.actual = 0;
  if (render) { renderPasos(); renderDetalle(); }
  limpiarSalidas();
}

/* ---------------------------------------------------------------------
   3. PASOS DE LIMPIEZA
   Cada paso: { n, titulo, que (HTML), porque (HTML), run() -> HTML resultado }
   --------------------------------------------------------------------- */
const normalizar = (t) => {
  if (t == null) return t;
  let s = String(t).toUpperCase().replace(/Ñ/g, "\u0000");      // proteger la Ñ
  s = s.normalize("NFKD").replace(/\p{M}/gu, "").replace(/\u0000/g, "Ñ");
  return s.replace(/\s+/g, " ").trim();
};
const aNumero = (s) => { const v = parseFloat(String(s).replace(/[$\s,]/g, "")); return Number.isFinite(v) ? v : NaN; };

const SECCIONES_CIIU = [[1, 3, "A - Agropecuario, silvicultura y pesca"], [5, 9, "B - Minas y canteras"], [10, 33, "C - Industria manufacturera"],
  [35, 35, "D - Electricidad y gas"], [36, 39, "E - Agua y saneamiento"], [41, 43, "F - Construcción"], [45, 47, "G - Comercio"],
  [49, 53, "H - Transporte y almacenamiento"], [55, 56, "I - Alojamiento y comida"], [58, 63, "J - Información y comunicaciones"],
  [64, 66, "K - Financieras y seguros"], [68, 68, "L - Inmobiliarias"], [69, 75, "M - Profesionales y técnicas"], [77, 82, "N - Servicios administrativos"],
  [84, 84, "O - Administración pública"], [85, 85, "P - Educación"], [86, 88, "Q - Salud y asistencia social"], [90, 93, "R - Artes y entretenimiento"],
  [94, 96, "S - Otros servicios"], [97, 98, "T - Hogares empleadores"], [99, 99, "U - Organizaciones extraterritoriales"]];
const seccionCiiu = (d) => (SECCIONES_CIIU.find(([a, b]) => d >= a && d <= b) || [0, 0, "Sin clasificar"])[2];

const REGION_POR_DEPTO = {
  ANTIOQUIA: "ANTIOQUIA", "BOGOTA D.C.": "BOGOTA - CUNDINAMARCA", CUNDINAMARCA: "BOGOTA - CUNDINAMARCA",
  ATLANTICO: "COSTA ATLANTICA", BOLIVAR: "COSTA ATLANTICA", CESAR: "COSTA ATLANTICA", CORDOBA: "COSTA ATLANTICA", "LA GUAJIRA": "COSTA ATLANTICA",
  MAGDALENA: "COSTA ATLANTICA", SUCRE: "COSTA ATLANTICA", "SAN ANDRES Y PROVIDENCIA": "COSTA ATLANTICA",
  CAUCA: "COSTA PACIFICA", CHOCO: "COSTA PACIFICA", "NARIÑO": "COSTA PACIFICA", "VALLE DEL CAUCA": "COSTA PACIFICA",
  BOYACA: "CENTRO - ORIENTE", "NORTE DE SANTANDER": "CENTRO - ORIENTE", SANTANDER: "CENTRO - ORIENTE",
  CALDAS: "EJE CAFETERO", QUINDIO: "EJE CAFETERO", RISARALDA: "EJE CAFETERO",
  HUILA: "CENTRO - SUR", TOLIMA: "CENTRO - SUR", CAQUETA: "CENTRO - SUR", PUTUMAYO: "CENTRO - SUR", AMAZONAS: "CENTRO - SUR",
  META: "LLANOS", CASANARE: "LLANOS", ARAUCA: "LLANOS", GUAVIARE: "LLANOS", VAUPES: "LLANOS", VICHADA: "LLANOS",
  GUAINIA: "OTROS",
};

const PASOS = [
  /* ---------- 0 ---------- */
  {
    n: 0, titulo: "Carga del archivo",
    que: `<p>El archivo se lee <strong>todo como texto</strong>, sin dejar que el programa adivine los tipos. Así cada conversión queda bajo control y documentada (por ejemplo, el NIT <code>"899,999,068"</code> o el año <code>"2,025"</code>).</p>
          <p>Se trabaja sobre una <strong>copia</strong>: el original queda intacto para comparar al final.</p>`,
    porque: `Leer todo como texto evita conversiones automáticas erróneas: un NIT tratado como número pierde ceros y un CIIU <code>0610</code> se vuelve <code>610</code>.`,
    run() {
      const enc = S.encabezados;
      const muestra = S.crudo.slice(0, 5).map((r) => enc.map((h) => r[h]));
      return kpis([[fInt(S.crudo.length), "filas"], [enc.length, "columnas"], [esc(S.nombreArchivo), "archivo"]]) +
        `<h3>Primeras 5 filas (tal como vienen)</h3>` + tabla(enc, muestra);
    },
  },
  /* ---------- 1 ---------- */
  {
    n: 1, titulo: "Diagnóstico inicial y justificación de métodos",
    que: `<p>Antes de modificar nada se revisan la estructura, los nulos, los duplicados, las categorías y la <strong>distribución de las cifras</strong>. Con eso se decide qué limpieza hace falta y con qué método.</p>`,
    porque: `<p>El método se elige según el <strong>tipo de variable</strong> y su <strong>distribución</strong>. En ningún caso se inventan datos financieros de empresas reales.</p>
      <ul>
        <li><strong>No se imputa con media ni mediana.</strong> Si no hay nulos, no hay nada que imputar. Los ceros por redondeo tampoco se imputan: el valor real existe pero se desconoce. La media está inflada por las empresas gigantes, y la mediana de la ganancia es 0, así que imputar con ella no corrige nada. Esos registros se <strong>marcan</strong> con un indicador (flag).</li>
        <li><strong>Moda</strong> solo para variables <strong>categóricas</strong> (la región de cada departamento), donde la media y la mediana no existen.</li>
        <li><strong>Mediana y cuartiles (IQR)</strong> para resumir y detectar atípicos, porque la asimetría es extrema. La media y el z-score se distorsionan con las gigantes.</li>
        <li><strong>Logaritmo</strong> de los ingresos para la regla IQR. Sin él, miles de empresas normales quedarían marcadas como atípicas.</li>
      </ul>`,
    run() {
      const d = S.df, enc = S.encabezados;
      const nulos = enc.map((c) => [c, d.filter((r) => r[c] == null || String(r[c]).trim() === "").length]);
      const dupFilas = d.length - new Set(d.map((r) => enc.map((c) => r[c]).join("\u0001"))).size;
      const dupNitAnio = d.length - new Set(d.map((r) => r["NIT"] + "|" + r["Año de Corte"])).size;
      const nits = new Set(d.map((r) => r["NIT"])).size;
      const evid = ["INGRESOS OPERACIONALES", "GANANCIA (PÉRDIDA)", "TOTAL ACTIVOS"].map((c) => {
        const v = d.map((r) => aNumero(r[c]));
        const me = media(v), md = mediana(v);
        return [c, fNum(me, 4), fNum(md, 4), md ? NF(1).format(me / md) + "×" : "—", fNum(asimetria(v), 1), fPct(v.filter((x) => x === 0).length / v.length, 1)];
      });
      return kpis([[fInt(d.length), "filas"], [fInt(nulos.reduce((a, [, n]) => a + n, 0)), "valores nulos"], [fInt(dupFilas), "filas duplicadas"],
          [fInt(dupNitAnio), "duplicados NIT + año"], [fInt(nits), "empresas (NIT) únicas"]]) +
        `<div class="grid2">
          <div><h4>Registros por año</h4>${tablaConteo(conteo(d.map((r) => r["Año de Corte"])).sort((a, b) => a[0].localeCompare(b[0])), ["Año de Corte", "registros"])}</div>
          <div><h4>Supervisor</h4>${tablaConteo(conteo(d.map((r) => r["SUPERVISOR"])), ["SUPERVISOR", "registros"])}</div>
          <div><h4>Región (original)</h4>${tablaConteo(conteo(d.map((r) => r["REGIÓN"])), ["REGIÓN", "registros"])}</div>
          <div><h4>Macrosector</h4>${tablaConteo(conteo(d.map((r) => r["MACROSECTOR"])), ["MACROSECTOR", "registros"])}</div>
        </div>
        <h3>Evidencia para elegir el método: media vs. mediana y asimetría</h3>
        ${tabla(["variable", "media", "mediana", "media / mediana", "asimetría (skew)", "% valores = 0"], evid, { num: [1, 2, 3, 4, 5] })}
        <div class="caja caja--aviso"><h3>Lectura</h3>Una asimetría mayor que 1 ya indica una distribución sesgada; aquí es extrema. La media está varias veces por encima de la mediana, así que no representa a la empresa típica. El alto porcentaje de ceros en la ganancia viene del redondeo de la fuente (paso 11).</div>`;
    },
  },
  /* ---------- 2 ---------- */
  {
    n: 2, titulo: "Renombrar columnas",
    que: `<p>Los nombres originales tienen tildes, espacios y paréntesis (<code>GANANCIA (PÉRDIDA)</code>). Se pasan a <code>snake_case</code> sin tildes. Las cifras llevan el sufijo <code>_billones</code> para dejar explícita la unidad: <strong>billones de pesos colombianos (COP)</strong>.</p>`,
    porque: `Nombres sin espacios ni tildes evitan errores al escribir código. El sufijo de unidad impide confundir billones con millones al interpretar los resultados.`,
    run() {
      const mapa = { NIT: "nit", "RAZÓN SOCIAL": "razon_social", SUPERVISOR: "supervisor", "REGIÓN": "region_original", "DEPARTAMENTO DOMICILIO": "departamento",
        "CIUDAD DOMICILIO": "ciudad", CIIU: "ciiu", MACROSECTOR: "macrosector", "INGRESOS OPERACIONALES": "ingresos_billones",
        "GANANCIA (PÉRDIDA)": "ganancia_billones", "TOTAL ACTIVOS": "activos_billones", "TOTAL PASIVOS": "pasivos_billones",
        "TOTAL PATRIMONIO": "patrimonio_billones", "Año de Corte": "anio" };
      S.df = S.df.map((r) => { const o = {}; for (const [a, b] of Object.entries(mapa)) o[b] = r[a]; return o; });
      return `<ul class="log">${registrar(2, "Columnas renombradas a snake_case", S.df.length)}</ul>` +
        tabla(["nombre original", "nombre nuevo"], Object.entries(mapa));
    },
  },
  /* ---------- 3 ---------- */
  {
    n: 3, titulo: "Convertir cifras financieras a número",
    que: `<p>Las cifras vienen como texto con formato de moneda: <code>"$ 100.59"</code>, <code>"-$ 0.82"</code>. Se eliminan <code>$</code>, los espacios y la <strong>coma de miles</strong> (en este archivo el punto es el decimal), se conserva el signo negativo y se convierte a número. Lo que no se pueda convertir se reporta.</p>`,
    porque: `Sin esta conversión no se puede sumar, promediar ni graficar. Reportar los valores no convertibles evita que un error de formato pase desapercibido como si fuera un dato faltante.`,
    run() {
      let log = "";
      for (const c of COLS_FIN) {
        let malos = 0;
        for (const r of S.df) { r[c] = aNumero(r[c]); if (Number.isNaN(r[c])) malos++; }
        log += registrar(3, `${c} convertido a número (no convertibles: ${malos})`, S.df.length);
      }
      return `<ul class="log">${log}</ul><h3>Estadísticos descriptivos (billones de COP)</h3>` + describir(S.df, COLS_FIN);
    },
  },
  /* ---------- 4 ---------- */
  {
    n: 4, titulo: "Convertir NIT, año y CIIU",
    que: `<ul>
      <li><code>nit</code>: <code>"899,999,068"</code> → <code>"899999068"</code>. Queda como <strong>texto</strong>, porque es un identificador y no una cantidad.</li>
      <li><code>anio</code>: <code>"2,025"</code> → <code>2025</code> (entero).</li>
      <li><code>ciiu</code>: <code>"4,661"</code> → <code>"4661"</code> y <code>"610"</code> → <code>"0610"</code>, porque el código tiene 4 dígitos y se había perdido el cero inicial.</li>
      <li>Del CIIU se derivan la <strong>división</strong> (2 dígitos) y la <strong>sección</strong> (A–U, según la CIIU Rev. 4 A.C. del DANE).</li></ul>`,
    porque: `Un identificador no se suma ni se promedia, así que guardarlo como texto evita operaciones sin sentido y la pérdida de ceros. La sección CIIU permite agrupar con más detalle que el macrosector.`,
    run() {
      let sinCero = 0;
      for (const r of S.df) {
        r.nit = String(r.nit).replace(/,/g, "").trim();
        r.anio = parseInt(String(r.anio).replace(/,/g, ""), 10);
        const c = String(r.ciiu).replace(/,/g, "").trim();
        if (c.length < 4) sinCero++;
        r.ciiu = c.padStart(4, "0");
        r.ciiu_division = parseInt(r.ciiu.slice(0, 2), 10);
        r.ciiu_seccion = seccionCiiu(r.ciiu_division);
      }
      const log = registrar(4, "CIIU rellenado con cero a la izquierda (4 dígitos)", sinCero) + registrar(4, "NIT y año convertidos; sección CIIU derivada", S.df.length);
      return `<ul class="log">${log}</ul><h3>Registros por sección CIIU</h3>` + tablaConteo(conteo(S.df.map((r) => r.ciiu_seccion)), ["sección CIIU", "registros"]);
    },
  },
  /* ---------- 5 ---------- */
  {
    n: 5, titulo: "Normalizar textos",
    que: `<p>El mismo valor aparece escrito de varias formas (<code>MEDELLÍN</code> / <code>MEDELLIN</code>) y hay razones sociales con espacios dobles. Se pasa todo a <strong>mayúsculas</strong>, se <strong>quitan tildes y diéresis</strong> (conservando la <strong>Ñ</strong>) y se eliminan los espacios sobrantes.</p>`,
    porque: `Si no se normaliza, un mismo municipio cuenta como dos categorías y los conteos y sumas por grupo quedan divididos. La Ñ se conserva porque cambia el nombre (Nariño).`,
    run() {
      let log = "";
      for (const c of ["razon_social", "supervisor", "region_original", "departamento", "ciudad", "macrosector"]) {
        let cambios = 0;
        for (const r of S.df) { const n = normalizar(r[c]); if (n !== r[c]) cambios++; r[c] = n; }
        log += registrar(5, `${c} normalizado`, cambios);
      }
      return `<ul class="log">${log}</ul>`;
    },
  },
  /* ---------- 6 ---------- */
  {
    n: 6, titulo: "Corregir departamentos",
    que: `${tabla(["problema", "corrección"], [
      ["VALLE y VALLE DEL CAUCA", "→ VALLE DEL CAUCA"], ["GUAJIRA y LA GUAJIRA", "→ LA GUAJIRA"], ["NARINO (sin Ñ) y NARIÑO", "→ NARIÑO"],
      ["ARMENIA registrado como departamento", "→ QUINDIO"], ["VALLEDUPAR registrado como departamento", "→ CESAR"],
      ["MONTERIA (depto) y CORDOBA (ciudad) invertidos", "→ departamento CORDOBA, ciudad MONTERIA"]])}
      <p>Al final deben quedar 33 departamentos (32 + Bogotá D.C.).</p>`,
    porque: `Son errores de captura verificables (una ciudad no puede ser un departamento), así que se corrigen con una <strong>tabla fija y explícita</strong> y no con reglas automáticas. Así cada corrección es trazable.`,
    run() {
      let n1 = 0, n2 = 0, n3 = 0;
      const ciudadDepto = { ARMENIA: "QUINDIO", VALLEDUPAR: "CESAR" };
      const variantes = { VALLE: "VALLE DEL CAUCA", GUAJIRA: "LA GUAJIRA", NARINO: "NARIÑO" };
      for (const r of S.df) {
        if (r.departamento === "MONTERIA" && r.ciudad === "CORDOBA") { r.departamento = "CORDOBA"; r.ciudad = "MONTERIA"; n1++; }
        if (ciudadDepto[r.departamento]) { r.departamento = ciudadDepto[r.departamento]; n2++; }
        if (variantes[r.departamento]) { r.departamento = variantes[r.departamento]; n3++; }
      }
      const deptos = [...new Set(S.df.map((r) => r.departamento))].sort();
      const log = registrar(6, "Departamento/ciudad invertidos (Montería-Córdoba)", n1) + registrar(6, "Ciudad registrada como departamento", n2) + registrar(6, "Variantes de nombre de departamento unificadas", n3);
      return `<ul class="log">${log}</ul>` + kpis([[deptos.length, "departamentos únicos"]]) + `<div class="chips">${deptos.map((d) => `<span class="chip">${esc(d)}</span>`).join("")}</div>`;
    },
  },
  /* ---------- 7 ---------- */
  {
    n: 7, titulo: "Corregir ciudades",
    que: `<ul><li>Al quitar las tildes (paso 5) se unieron las ciudades duplicadas (<code>APARTADÓ</code> / <code>APARTADO</code>).</li>
      <li><code>BOGOTA, D.C.</code> → <code>BOGOTA D.C.</code>, para que coincida con el departamento.</li>
      <li>Los registros con ciudad <code>ANTIOQUIA</code> se <strong>marcan</strong> como ambiguos y no se modifican.</li></ul>`,
    porque: `Cuando no hay forma de saber el valor correcto (¿qué municipio de Antioquia?), corregir sería inventar. Por eso se marca con un flag y se deja la decisión al análisis.`,
    run() {
      const antes = new Set(S.crudo.map((r) => r["CIUDAD DOMICILIO"])).size;
      let nb = 0, na = 0;
      for (const r of S.df) {
        if (r.ciudad === "BOGOTA, D.C.") { r.ciudad = "BOGOTA D.C."; nb++; }
        r.flag_ciudad_ambigua = r.ciudad === "ANTIOQUIA"; if (r.flag_ciudad_ambigua) na++;
      }
      const despues = new Set(S.df.map((r) => r.ciudad)).size;
      return `<ul class="log">${registrar(7, "BOGOTA, D.C. -> BOGOTA D.C.", nb)}${registrar(7, "Ciudad = 'ANTIOQUIA' marcada como ambigua (no se modifica)", na)}</ul>` +
        kpis([[fInt(antes), "ciudades únicas antes"], [fInt(despues), "ciudades únicas después"], [fInt(antes - despues), "variantes unificadas"]]);
    },
  },
  /* ---------- 8 ---------- */
  {
    n: 8, titulo: "Unificar regiones",
    que: `<p>La región original es inconsistente: <code>REGIÓN CARIBE</code> y <code>COSTA ATLÁNTICA</code> se usan para los mismos departamentos, y muchas empresas de Huila, Tolima o Meta aparecen como <code>OTROS</code>. La región se <strong>recalcula a partir del departamento</strong> con una tabla fija. La original se conserva en <code>region_original</code> como trazabilidad.</p>`,
    porque: `La región es una variable <strong>categórica</strong>, así que se usa la <strong>moda</strong>: cada departamento recibe la región que la propia fuente le asigna con más frecuencia, sin contar <code>OTROS</code>. La media y la mediana no aplican a categorías, y la moda basa la corrección en los datos y no en una opinión.`,
    run() {
      let cambios = 0; const sinMapa = new Set();
      for (const r of S.df) {
        r.region = REGION_POR_DEPTO[r.departamento];
        if (!r.region) { sinMapa.add(r.departamento); r.region = "OTROS"; }
        if (r.region !== r.region_original) cambios++;
      }
      const origs = [...new Set(S.df.map((r) => r.region_original))].sort();
      const nuevas = [...new Set(S.df.map((r) => r.region))].sort();
      const ct = new Map(); for (const r of S.df) { const k = r.region_original + "|" + r.region; ct.set(k, (ct.get(k) || 0) + 1); }
      const filas = origs.map((o) => [o, ...nuevas.map((nv) => (ct.get(o + "|" + nv) ? fInt(ct.get(o + "|" + nv)) : ""))]);
      return `<ul class="log">${registrar(8, "Región recalculada desde el departamento", cambios)}</ul>` +
        (sinMapa.size ? `<div class="caja caja--aviso">Departamentos sin región en la tabla (asignados a OTROS): ${esc([...sinMapa].join(", "))}</div>` : "") +
        `<h3>Región original (filas) vs. región corregida (columnas)</h3>` + tabla(["original \\ corregida", ...nuevas], filas, { num: nuevas.map((_, i) => i + 1) });
    },
  },
  /* ---------- 9 ---------- */
  {
    n: 9, titulo: "Consistencia por empresa (NIT) entre años",
    que: `<ul><li>Hay NIT con más de una razón social (cambios de nombre, S.A. → S.A.S.). Se crea <code>razon_social_actual</code> con el <strong>nombre del año más reciente</strong>.</li>
      <li>Los NIT que cambian de <strong>macrosector</strong> o de <strong>región</strong> entre años <strong>no se modifican</strong>: se marcan con flags.</li></ul>`,
    porque: `Para el nombre se usa el <strong>valor más reciente</strong> y no la moda: los cambios de nombre son hechos legales, y la moda podría devolver un nombre que ya no existe. Los cambios de sector o región pueden ser reales (traslado de domicilio, cambio de actividad); imponer la moda borraría información verdadera.`,
    run() {
      const ult = new Map(), secs = new Map(), regs = new Map();
      for (const r of S.df) {
        const u = ult.get(r.nit); if (!u || r.anio > u.anio) ult.set(r.nit, { anio: r.anio, nombre: r.razon_social });
        (secs.get(r.nit) || secs.set(r.nit, new Set()).get(r.nit)).add(r.macrosector);
        (regs.get(r.nit) || regs.set(r.nit, new Set()).get(r.nit)).add(r.region);
      }
      let difNombre = 0, fm = 0, fr = 0;
      for (const r of S.df) {
        r.razon_social_actual = ult.get(r.nit).nombre; if (r.razon_social !== r.razon_social_actual) difNombre++;
        r.flag_cambio_macrosector = secs.get(r.nit).size > 1; if (r.flag_cambio_macrosector) fm++;
        r.flag_cambio_region = regs.get(r.nit).size > 1; if (r.flag_cambio_region) fr++;
      }
      const nitM = [...secs.values()].filter((s) => s.size > 1).length, nitR = [...regs.values()].filter((s) => s.size > 1).length;
      const multiNombre = new Map(); for (const r of S.df) (multiNombre.get(r.nit) || multiNombre.set(r.nit, new Set()).get(r.nit)).add(r.razon_social);
      const nitN = [...multiNombre.values()].filter((s) => s.size > 1).length;
      return `<ul class="log">${registrar(9, "Registros cuyo nombre difiere del nombre actual", difNombre)}${registrar(9, `flag_cambio_macrosector (NIT: ${nitM})`, fm)}${registrar(9, `flag_cambio_region (NIT: ${nitR})`, fr)}</ul>` +
        kpis([[fInt(nitN), "NIT con más de un nombre"], [fInt(nitM), "NIT que cambian de macrosector"], [fInt(nitR), "NIT que cambian de región"]]);
    },
  },
  /* ---------- 10 ---------- */
  {
    n: 10, titulo: "Validar la ecuación contable",
    que: `<p><strong>Activos = Pasivos + Patrimonio.</strong> Se acepta una diferencia de hasta 0,02 billones por el redondeo a dos decimales. Las filas que no cumplan quedan marcadas en <code>flag_ecuacion_contable</code>.</p>`,
    porque: `Es una validación de coherencia interna. Si las cifras cuadran, los indicadores calculados con ellas son consistentes; si no cuadran, la fila se marca en lugar de eliminarse.`,
    run() {
      let n = 0;
      for (const r of S.df) { r.flag_ecuacion_contable = Math.abs(r.activos_billones - (r.pasivos_billones + r.patrimonio_billones)) > 0.02; if (r.flag_ecuacion_contable) n++; }
      return `<ul class="log">${registrar(10, "Filas que NO cumplen Activos = Pasivos + Patrimonio", n)}</ul>` +
        (n === 0 ? `<div class="caja caja--ok"><h3>✓ Todas las filas cumplen la ecuación contable</h3>Las cifras son internamente coherentes.</div>` : `<div class="caja caja--aviso">${fInt(n)} filas no cumplen y quedan marcadas para revisión.</div>`);
    },
  },
  /* ---------- 11 ---------- */
  {
    n: 11, titulo: "Marcar problemas de precisión (redondeo)",
    que: `<p><strong>Es el hallazgo más importante de la base.</strong> Las cifras están en billones con solo 2 decimales: cualquier valor menor a 0,005 billones (<strong>5.000 millones de COP</strong>) se registra como <code>0.00</code>.</p>
      <ul><li>Se marcan los ceros por redondeo (<code>flag_*_cero_redondeo</code>).</li>
      <li><code>ratios_confiables</code> = ingresos y activos ≥ <strong>umbral</strong> (ajustable arriba). Con 0,5 billones, el error máximo del margen por redondeo es de ±1 punto porcentual.</li></ul>`,
    porque: `<strong>No se imputa con media, mediana ni moda</strong>, porque el valor real no se puede recuperar. La media asignaría utilidades irreales (está inflada por las gigantes). La mediana de la ganancia es 0, así que no corrige nada, y en otros grupos daría un valor positivo a empresas que podrían estar en pérdida. <strong>Tampoco se eliminan filas</strong>: sería perder cerca del 70 % de la base. El flag permite que cada análisis elija el subconjunto adecuado.`,
    run() {
      let log = "";
      for (const c of COLS_FIN) {
        const f = `flag_${c.replace("_billones", "")}_cero_redondeo`; let n = 0;
        for (const r of S.df) { r[f] = r[c] === 0; if (r[f]) n++; }
        log += registrar(11, `${c} = 0 (cero por redondeo)`, n);
      }
      let nc = 0, ingConf = 0, ingTot = 0;
      for (const r of S.df) {
        r.ratios_confiables = r.ingresos_billones >= S.umbral && r.activos_billones >= S.umbral;
        ingTot += r.ingresos_billones; if (r.ratios_confiables) { nc++; ingConf += r.ingresos_billones; }
      }
      log += registrar(11, `Registros con ratios confiables (ingresos y activos ≥ ${S.umbral})`, nc);
      return `<ul class="log">${log}</ul>` + kpis([[fInt(nc), "registros con ratios confiables"], [fPct(nc / S.df.length, 1), "de las filas"], [fPct(ingConf / ingTot, 1), "de los ingresos totales"]]) +
        `<div class="caja caja--aviso"><h3>Recomendación</h3>Si es posible, descarga de nuevo la fuente en millones de COP y vuelve a ejecutar la limpieza. Así el grupo con ratios confiables crece mucho.</div>`;
    },
  },
  /* ---------- 12 ---------- */
  {
    n: 12, titulo: "Crear indicadores financieros",
    que: tabla(["indicador", "fórmula", "se calcula solo si…"], [
      ["margen_neto", "ganancia / ingresos", "ratios_confiables"], ["roa", "ganancia / activos", "ratios_confiables"],
      ["roe", "ganancia / patrimonio", "ratios_confiables y patrimonio > 0"], ["endeudamiento", "pasivos / activos", "activos > 0"],
      ["tiene_perdida", "ganancia < 0", "siempre (no detecta pérdidas < 5.000 millones)"], ["patrimonio_negativo", "patrimonio < 0", "siempre (mismo límite)"]]),
    porque: `Cuando no se cumple la condición, el indicador queda <strong>vacío (NaN)</strong> y no en 0. Un 0 % falso, causado por el redondeo, bajaría artificialmente la rentabilidad del sector; un vacío simplemente queda fuera de los cálculos.`,
    run() {
      for (const r of S.df) {
        const c = r.ratios_confiables;
        r.margen_neto = c ? r.ganancia_billones / r.ingresos_billones : NaN;
        r.roa = c ? r.ganancia_billones / r.activos_billones : NaN;
        r.roe = c && r.patrimonio_billones > 0 ? r.ganancia_billones / r.patrimonio_billones : NaN;
        r.endeudamiento = r.activos_billones > 0 ? r.pasivos_billones / r.activos_billones : NaN;
        r.tiene_perdida = r.ganancia_billones < 0;
        r.patrimonio_negativo = r.patrimonio_billones < 0;
      }
      let log = "";
      for (const c of ["margen_neto", "roa", "roe", "endeudamiento"]) log += registrar(12, `${c} calculado`, S.df.filter((r) => isNum(r[c])).length);
      log += registrar(12, "Registros con pérdida detectable", S.df.filter((r) => r.tiene_perdida).length);
      log += registrar(12, "Registros con patrimonio negativo detectable", S.df.filter((r) => r.patrimonio_negativo).length);
      return `<ul class="log">${log}</ul><h3>Estadísticos de los indicadores</h3>` + describir(S.df, ["margen_neto", "roa", "roe", "endeudamiento"]);
    },
  },
  /* ---------- 13 ---------- */
  {
    n: 13, titulo: "Variables de evolución",
    que: `<ul><li><code>anios_en_top</code>: en cuántos de los 5 años aparece la empresa. <code>en_los_5_anios</code> identifica el <strong>panel balanceado</strong>.</li>
      <li><code>ranking_ingresos</code>: posición en su año (1 = mayor). Los empates por redondeo toman la menor posición.</li>
      <li><code>crecimiento_ingresos</code>: variación frente al <strong>año inmediatamente anterior</strong>, solo si en ese año los ingresos eran ≥ umbral.</li></ul>`,
    porque: `Sin la condición del umbral, pasar de 0,01 a 0,02 billones aparecería como un crecimiento del +100 %, causado solo por el redondeo. Para comparar el crecimiento conviene usar el panel balanceado, porque la composición del top 10.000 cambia cada año.`,
    run() {
      const anios = new Map(), ing = new Map();
      for (const r of S.df) { (anios.get(r.nit) || anios.set(r.nit, new Set()).get(r.nit)).add(r.anio); ing.set(r.nit + "|" + r.anio, r.ingresos_billones); }
      const porAnio = new Map();
      for (const r of S.df) {
        r.anios_en_top = anios.get(r.nit).size; r.en_los_5_anios = r.anios_en_top === 5;
        (porAnio.get(r.anio) || porAnio.set(r.anio, []).get(r.anio)).push(r);
        const prev = ing.get(r.nit + "|" + (r.anio - 1));
        r.crecimiento_ingresos = prev != null && prev >= S.umbral ? r.ingresos_billones / prev - 1 : NaN;
      }
      for (const filas of porAnio.values()) {
        filas.sort((a, b) => b.ingresos_billones - a.ingresos_billones);
        filas.forEach((r, i) => { r.ranking_ingresos = i > 0 && r.ingresos_billones === filas[i - 1].ingresos_billones ? filas[i - 1].ranking_ingresos : i + 1; });
      }
      const log = registrar(13, "Registros de empresas presentes los 5 años", S.df.filter((r) => r.en_los_5_anios).length) +
        registrar(13, "Crecimiento anual de ingresos calculado", S.df.filter((r) => isNum(r.crecimiento_ingresos)).length);
      const dist = conteo([...anios.values()].map((s) => s.size)).sort((a, b) => a[0] - b[0]);
      return `<ul class="log">${log}</ul><h3>Empresas según el número de años en el top</h3>` + tabla(["años en el top", "empresas (NIT)"], dist.map(([a, n]) => [a, fInt(n)]), { num: [1] });
    },
  },
  /* ---------- 14 ---------- */
  {
    n: 14, titulo: "Detectar valores atípicos",
    que: `<p>Los atípicos se buscan sobre el <strong>log10 de los ingresos</strong> con la regla <strong>IQR</strong> (por encima de Q3 + 1,5 × IQR), por año. Se marcan también los ratios extremos: |margen| &gt; 100 %, |ROE| &gt; 200 % o endeudamiento &gt; 1,5.</p>`,
    porque: `Se usa el <strong>IQR</strong> y no el z-score porque el z-score depende de la media y la desviación estándar, que las propias gigantes distorsionan; los cuartiles no se mueven con los extremos. El <strong>logaritmo</strong> vuelve casi simétrica la distribución. <strong>Los atípicos no se eliminan</strong>: son empresas reales (Ecopetrol, EPM) y las más relevantes del ranking.`,
    run() {
      const porAnio = new Map();
      for (const r of S.df) { r.log10_ingresos = Math.log10(r.ingresos_billones); (porAnio.get(r.anio) || porAnio.set(r.anio, []).get(r.anio)).push(r.log10_ingresos); }
      const lim = new Map();
      for (const [a, v] of porAnio) { const o = ordenar(v), q1 = cuantil(o, .25), q3 = cuantil(o, .75); lim.set(a, q3 + 1.5 * (q3 - q1)); }
      let na = 0, ne = 0;
      for (const r of S.df) {
        r.flag_atipico_ingresos = r.log10_ingresos > lim.get(r.anio); if (r.flag_atipico_ingresos) na++;
        r.flag_ratio_extremo = (isNum(r.margen_neto) && Math.abs(r.margen_neto) > 1) || (isNum(r.roe) && Math.abs(r.roe) > 2) || (isNum(r.endeudamiento) && r.endeudamiento > 1.5);
        if (r.flag_ratio_extremo) ne++;
      }
      const ult = Math.max(...porAnio.keys());
      const top = S.df.filter((r) => r.anio === ult && r.flag_atipico_ingresos).sort((a, b) => b.ingresos_billones - a.ingresos_billones).slice(0, 10)
        .map((r) => [r.razon_social_actual, nSector(r.macrosector), fNum(r.ingresos_billones, 2)]);
      return `<ul class="log">${registrar(14, "Atípicos de ingresos (IQR sobre log10, por año)", na)}${registrar(14, "Ratios extremos para revisión", ne)}</ul>` +
        `<h3>Atípicos de mayor ingreso en ${ult} (se conservan)</h3>` + tabla(["empresa", "macrosector", "ingresos (billones)"], top, { num: [2] });
    },
  },
  /* ---------- 15 ---------- */
  {
    n: 15, titulo: "Resumen de calidad: antes y después",
    que: `<p>Comparación de la base original con la base limpia y registro completo de las acciones ejecutadas.</p>`,
    porque: `El resumen documenta el efecto de la limpieza y sirve como evidencia en el README: <strong>no se eliminó ninguna fila</strong>, solo se corrigió, normalizó y marcó.`,
    run() {
      const html = resumenCalidad();
      return html + `<h3>Registro de limpieza</h3>` + tablaRegistro();
    },
  },
  /* ---------- 16 ---------- */
  {
    n: 16, titulo: "Exportar base limpia y diccionario",
    que: `<p>Se ordenan las columnas, se genera el <strong>diccionario de datos</strong> y quedan disponibles tres archivos: base limpia, diccionario y registro de limpieza.</p>`,
    porque: `El diccionario y el registro hacen que la base sea <strong>reutilizable y auditable</strong>: cualquier persona entiende qué significa cada columna y qué se hizo con los datos.`,
    run() {
      construirSalidas();
      return kpis([[fInt(S.limpio.filas.length), "filas exportables"], [S.limpio.cols.length, "columnas"]]) +
        `<div class="caja caja--ok"><h3>✓ Limpieza terminada</h3>Ya puedes ir a <strong>2. Preguntas y gráficos</strong>, o descargar los archivos desde <strong>3. Registro y exportación</strong>.</div>` +
        `<div class="exportar"><button class="btn btn--primary" data-export="limpio">Base limpia (.csv)</button><button class="btn" data-export="diccionario">Diccionario (.csv)</button><button class="btn" data-export="registro">Registro (.csv)</button></div>` +
        `<h3 style="margin-top:14px">Diccionario de datos</h3>` + tablaDiccionario();
    },
  },
];

/* ---------------------------------------------------------------------
   4. INTERFAZ DE PASOS
   --------------------------------------------------------------------- */
function renderPasos() {
  $("#listaPasos").innerHTML = PASOS.map((p) => {
    const hecho = S.hechos.has(p.n);
    return `<li><button class="paso ${hecho ? "is-done" : ""} ${S.actual === p.n ? "is-active" : ""}" data-paso="${p.n}">
      <span class="paso__num">${hecho ? "✓" : p.n}</span>
      <span class="paso__txt">${esc(p.titulo)}<span class="paso__estado">${hecho ? "Completado" : "Pendiente"}</span></span></button></li>`;
  }).join("");
}

function renderDetalle() {
  const p = PASOS[S.actual], hecho = S.hechos.has(p.n), hayDatos = S.crudo.length > 0;
  const pendientesAntes = PASOS.filter((x) => x.n < p.n && !S.hechos.has(x.n)).length;
  let botones = "";
  if (hayDatos && !hecho) botones = `<button class="btn btn--primary" data-accion="ejecutar">${pendientesAntes ? `Ejecutar pasos ${PASOS.find((x) => !S.hechos.has(x.n)).n}–${p.n}` : "Ejecutar este paso"}</button>`;
  const nav = `${p.n > 0 ? `<button class="btn btn--sm" data-ir="${p.n - 1}">← Anterior</button>` : ""}${p.n < PASOS.length - 1 ? `<button class="btn btn--sm" data-ir="${p.n + 1}">Siguiente →</button>` : ""}`;
  $("#detallePaso").innerHTML = `
    <div class="detalle__head">
      <div><div class="detalle__kicker">Paso ${p.n} de ${PASOS.length - 1}</div><h2>${esc(p.titulo)}</h2></div>
      <div class="detalle__botones">${botones}${nav}</div>
    </div>
    <h3 style="font-size:14px;margin-top:6px">Qué se hace</h3>${p.que}
    <div class="caja caja--porque"><h3>Por qué este método</h3>${p.porque}</div>
    <div class="resultado">${hecho ? `<h3>Resultado</h3>${S.resultados[p.n]}` : hayDatos ? `<p class="muted">Ejecuta el paso para ver el resultado.</p>` : `<p class="muted">Carga el archivo CSV para comenzar.</p>`}</div>`;
}

async function ejecutarPaso(n) {
  for (const p of PASOS) {
    if (p.n > n) break;
    if (S.hechos.has(p.n)) continue;
    ocupado(true, `Paso ${p.n}: ${p.titulo}…`); await pausa();
    try { S.resultados[p.n] = p.run(); S.hechos.add(p.n); }
    catch (e) { console.error(e); ocupado(false); toast(`Error en el paso ${p.n}: ${e.message}`); return; }
  }
  ocupado(false);
  S.actual = n; renderPasos(); renderDetalle();
  actualizarSalidas();
}

async function cambiarUmbral(v) {
  if (!Number.isFinite(v) || v <= 0) return;
  S.umbral = v;
  if (!S.crudo.length) return;
  const max = Math.max(-1, ...S.hechos);
  const actual = S.actual;
  reiniciar(false);
  if (max >= 0) { await ejecutarPaso(max); S.actual = actual; renderPasos(); renderDetalle(); toast(`Umbral actualizado a ${v} billones: se recalcularon los pasos.`); }
}

/* ---------------------------------------------------------------------
   5. GRÁFICOS SVG (sin librerías)
   --------------------------------------------------------------------- */
function pasoBonito(max, n = 5) {
  const crudo = max / n, mag = 10 ** Math.floor(Math.log10(crudo)), r = crudo / mag;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
}
function ticks(max, n = 5) { const p = pasoBonito(max, n), out = []; for (let v = 0; ; v += p) { out.push(+v.toFixed(10)); if (v >= max - p * 1e-9) break; } return out; }
/* Ancho real de un texto de 12 px (para que las etiquetas no se corten) */
const _ctx = document.createElement("canvas").getContext("2d");
function medir(t) { _ctx.font = getComputedStyle(document.body).fontFamily ? `12px ${getComputedStyle(document.body).fontFamily}` : "12px sans-serif"; return _ctx.measureText(String(t)).width; }
/* Barra con extremo de datos redondeado (4px) y base recta */
function barraH(x, y, w, h, r = 4) { r = Math.min(r, w, h / 2); return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`; }
function barraV(x, y, w, h, r = 4) { r = Math.min(r, h, w / 2); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; }
const ttAttr = (html) => `data-tip="${esc(html)}"`;

/* Cada gráfico se dibuja al ancho real de su contenedor (texto siempre a 12 px) y se redibuja al cambiar el tamaño. */
const GRAFICOS = [];
let _idGraf = 0; // contador global: los módulos 2 y 3 nunca repiten id
function contenedorGrafico(titulo, sub, dibujar, tablaHtml) {
  const id = "g" + (++_idGraf); GRAFICOS.push({ id, dibujar });
  return `<div class="grafico"><div class="grafico__titulo">${esc(titulo)}</div><div class="grafico__sub">${esc(sub)}</div><div class="grafico__lienzo" id="${id}"></div>
    ${tablaHtml ? `<details class="ver-tabla"><summary>Ver datos en tabla</summary>${tablaHtml}</details>` : ""}</div>`;
}

/** Barras horizontales ordenadas. datos: [{etiqueta, valor, texto, tip}] */
function svgBarrasH(datos, { fmtEje = (v) => fInt(v), ancho = 720, colorFn = (d, i) => (i === 0 ? AZUL_OSCURO : AZUL_MEDIO) } = {}) {
  const altoBarra = 22, gap = 10, top = 8, bottom = 28;
  const maxW = ancho * 0.42;
  const recortar = (t) => { if (medir(t) <= maxW) return t; while (t.length > 3 && medir(t + "…") > maxW) t = t.slice(0, -1); return t.trimEnd() + "…"; };
  datos = datos.map((d) => ({ ...d, etiquetaCorta: recortar(d.etiqueta) }));
  const anchoEtq = Math.max(80, ...datos.map((d) => medir(d.etiquetaCorta))) + 14;
  const anchoValor = Math.max(...datos.map((d) => medir(d.texto))) + 14;
  const max = Math.max(...datos.map((d) => d.valor)) || 1;
  const plotW = Math.max(60, ancho - anchoEtq - anchoValor), H = top + datos.length * (altoBarra + gap) + bottom;
  const tk = ticks(max).filter((t) => t <= max * 1.0001);
  const X = (v) => anchoEtq + (v / max) * plotW;
  let s = `<svg viewBox="0 0 ${ancho} ${H}" width="${ancho}" height="${H}" role="img">`;
  for (const t of tk) s += `<line class="svg-grid" x1="${X(t)}" x2="${X(t)}" y1="${top - 4}" y2="${H - bottom}"/><text class="svg-text" x="${X(t)}" y="${H - bottom + 16}" text-anchor="middle">${esc(fmtEje(t))}</text>`;
  datos.forEach((d, i) => {
    const y = top + i * (altoBarra + gap), w = Math.max(0, X(d.valor) - X(0));
    s += `<text class="svg-text" x="${anchoEtq - 8}" y="${y + altoBarra / 2 + 4}" text-anchor="end"><title>${esc(d.etiqueta)}</title>${esc(d.etiquetaCorta)}</text>`;
    s += `<path class="barra" d="${barraH(X(0), y, w, altoBarra)}" fill="${colorFn(d, i)}" ${ttAttr(d.tip)}/>`;
    s += `<text class="svg-valor" x="${X(d.valor) + 6}" y="${y + altoBarra / 2 + 4}">${esc(d.texto)}</text>`;
  });
  s += `<line class="svg-eje" x1="${X(0)}" x2="${X(0)}" y1="${top - 4}" y2="${H - bottom}"/></svg>`;
  return s;
}

/** Barras verticales. datos: [{etiqueta, valor, texto, tip}] */
function svgBarrasV(datos, { fmtEje, ymax, ancho = 720, alto = 300 } = {}) {
  const L = 52, R = 12, T = 22, B = 30, plotW = ancho - L - R, plotH = alto - T - B;
  const tk = ticks(ymax ?? Math.max(...datos.map((d) => d.valor)));
  const top = tk[tk.length - 1], Y = (v) => T + plotH - (v / top) * plotH;
  const banda = plotW / datos.length, bw = Math.min(110, banda * 0.55);
  let s = `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img">`;
  for (const t of tk) s += `<line class="svg-grid" x1="${L}" x2="${ancho - R}" y1="${Y(t)}" y2="${Y(t)}"/><text class="svg-text" x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(fmtEje(t))}</text>`;
  datos.forEach((d, i) => {
    const cx = L + banda * i + banda / 2, x = cx - bw / 2;
    s += `<path class="barra" d="${barraV(x, Y(d.valor), bw, Y(0) - Y(d.valor))}" fill="${AZUL}" ${ttAttr(d.tip)}/>`;
    s += `<text class="svg-valor" x="${cx}" y="${Y(d.valor) - 7}" text-anchor="middle" font-weight="700">${esc(d.texto)}</text>`;
    s += `<text class="svg-text" x="${cx}" y="${alto - B + 18}" text-anchor="middle">${esc(d.etiqueta)}</text>`;
  });
  s += `<line class="svg-eje" x1="${L}" x2="${ancho - R}" y1="${Y(0)}" y2="${Y(0)}"/></svg>`;
  return s;
}

/** Líneas multiserie. series: [{nombre, color, valores:[...]}], x: [etiquetas] */
function svgLineas(series, x, { fmtEje, fmtTip, ancho = 720, alto = 330, ymax, etiquetasDirectas = true, leyenda = true } = {}) {
  const L = 54, R = etiquetasDirectas ? Math.max(...series.map((se) => medir(se.nombre))) + 22 : 18, T = leyenda ? 34 : 18, B = 28, plotW = ancho - L - R, plotH = alto - T - B;
  const max = ymax ?? Math.max(...series.flatMap((s) => s.valores));
  const tk = ticks(max), top = tk[tk.length - 1];
  const X = (i) => L + (x.length === 1 ? plotW / 2 : (i / (x.length - 1)) * plotW), Y = (v) => T + plotH - (v / top) * plotH;
  let s = `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img">`;
  if (leyenda) {
    let lx = L;
    for (const se of series) { s += `<rect x="${lx}" y="6" width="14" height="3" rx="1.5" fill="${se.color}"/><text class="svg-text" x="${lx + 19}" y="11">${esc(se.nombre)}</text>`; lx += 30 + se.nombre.length * 6.8; }
  }
  for (const t of tk) s += `<line class="svg-grid" x1="${L}" x2="${L + plotW}" y1="${Y(t)}" y2="${Y(t)}"/><text class="svg-text" x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(fmtEje(t))}</text>`;
  x.forEach((lab, i) => (s += `<text class="svg-text" x="${X(i)}" y="${alto - B + 18}" text-anchor="middle">${esc(lab)}</text>`));
  s += `<line class="svg-eje" x1="${L}" x2="${L + plotW}" y1="${Y(0)}" y2="${Y(0)}"/>`;
  for (const se of series) {
    s += `<polyline fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${se.valores.map((v, i) => `${X(i)},${Y(v)}`).join(" ")}"/>`;
    se.valores.forEach((v, i) => (s += `<circle cx="${X(i)}" cy="${Y(v)}" r="4" fill="${se.color}" stroke="#fff" stroke-width="2"/>`));
  }
  if (etiquetasDirectas) {
    const ult = series.map((se) => ({ n: se.nombre, y: Y(se.valores[se.valores.length - 1]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ult.length; i++) if (ult[i].y - ult[i - 1].y < 13) ult[i].y = ult[i - 1].y + 13;
    for (const e of ult) s += `<text class="svg-valor" x="${X(x.length - 1) + 10}" y="${e.y + 4}">${esc(e.n)}</text>`;
  }
  // Capa de interacción: columna por cada x con guía vertical y tooltip con todas las series
  const banda = x.length > 1 ? plotW / (x.length - 1) : plotW;
  x.forEach((lab, i) => {
    const filas = series.map((se) => ({ ...se, v: se.valores[i] })).sort((a, b) => b.v - a.v)
      .map((se) => `<div class="fila"><span><span class="sw" style="background:${se.color}"></span>${esc(se.nombre)}</span><b>${esc(fmtTip(se.v))}</b></div>`).join("");
    s += `<g class="svg-col"><line class="svg-guia" x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${Y(0)}"/><rect class="svg-hit" x="${X(i) - banda / 2}" y="${T}" width="${banda}" height="${plotH}" ${ttAttr(`<b>${esc(lab)}</b>${filas}`)}/></g>`;
  });
  return s + `</svg>`;
}

/* Tooltip: un solo elemento flotante para todos los gráficos */
function dibujarGraficos() {
  for (const g of GRAFICOS) {
    const el = document.getElementById(g.id); if (!el) continue;
    const w = Math.floor(el.clientWidth); if (w < 50 || el.dataset.w == w) continue;
    el.dataset.w = w; el.innerHTML = g.dibujar(w);
  }
}

function initTooltip() {
  const tip = $("#tooltip");
  document.addEventListener("mousemove", (e) => {
    const el = e.target.closest?.("[data-tip]");
    if (!el) { tip.hidden = true; return; }
    tip.innerHTML = el.getAttribute("data-tip"); tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > innerHeight - 8) y = e.clientY - h - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  });
  document.addEventListener("scroll", () => (tip.hidden = true), true);
}

/* ---------------------------------------------------------------------
   6. MÓDULO 2: PREGUNTAS DE ANÁLISIS
   Cada pregunta: texto, gráfico recomendado con su justificación,
   controles, botón de ejecución, gráfico y conclusión calculada.
   Usa la base limpia del módulo 1 o un CSV limpio cargado directamente.
   --------------------------------------------------------------------- */
const corto = (t, n = 42) => (String(t).length > n ? String(t).slice(0, n - 1).trimEnd() + "…" : String(t));
const cap1 = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);
const lista = (arr) => (arr.length <= 1 ? arr.join("") : arr.slice(0, -1).join(", ") + " y " + arr[arr.length - 1]);
const tCase = (s) => {
  const t = String(s ?? "").toLowerCase().replace(/(^|[\s(\-–/.])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y|El)\b/g, (w) => w.toLowerCase()).replace(/D\.c\./i, "D.C.");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const TILDES = { Bogota: "Bogotá", Medellin: "Medellín", Atlantico: "Atlántico", Bolivar: "Bolívar", Boyaca: "Boyacá", Caqueta: "Caquetá", Choco: "Chocó",
  Cordoba: "Córdoba", Guainia: "Guainía", Quindio: "Quindío", Vaupes: "Vaupés", Andres: "Andrés", Cucuta: "Cúcuta", Ibague: "Ibagué", Popayan: "Popayán",
  Monteria: "Montería", Quibdo: "Quibdó", Itagui: "Itagüí", Envigado: "Envigado", Chia: "Chía", Tulua: "Tuluá", Jamundi: "Jamundí", Facatativa: "Facatativá",
  Zipaquira: "Zipaquirá", Tocancipa: "Tocancipá", Cajica: "Cajicá", Apartado: "Apartadó", Sopo: "Sopó", Giron: "Girón", Fusagasuga: "Fusagasugá", Funza: "Funza" };
const conTildes = (t) => t.replace(/\p{L}+/gu, (w) => TILDES[w] || w);
const ETQ = { macrosector: nSector, region: nRegion, departamento: (s) => conTildes(tCase(s)), ciudad: (s) => conTildes(tCase(s)), supervisor: tCase };
const NOMBRE_DIM = { macrosector: "macrosector", region: "región", departamento: "departamento", ciudad: "ciudad", supervisor: "superintendencia" };
const PLURAL_DIM = { macrosector: "macrosectores", region: "regiones", departamento: "departamentos", ciudad: "ciudades", supervisor: "superintendencias" };
const METRICAS = { ingresos_billones: "ingresos", activos_billones: "activos", ganancia_billones: "utilidades" };
const ART = { ingresos: "los ingresos", activos: "los activos", utilidades: "las utilidades" };
const INDICADOR = { margen_neto: "margen neto", roa: "ROA", roe: "ROE" };
const NARANJA = DORADO;

/** Estadísticos de cinco números con bigotes de Tukey (1,5 × IQR) */
function cincoNumeros(arr) {
  const o = ordenar(arr), q1 = cuantil(o, .25), med = cuantil(o, .5), q3 = cuantil(o, .75), iqr = q3 - q1;
  const lo = o.find((v) => v >= q1 - 1.5 * iqr), hi = [...o].reverse().find((v) => v <= q3 + 1.5 * iqr);
  return { n: o.length, q1, med, q3, lo, hi, min: o[0], max: o[o.length - 1] };
}
function agrupar(rows, clave) { const m = new Map(); for (const r of rows) (m.get(r[clave]) || m.set(r[clave], []).get(r[clave])).push(r); return m; }

/* ---------- Gráficos adicionales para el módulo 2 ---------- */
function ticksRango(min, max, n = 5) {
  const p = pasoBonito(Math.max(max - min, 1e-9), n), out = [];
  for (let v = Math.floor(min / p) * p; ; v += p) { out.push(+v.toFixed(10)); if (v >= max - p * 1e-9) break; }
  return out;
}
function leyendaSVG(series, x, y) {
  let s = "", lx = x;
  for (const se of series) { s += `<rect x="${lx}" y="${y - 9}" width="12" height="12" rx="3" fill="${se.color}"/><text class="svg-text" x="${lx + 17}" y="${y + 1}">${esc(se.nombre)}</text>`; lx += 30 + medir(se.nombre); }
  return s;
}
function anchoEtiquetas(etqs, ancho, frac = 0.36) {
  const maxW = ancho * frac;
  const recortar = (t) => { if (medir(t) <= maxW) return t; while (t.length > 3 && medir(t + "…") > maxW) t = t.slice(0, -1); return t.trimEnd() + "…"; };
  const cortas = etqs.map(recortar);
  return { cortas, w: Math.max(70, ...cortas.map(medir)) + 14 };
}

/** Curva de Lorenz con diagonal de igualdad y marcas anotadas */
function svgLorenz(curva, { ancho = 720, alto = 380, marcas = [], ejeY = "% acumulado" } = {}) {
  const L = 58, R = 24, T = 16, B = 44, pw = ancho - L - R, ph = alto - T - B;
  const X = (v) => L + v * pw, Y = (v) => T + ph - v * ph;
  let s = `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img">`;
  for (const t of [0, .25, .5, .75, 1]) {
    s += `<line class="svg-grid" x1="${L}" x2="${L + pw}" y1="${Y(t)}" y2="${Y(t)}"/><text class="svg-text" x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${fPct(t)}</text>`;
    s += `<text class="svg-text" x="${X(t)}" y="${T + ph + 18}" text-anchor="middle">${fPct(t)}</text>`;
  }
  s += `<text class="svg-text" x="${L + pw / 2}" y="${alto - 6}" text-anchor="middle">% acumulado de empresas (de la más pequeña a la más grande)</text>`;
  s += `<text class="svg-text" transform="translate(13 ${T + ph / 2}) rotate(-90)" text-anchor="middle">${esc(ejeY)}</text>`;
  const pts = curva.map(([x, y]) => `${X(x)},${Y(y)}`).join(" ");
  s += `<polygon points="${pts} ${X(1)},${Y(1)} ${X(0)},${Y(0)}" fill="${AZUL}" fill-opacity=".10"/>`;
  s += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(1)}" y2="${Y(1)}" stroke="#898781" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  s += `<text class="svg-text" x="${X(.42)}" y="${Y(.42) - 10}" transform="rotate(${-Math.atan2(ph, pw) * 180 / Math.PI} ${X(.42)} ${Y(.42) - 10})" text-anchor="middle">Igualdad perfecta</text>`;
  s += `<polyline fill="none" stroke="${AZUL}" stroke-width="2.5" stroke-linejoin="round" points="${pts}"/>`;
  s += `<line class="svg-eje" x1="${L}" x2="${L + pw}" y1="${Y(0)}" y2="${Y(0)}"/>`;
  for (const m of marcas) {
    const cx = X(m.x), cy = Y(m.y), tx = cx - 12;
    s += `<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${Y(0)}" stroke="#c3c2b7" stroke-dasharray="2 3"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="5" fill="${AZUL}" stroke="#fff" stroke-width="2" ${ttAttr(m.tip)}/>`;
    s += `<text class="svg-valor" x="${tx}" y="${cy + (m.dy ?? -10)}" text-anchor="end" font-weight="600">${esc(m.texto)}</text>`;
  }
  // capa de interacción por franjas
  const nb = 40;
  for (let i = 0; i < nb; i++) {
    const x0 = i / nb, x1 = (i + 1) / nb, p = curva.find(([x]) => x >= x1) || curva[curva.length - 1];
    s += `<rect class="svg-hit" x="${X(x0)}" y="${T}" width="${pw / nb}" height="${ph}" ${ttAttr(`El <b>${fPct(p[0])}</b> de las empresas más pequeñas genera el <b>${fPct(p[1], 1)}</b>`)}/>`;
  }
  return s + `</svg>`;
}

/** Puntos (mediana) con barra de rango intercuartílico */
function svgPuntosIQR(datos, { fmt, ancho = 720 } = {}) {
  const fila = 32, T = 10, B = 30;
  const { cortas, w: Lw } = anchoEtiquetas(datos.map((d) => d.etiqueta), ancho);
  const Rw = Math.max(...datos.map((d) => medir(fmt(d.med)))) + 16;
  const min = Math.min(0, ...datos.map((d) => d.q1)), max = Math.max(...datos.map((d) => d.q3));
  const tk = ticksRango(min, max), dmin = tk[0], dmax = tk[tk.length - 1];
  const pw = ancho - Lw - Rw, H = T + datos.length * fila + B, X = (v) => Lw + ((v - dmin) / (dmax - dmin)) * pw;
  let s = `<svg viewBox="0 0 ${ancho} ${H}" width="${ancho}" height="${H}" role="img">`;
  for (const t of tk) s += `<line class="${t === 0 ? "svg-eje" : "svg-grid"}" x1="${X(t)}" x2="${X(t)}" y1="${T - 4}" y2="${H - B}"/><text class="svg-text" x="${X(t)}" y="${H - B + 16}" text-anchor="middle">${esc(fmt(t))}</text>`;
  datos.forEach((d, i) => {
    const cy = T + i * fila + fila / 2;
    s += `<text class="svg-text" x="${Lw - 8}" y="${cy + 4}" text-anchor="end"><title>${esc(d.etiqueta)}</title>${esc(cortas[i])}</text>`;
    s += `<rect x="${X(d.q1)}" y="${cy - 4}" width="${Math.max(2, X(d.q3) - X(d.q1))}" height="8" rx="4" fill="#b9cde8"/>`;
    s += `<circle cx="${X(d.med)}" cy="${cy}" r="6.5" fill="${AZUL_OSCURO}" stroke="#fff" stroke-width="2"/>`;
    s += `<text class="svg-valor" x="${X(d.q3) + 8}" y="${cy + 4}" font-weight="600">${esc(fmt(d.med))}</text>`;
    s += `<rect class="svg-hit" x="0" y="${cy - fila / 2}" width="${ancho}" height="${fila}" ${ttAttr(d.tip)}/>`;
  });
  return s + `</svg>`;
}

/** Diagrama de caja horizontal (bigotes de Tukey, sin dibujar los atípicos) */
function svgCajas(datos, { fmt, ancho = 720, ref } = {}) {
  const fila = 36, T = 10, B = 30;
  const { cortas, w: Lw } = anchoEtiquetas(datos.map((d) => d.etiqueta), ancho);
  const Rw = Math.max(...datos.map((d) => medir(fmt(d.med)))) + 16;
  const min = Math.min(0, ...datos.map((d) => d.lo)), max = Math.max(...datos.map((d) => d.hi));
  const tk = ticksRango(min, max), dmin = tk[0], dmax = tk[tk.length - 1];
  const pw = ancho - Lw - Rw, H = T + datos.length * fila + B, X = (v) => Lw + ((v - dmin) / (dmax - dmin)) * pw;
  let s = `<svg viewBox="0 0 ${ancho} ${H}" width="${ancho}" height="${H}" role="img">`;
  for (const t of tk) s += `<line class="svg-grid" x1="${X(t)}" x2="${X(t)}" y1="${T - 4}" y2="${H - B}"/><text class="svg-text" x="${X(t)}" y="${H - B + 16}" text-anchor="middle">${esc(fmt(t))}</text>`;
  if (ref != null) s += `<line x1="${X(ref)}" x2="${X(ref)}" y1="${T - 4}" y2="${H - B}" stroke="#898781" stroke-dasharray="4 3"/>`;
  datos.forEach((d, i) => {
    const cy = T + i * fila + fila / 2;
    s += `<text class="svg-text" x="${Lw - 8}" y="${cy + 4}" text-anchor="end"><title>${esc(d.etiqueta)}</title>${esc(cortas[i])}</text>`;
    s += `<line x1="${X(d.lo)}" x2="${X(d.hi)}" y1="${cy}" y2="${cy}" stroke="#898781" stroke-width="1.2"/>`;
    s += `<line x1="${X(d.lo)}" x2="${X(d.lo)}" y1="${cy - 6}" y2="${cy + 6}" stroke="#898781"/><line x1="${X(d.hi)}" x2="${X(d.hi)}" y1="${cy - 6}" y2="${cy + 6}" stroke="#898781"/>`;
    s += `<rect x="${X(d.q1)}" y="${cy - 10}" width="${Math.max(2, X(d.q3) - X(d.q1))}" height="20" rx="3" fill="#dbe6f4" stroke="${AZUL}" stroke-width="1.5"/>`;
    s += `<line x1="${X(d.med)}" x2="${X(d.med)}" y1="${cy - 10}" y2="${cy + 10}" stroke="#0f2742" stroke-width="3"/>`;
    s += `<text class="svg-valor" x="${X(d.hi) + 8}" y="${cy + 4}" font-weight="600">${esc(fmt(d.med))}</text>`;
    s += `<rect class="svg-hit" x="0" y="${cy - fila / 2}" width="${ancho}" height="${fila}" ${ttAttr(d.tip)}/>`;
  });
  return s + `</svg>`;
}

/** Barras horizontales agrupadas (2 o más series por categoría) */
function svgBarrasAgrupadasH(cats, series, { fmt, ancho = 720 } = {}) {
  const bh = 13, bg = 2, gap = 14, T = 30, B = 30, ns = series.length, gh = ns * bh + (ns - 1) * bg;
  const { cortas, w: Lw } = anchoEtiquetas(cats.map((c) => c.etiqueta), ancho, 0.3);
  const Rw = Math.max(...cats.flatMap((c) => c.valores.map((v) => medir(fmt(v))))) + 14;
  const max = Math.max(...cats.flatMap((c) => c.valores)) || 1, tk = ticks(max).filter((t) => t <= max * 1.0001);
  const pw = ancho - Lw - Rw, H = T + cats.length * (gh + gap) + B, X = (v) => Lw + (v / max) * pw;
  let s = `<svg viewBox="0 0 ${ancho} ${H}" width="${ancho}" height="${H}" role="img">` + leyendaSVG(series, Lw, 14);
  for (const t of tk) s += `<line class="svg-grid" x1="${X(t)}" x2="${X(t)}" y1="${T - 4}" y2="${H - B}"/><text class="svg-text" x="${X(t)}" y="${H - B + 16}" text-anchor="middle">${esc(fmt(t))}</text>`;
  cats.forEach((c, i) => {
    const y0 = T + i * (gh + gap);
    s += `<text class="svg-text" x="${Lw - 8}" y="${y0 + gh / 2 + 4}" text-anchor="end"><title>${esc(c.etiqueta)}</title>${esc(cortas[i])}</text>`;
    c.valores.forEach((v, j) => {
      const y = y0 + j * (bh + bg);
      s += `<path class="barra" d="${barraH(X(0), y, Math.max(0, X(v) - X(0)), bh, 3)}" fill="${series[j].color}" ${ttAttr(c.tips[j])}/>`;
      s += `<text class="svg-valor" x="${X(v) + 5}" y="${y + bh - 2}" font-size="11">${esc(fmt(v))}</text>`;
    });
  });
  return s + `<line class="svg-eje" x1="${X(0)}" x2="${X(0)}" y1="${T - 4}" y2="${H - B}"/></svg>`;
}

/** Barras verticales agrupadas */
function svgBarrasAgrupadasV(cats, series, { fmtEje, ancho = 720, alto = 320 } = {}) {
  const L = 52, R = 12, T = 34, B = 30, pw = ancho - L - R, ph = alto - T - B;
  const max = Math.max(...series.flatMap((s) => s.valores)) || 1, tk = ticks(max * 1.08), top = tk[tk.length - 1];
  const Y = (v) => T + ph - (v / top) * ph, banda = pw / cats.length, ns = series.length, bw = Math.min(44, (banda * 0.7) / ns);
  let s = `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img">` + leyendaSVG(series, L, 14);
  for (const t of tk) s += `<line class="svg-grid" x1="${L}" x2="${L + pw}" y1="${Y(t)}" y2="${Y(t)}"/><text class="svg-text" x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(fmtEje(t))}</text>`;
  cats.forEach((c, i) => {
    const cx = L + banda * i + banda / 2, x0 = cx - (ns * bw + (ns - 1) * 2) / 2;
    series.forEach((se, j) => {
      const v = se.valores[i], x = x0 + j * (bw + 2);
      s += `<path class="barra" d="${barraV(x, Y(v), bw, Y(0) - Y(v))}" fill="${se.color}" ${ttAttr(`<b>${esc(c)}</b><br>${esc(se.nombre)}: ${fInt(v)}`)}/>`;
      s += `<text class="svg-valor" x="${x + bw / 2}" y="${Y(v) - 5}" text-anchor="middle" font-size="11">${fInt(v)}</text>`;
    });
    s += `<text class="svg-text" x="${cx}" y="${alto - B + 18}" text-anchor="middle">${esc(c)}</text>`;
  });
  return s + `<line class="svg-eje" x1="${L}" x2="${L + pw}" y1="${Y(0)}" y2="${Y(0)}"/></svg>`;
}

/** Barras verticales apiladas (partes de un total) con separación de 2px */
function svgBarrasApiladasV(cats, series, { fmtEje, ancho = 720, alto = 330 } = {}) {
  const L = 56, R = 12, T = 34, B = 30, pw = ancho - L - R, ph = alto - T - B;
  const tot = cats.map((_, i) => suma(series.map((s) => s.valores[i])));
  const tk = ticks(Math.max(...tot)), top = tk[tk.length - 1], Y = (v) => T + ph - (v / top) * ph;
  const banda = pw / cats.length, bw = Math.min(90, banda * 0.55);
  let s = `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img">` + leyendaSVG(series, L, 14);
  for (const t of tk) s += `<line class="svg-grid" x1="${L}" x2="${L + pw}" y1="${Y(t)}" y2="${Y(t)}"/><text class="svg-text" x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(fmtEje(t))}</text>`;
  cats.forEach((c, i) => {
    const cx = L + banda * i + banda / 2, x = cx - bw / 2; let acc = 0;
    series.forEach((se, j) => {
      const v = se.valores[i]; if (!v) return;
      const y1 = Y(acc + v), y0 = Y(acc), h = Math.max(0, y0 - y1 - (j > 0 ? 2 : 0)); acc += v;
      const ultimo = series.slice(j + 1).every((x2) => !x2.valores[i]);
      s += ultimo ? `<path class="barra" d="${barraV(x, y1, bw, h)}" fill="${se.color}" ${ttAttr(`<b>${esc(c)}</b><br>${esc(se.nombre)}: ${fInt(v)} (${fPct(v / tot[i], 1)})`)}/>`
        : `<rect class="barra" x="${x}" y="${y1}" width="${bw}" height="${h}" fill="${se.color}" ${ttAttr(`<b>${esc(c)}</b><br>${esc(se.nombre)}: ${fInt(v)} (${fPct(v / tot[i], 1)})`)}/>`;
      if (h > 18) s += `<text x="${cx}" y="${y1 + h / 2 + 4}" text-anchor="middle" font-size="11" fill="${se.tinta || "#fff"}" font-weight="600">${fInt(v)}</text>`;
    });
    s += `<text class="svg-text" x="${cx}" y="${alto - B + 18}" text-anchor="middle">${esc(c)}</text>`;
  });
  return s + `<line class="svg-eje" x1="${L}" x2="${L + pw}" y1="${Y(0)}" y2="${Y(0)}"/></svg>`;
}

/** Mapa de calor con escala divergente (terracota = caída, gris = 0, azul = crecimiento) */
function colorDivergente(v, cap) {
  if (!isNum(v)) return "#f1f3f6";
  const t = Math.min(1, Math.abs(v) / cap), mid = [238, 240, 243], pole = v >= 0 ? [29, 63, 102] : [181, 72, 58];
  const c = mid.map((m, i) => Math.round(m + (pole[i] - m) * t));
  return `rgb(${c.join(",")})`;
}
function svgMapaCalor(filas, cols, M, { fmt, cap, ancho = 720, separarUltima = false } = {}) {
  const ch = 34, T = 30, B = 46;
  const { cortas, w: Lw } = anchoEtiquetas(filas, ancho, 0.28);
  const cw = (ancho - Lw - 6 - (separarUltima ? 10 : 0)) / cols.length, H = T + filas.length * ch + B;
  const cx = (j) => Lw + j * cw + (separarUltima && j === cols.length - 1 ? 10 : 0);
  let s = `<svg viewBox="0 0 ${ancho} ${H}" width="${ancho}" height="${H}" role="img">`;
  cols.forEach((c, j) => (s += `<text class="svg-text" x="${cx(j) + cw / 2}" y="${T - 10}" text-anchor="middle" font-weight="${separarUltima && j === cols.length - 1 ? 700 : 400}">${esc(c)}</text>`));
  filas.forEach((f, i) => {
    const y = T + i * ch;
    s += `<text class="svg-text" x="${Lw - 8}" y="${y + ch / 2 + 4}" text-anchor="end" font-weight="${i === 0 && f.startsWith("Total") ? 700 : 400}"><title>${esc(f)}</title>${esc(cortas[i])}</text>`;
    cols.forEach((c, j) => {
      const v = M[i][j], fill = colorDivergente(v, cap), t = isNum(v) ? Math.min(1, Math.abs(v) / cap) : 0;
      s += `<rect x="${cx(j) + 1}" y="${y + 1}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${fill}" ${ttAttr(`<b>${esc(f)}</b><br>${esc(c)}: ${isNum(v) ? fmt(v) : "no calculable (base ≤ 0)"}`)}/>`;
      s += `<text x="${cx(j) + cw / 2}" y="${y + ch / 2 + 4}" text-anchor="middle" font-size="12" fill="${t > 0.55 ? "#fff" : "#0b0b0b"}" style="pointer-events:none">${isNum(v) ? esc(fmt(v)) : "n.a."}</text>`;
    });
  });
  const gid = "gd" + Math.random().toString(36).slice(2, 8), gx = Lw, gy = H - 26, gw = Math.min(260, ancho - Lw - 20);
  s += `<defs><linearGradient id="${gid}"><stop offset="0" stop-color="${colorDivergente(-cap, cap)}"/><stop offset=".5" stop-color="${colorDivergente(0, cap)}"/><stop offset="1" stop-color="${colorDivergente(cap, cap)}"/></linearGradient></defs>`;
  s += `<rect x="${gx}" y="${gy}" width="${gw}" height="10" rx="3" fill="url(#${gid})"/>`;
  s += `<text class="svg-text" x="${gx}" y="${gy + 24}">≤ ${esc(fmt(-cap))}</text><text class="svg-text" x="${gx + gw / 2}" y="${gy + 24}" text-anchor="middle">0 %</text><text class="svg-text" x="${gx + gw}" y="${gy + 24}" text-anchor="end">≥ ${esc(fmt(cap))}</text>`;
  return s + `</svg>`;
}

/* ---------- Estado del módulo 2 ---------- */
const M2 = { df: [], origen: null, nombre: "", anios: [], anio: null, porAnio: new Map(), hechas: new Set(), actual: 0, opciones: {}, resumen: {} };
const porAnio = (a) => M2.porAnio.get(a) || [];
const COLS_REQUERIDAS_M2 = ["nit", "razon_social_actual", "anio", "supervisor", "region", "departamento", "ciudad", "macrosector", ...COLS_FIN,
  "margen_neto", "roa", "roe", "endeudamiento", "tiene_perdida", "patrimonio_negativo", "ratios_confiables", "en_los_5_anios", "anios_en_top"];

function prepararM2(filas, origen, nombre) {
  M2.df = filas; M2.origen = origen; M2.nombre = nombre;
  M2.porAnio = agrupar(filas, "anio");
  M2.anios = [...M2.porAnio.keys()].sort((a, b) => a - b);
  M2.anio = M2.anios[M2.anios.length - 1];
  M2.hechas = origen === "modulo1" && M2.recordar ? M2.recordar : new Set(); M2.recordar = null; M2.resumen = {};
  $("#m2Anio").innerHTML = M2.anios.map((a) => `<option value="${a}" ${a === M2.anio ? "selected" : ""}>${a}</option>`).join("");
  $("#m2Anio").disabled = false; $("#btnTodas").disabled = false;
  $("#m2Fuente").innerHTML = origen === "modulo1"
    ? `<span class="ok">✓ Base limpia del módulo 1</span> · ${fInt(filas.length)} registros, ${M2.anios[0]}–${M2.anio}`
    : origen === "incluida"
    ? `<span class="ok">✓ Base limpia incluida en la página</span> · ${fInt(filas.length)} registros, ${M2.anios[0]}–${M2.anio}. Lista para ejecutar las preguntas.`
    : `<span class="ok">✓ ${esc(nombre)}</span> · ${fInt(filas.length)} registros, ${M2.anios[0]}–${M2.anio}`;
  if (M2.hechas.size) recalcularResumen();
  renderListaPreguntas(); renderPregunta();
}
function vaciarM2() {
  if (M2.origen === "modulo1" && M2.hechas.size) M2.recordar = new Set(M2.hechas); // se conservan al recalcular por cambio de umbral
  Object.assign(M2, { df: [], origen: null, anios: [], anio: null, porAnio: new Map(), hechas: new Set(), resumen: {} });
  $("#m2Anio").innerHTML = ""; $("#m2Anio").disabled = true; $("#btnTodas").disabled = true;
  $("#m2Fuente").innerHTML = "Sin datos. Completa el módulo 1 o carga el CSV de la base limpia.";
  if (BASE_INCLUIDA) { prepararM2(BASE_INCLUIDA, "incluida", "base limpia incluida"); return; }
  renderListaPreguntas(); renderPregunta();
}

/** Carga del CSV limpio (empresas_grandes_colombia_limpio.csv) con tipos */
function parsearLimpio(texto) {
    const filas = parsearCSV(texto), enc = filas[0].map((h) => h.trim());
    const faltan = COLS_REQUERIDAS_M2.filter((c) => !enc.includes(c));
    if (faltan.length) throw new Error(enc.includes("NIT") ? "Este es el archivo original sin limpiar: usa el módulo 1 o carga empresas_grandes_colombia_limpio.csv." : `Faltan columnas: ${faltan.join(", ")}`);
    const NUMS = new Set([...COLS_FIN, "log10_ingresos", "margen_neto", "roa", "roe", "endeudamiento", "crecimiento_ingresos"]);
    const ENTEROS = new Set(["anio", "ciiu_division", "anios_en_top", "ranking_ingresos"]);
    const esBool = (c) => c.startsWith("flag_") || ["tiene_perdida", "patrimonio_negativo", "en_los_5_anios", "ratios_confiables"].includes(c);
    const tipos = enc.map((c) => (NUMS.has(c) ? "n" : ENTEROS.has(c) ? "i" : esBool(c) ? "b" : "s"));
    const datos = filas.slice(1).map((f) => {
      const o = {};
      enc.forEach((c, i) => {
        const v = f[i] ?? "";
        o[c] = tipos[i] === "n" ? (v === "" ? NaN : parseFloat(v)) : tipos[i] === "i" ? parseInt(v, 10) : tipos[i] === "b" ? /^(true|verdadero|1)$/i.test(v) : v;
      });
      return o;
    });
    return datos;
}
async function cargarLimpio(file) {
  if (!file) return;
  ocupado(true, "Leyendo la base limpia…"); await pausa();
  try {
    const datos = parsearLimpio(await file.text());
    prepararM2(datos, "csv", file.name); irATab("preguntas");
    toast(`Base limpia cargada: ${fInt(datos.length)} registros.`);
  } catch (e) { $("#m2Fuente").innerHTML = `<span class="err">No se pudo cargar.</span> ${esc(e.message)}`; }
  finally { ocupado(false); }
}

/* Versión con datos incluidos: si <body data-datos="ruta.csv">, el módulo 2 arranca con esa base limpia
   (no hace falta cargar ningún archivo). En la versión estándar el atributo no existe y no pasa nada. */
let BASE_INCLUIDA = null;
async function cargarBaseIncluida() {
  const ruta = document.body.dataset.datos; if (!ruta) return;
  $("#m2Fuente").innerHTML = "Cargando la base limpia incluida…";
  try {
    const r = await fetch(ruta); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    BASE_INCLUIDA = parsearLimpio(await r.text());
    if (!M2.df.length) prepararM2(BASE_INCLUIDA, "incluida", "base limpia incluida");
  } catch (e) {
    $("#m2Fuente").innerHTML = `<span class="err">No se pudo abrir la base incluida.</span> Si abriste el archivo con doble clic, publícalo en Netlify o ábrelo con un servidor local; también puedes cargar el CSV limpio aquí al lado.`;
  }
}

/* ---------- Definición de las 9 preguntas ---------- */
const CTRL_DIM2 = { k: "dimension", label: "Agrupar por", ops: [["macrosector", "Macrosector"], ["region", "Región"]] };
const PREGUNTAS = [
  /* ======================= TAMAÑO Y CONCENTRACIÓN ======================= */
  {
    seccion: "Tamaño y concentración", corto: "Quién concentra ingresos, activos y utilidades",
    pregunta: "¿Qué empresas, sectores y regiones concentran los ingresos, los activos y las utilidades del país?",
    usaAnio: true,
    grafico: {
      nombre: "Barras horizontales ordenadas, con valor y % del total",
      porque: ["La pregunta compara la <strong>magnitud</strong> de varias categorías. La longitud de una barra es la codificación que el ojo compara con más precisión.",
        "Las barras <strong>horizontales</strong> dejan leer nombres largos (empresas, regiones) sin girarlos.",
        "Ordenar de mayor a menor responde de inmediato <em>quién concentra</em>; la etiqueta con el % evita tener que calcular la participación."],
      descartados: "<strong>Torta o dona:</strong> con más de 4–5 categorías los ángulos son difíciles de comparar, y no sirve para un top 10. <strong>Treemap:</strong> muestra la jerarquía, pero compara áreas peor que longitudes.",
      lectura: "Cada barra es una categoría; el número es el total en billones de COP y, entre paréntesis, su participación en el total del grupo. La barra más oscura resalta al líder.",
    },
    controles: [{ k: "metrica", label: "Métrica", ops: [["ingresos_billones", "Ingresos"], ["activos_billones", "Activos"], ["ganancia_billones", "Utilidades"]] },
      { k: "dimension", label: "Ver", ops: [["empresas", "Top 10 empresas"], ["macrosector", "Macrosector"], ["region", "Región"]] }],
    run(o) {
      const f = porAnio(M2.anio), met = o.metrica, dim = o.dimension, lab = METRICAS[met], tot = suma(f.map((r) => r[met]));
      const items = dim === "empresas"
        ? [...f].sort((a, b) => b[met] - a[met]).slice(0, 10).map((r) => ({ k: r.razon_social_actual, etq: `${r.razon_social_actual} · ${nSector(r.macrosector)}`, v: r[met] }))
        : [...sumaPor(f, dim, met).entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, etq: ETQ[dim](k), v }));
      const datos = items.map((it) => ({ etiqueta: it.etq, valor: Math.max(0, it.v), texto: `${fNum(it.v, 1)} (${fPct(it.v / tot)})`, tip: `<b>${esc(it.etq)}</b><br>${fNum(it.v, 2)} billones · ${fPct(it.v / tot, 1)} del total` }));
      const g = contenedorGrafico(`${tCase(lab)} por ${dim === "empresas" ? "empresa (top 10)" : NOMBRE_DIM[dim]}, ${M2.anio}`, "Billones de COP y % del total de las 10.000 empresas",
        (w) => svgBarrasH(datos, { ancho: w }), tabla(["categoría", "billones COP", "% del total"], items.map((it) => [it.etq, fNum(it.v, 2), fPct(it.v / tot, 1)]), { num: [1, 2] }));
      const lideres = Object.entries(METRICAS).map(([m, l]) => {
        const t = suma(f.map((r) => r[m]));
        if (dim === "empresas") { const r = [...f].sort((a, b) => b[m] - a[m])[0]; return [l, r.razon_social_actual, r[m] / t]; }
        const [k, v] = [...sumaPor(f, dim, m).entries()].sort((a, b) => b[1] - a[1])[0]; return [l, ETQ[dim](k), v / t];
      });
      const top3 = suma(items.slice(0, 3).map((x) => x.v)) / tot, distintos = new Set(lideres.map((x) => x[1])).size > 1;
      const c = dim === "empresas"
        ? `En ${M2.anio}, las 10 empresas con más ${lab} concentran el <strong>${fPct(suma(items.map((x) => x.v)) / tot)}</strong> del total del grupo, y <strong>${esc(items[0].k)}</strong> sola aporta el <strong>${fPct(items[0].v / tot)}</strong>.`
        : `En ${M2.anio}, <strong>${esc(items[0].etq)}</strong> concentra el <strong>${fPct(items[0].v / tot)}</strong> de ${ART[lab]}; con ${lista(items.slice(1, 3).map((x) => esc(x.etq)))} los tres primeros suman el <strong>${fPct(top3)}</strong>.`;
      const c2 = `Líder por métrica: ${lideres.map(([l, k, p]) => `${l} → <strong>${esc(k)}</strong> (${fPct(p)})`).join("; ")}.${distintos ? " El liderazgo <strong>cambia según la métrica</strong>: tener más ingresos no implica tener más activos ni más utilidades." : ""}`;
      return { graficos: g, conclusion: `<p>${c}</p><p>${c2}</p>`, resumen: dim === "empresas" ? `Top 10 empresas: ${fPct(suma(items.map((x) => x.v)) / tot)} de ${ART[lab]} (${M2.anio})` : `${items[0].etq}: ${fPct(items[0].v / tot)} de ${ART[lab]} (${M2.anio})` };
    },
  },
  {
    seccion: "Tamaño y concentración", corto: "Qué tan concentrada está la economía",
    pregunta: "¿Qué tan concentrada está la economía? ¿Qué porcentaje de los ingresos generan las 100 empresas más grandes (Pareto o índice de Gini)?",
    usaAnio: true,
    grafico: {
      nombre: "Curva de Lorenz con índice de Gini (y tarjetas de participación)",
      porque: ["La curva de Lorenz es el gráfico <strong>estándar para medir concentración</strong>: muestra toda la distribución y no solo un corte (top 10 o top 100).",
        "La <strong>diagonal de igualdad</strong> sirve de referencia: cuanto más se aleja la curva, más concentrados están los ingresos. El área sombreada es la que resume el índice de Gini.",
        "Las <strong>tarjetas</strong> responden la cifra puntual que pide la pregunta (top 100 = 1 % de las empresas) sin obligar a leerla en el eje."],
      descartados: "<strong>Diagrama de Pareto (barras + línea acumulada):</strong> con 10.000 empresas las barras individuales no se distinguen. <strong>Histograma:</strong> muestra la forma de la distribución, pero no la participación acumulada.",
      lectura: "Eje X: % de empresas ordenadas de la más pequeña a la más grande. Eje Y: % de los ingresos que acumulan. Gini: 0 = igualdad total, 1 = una sola empresa lo concentra todo.",
    },
    controles: [{ k: "metrica", label: "Métrica", ops: [["ingresos_billones", "Ingresos"], ["activos_billones", "Activos"]] }],
    run(o) {
      const met = o.metrica, lab = METRICAS[met];
      const lorenz = (a) => {
        const v = porAnio(a).map((r) => r[met]).filter((x) => x > 0).sort((x, y) => x - y), n = v.length, T = suma(v);
        const cum = []; let acc = 0, sw = 0; v.forEach((x, i) => { acc += x; cum.push(acc); sw += (i + 1) * x; });
        const gini = (2 * sw) / (n * T) - (n + 1) / n, sh = (k) => 1 - cum[n - k - 1] / T;
        return { v, n, T, cum, gini, top1: sh(Math.round(n * .01)), top10: sh(Math.round(n * .1)), mitad: cum[Math.floor(n / 2) - 1] / T, k1: Math.round(n * .01), k10: Math.round(n * .1) };
      };
      const L = lorenz(M2.anio), paso = Math.max(1, Math.floor(L.n / 400));
      const curva = [[0, 0]]; for (let i = paso - 1; i < L.n; i += paso) curva.push([(i + 1) / L.n, L.cum[i] / L.T]); curva.push([1, 1]);
      const marcas = [
        { x: .5, y: L.mitad, texto: `50 % más pequeño: ${fPct(L.mitad, 1)}`, dy: -12, tip: `El 50 % de empresas más pequeñas genera el ${fPct(L.mitad, 1)}` },
        { x: .9, y: 1 - L.top10, texto: `Top 10 %: ${fPct(L.top10)}`, dy: -10, tip: `El 10 % más grande (${fInt(L.k10)} empresas) genera el ${fPct(L.top10, 1)}` },
        { x: .99, y: 1 - L.top1, texto: `Top 1 %: ${fPct(L.top1)}`, dy: 18, tip: `El 1 % más grande (${fInt(L.k1)} empresas) genera el ${fPct(L.top1, 1)}` }];
      const porA = M2.anios.map((a) => [a, lorenz(a)]);
      const k = kpis([[NF(2).format(L.gini), "índice de Gini"], [fPct(L.top1, 1), `de los ${lab}: top ${fInt(L.k1)} (1 %)`], [fPct(L.top10, 1), `top ${fInt(L.k10)} (10 %)`], [fPct(L.mitad, 1), "el 50 % más pequeño"]]);
      const g = k + contenedorGrafico(`Curva de Lorenz de los ${lab}, ${M2.anio}`, "Concentración dentro de las 10.000 empresas más grandes",
        (w) => svgLorenz(curva, { ancho: Math.min(w, 760), marcas, ejeY: `% acumulado de ${lab}` }),
        tabla(["año", "Gini", "top 1 %", "top 10 %", "50 % más pequeño"], porA.map(([a, x]) => [a, NF(2).format(x.gini), fPct(x.top1, 1), fPct(x.top10, 1), fPct(x.mitad, 1)]), { num: [1, 2, 3, 4] }));
      const g0 = porA[0][1].gini, gN = porA[porA.length - 1][1].gini, tend = Math.abs(gN - g0) < 0.01 ? "se mantuvo estable" : gN > g0 ? "aumentó" : "disminuyó";
      const c = `<p>Con un <strong>Gini de ${NF(2).format(L.gini)}</strong>, los ${lab} están <strong>muy concentrados</strong> incluso dentro del grupo de empresas grandes: las <strong>${fInt(L.k1)} más grandes (1 %)</strong> generan el <strong>${fPct(L.top1)}</strong>, el 10 % más grande el <strong>${fPct(L.top10)}</strong>, y la mitad más pequeña apenas el <strong>${fPct(L.mitad, 1)}</strong>.</p>
        <p>Entre ${M2.anios[0]} y ${M2.anios[M2.anios.length - 1]} la concentración ${tend} (Gini ${NF(2).format(g0)} → ${NF(2).format(gN)}).</p>
        <p class="nota">El índice se calcula solo sobre las 10.000 más grandes; en el total de empresas del país la concentración sería todavía mayor.</p>`;
      return { graficos: g, conclusion: c, resumen: `Gini ${NF(2).format(L.gini)}; el top ${fInt(L.k1)} genera el ${fPct(L.top1)} de los ${lab} (${M2.anio})` };
    },
  },
  {
    seccion: "Tamaño y concentración", corto: "Distribución por departamento, ciudad, sector y supervisor",
    pregunta: "¿Cómo se distribuyen las grandes empresas por departamento, ciudad, macrosector y superintendencia?",
    usaAnio: true,
    grafico: {
      nombre: "Barras horizontales de conteo (top 15 + «Otros»)",
      porque: ["Se cuentan empresas por categoría: es una comparación de <strong>cantidades</strong>, que se lee mejor con barras ordenadas.",
        "Con muchas categorías (383 ciudades, 33 departamentos) se muestran las <strong>15 primeras y se agrupa el resto en «Otros»</strong>. Así se ve la concentración sin perder el peso de la cola larga.",
        "El mismo tipo de gráfico para las cuatro dimensiones permite <strong>compararlas entre sí</strong> cambiando solo el selector."],
      descartados: "<strong>Mapa coroplético:</strong> sería ideal para departamentos, pero la página funciona sin conexión y no incluye los contornos geográficos; además no aplica a sector ni a superintendencia. <strong>Torta:</strong> ilegible con más de 5 categorías.",
      lectura: "Cada barra es el número de empresas del top 10.000 con domicilio o clasificación en esa categoría; entre paréntesis, su % del total. La barra más oscura resalta al líder y la gris agrupa al resto («Otros»).",
    },
    controles: [{ k: "dimension", label: "Dimensión", ops: [["departamento", "Departamento"], ["ciudad", "Ciudad"], ["macrosector", "Macrosector"], ["supervisor", "Superintendencia"]] }],
    run(o) {
      const f = porAnio(M2.anio), dim = o.dimension, n = f.length, c = conteo(f.map((r) => r[dim]));
      let items = c.map(([k, v]) => ({ etq: ETQ[dim](k), v, otros: false }));
      if (items.length > 15) { const resto = items.slice(15); items = items.slice(0, 15).concat({ etq: `Otros (${resto.length} ${PLURAL_DIM[dim]})`, v: suma(resto.map((x) => x.v)), otros: true }); }
      const datos = items.map((it) => ({ etiqueta: it.etq, valor: it.v, texto: `${fInt(it.v)} (${fPct(it.v / n)})`, otros: it.otros, tip: `<b>${esc(it.etq)}</b><br>${fInt(it.v)} empresas · ${fPct(it.v / n, 1)}` }));
      const g = contenedorGrafico(`Grandes empresas por ${NOMBRE_DIM[dim]}, ${M2.anio}`, `Número de empresas y % del total (${fInt(n)})`,
        (w) => svgBarrasH(datos, { ancho: w, colorFn: (d, i) => (d.otros ? GRIS_CONTEXTO : i === 0 ? AZUL_OSCURO : AZUL_MEDIO) }), tablaConteo(c.map(([k, v]) => [ETQ[dim](k), v]), [NOMBRE_DIM[dim], "empresas"]));
      const top3 = suma(c.slice(0, 3).map((x) => x[1])) / n, menos10 = c.filter(([, v]) => v < 10).length;
      const txt = `<p>En ${M2.anio} las grandes empresas se reparten en <strong>${fInt(c.length)} ${PLURAL_DIM[dim]}</strong>, pero de forma muy desigual: <strong>${esc(ETQ[dim](c[0][0]))}</strong> reúne el <strong>${fPct(c[0][1] / n)}</strong> (${fInt(c[0][1])} empresas) y los tres primeros el <strong>${fPct(top3)}</strong>.${menos10 ? ` ${fInt(menos10)} ${PLURAL_DIM[dim]} tienen menos de 10 grandes empresas.` : ""}</p>` +
        (dim === "supervisor" ? `<p class="nota">Supersociedades vigila a la mayoría porque supervisa a las sociedades comerciales; las demás superintendencias cubren sectores regulados (salud, transporte, servicios públicos, vigilancia, sector financiero).</p>` : dim === "departamento" || dim === "ciudad" ? `<p class="nota">El domicilio es la sede legal, que no siempre coincide con el lugar donde opera la empresa.</p>` : "");
      return { graficos: g, conclusion: txt, resumen: `${ETQ[dim](c[0][0])} reúne el ${fPct(c[0][1] / n)} de las empresas; top 3 de ${PLURAL_DIM[dim]}: ${fPct(top3)}` };
    },
  },
  /* ======================= RENTABILIDAD Y SALUD FINANCIERA ======================= */
  {
    seccion: "Rentabilidad y salud financiera", corto: "Rentabilidad por sector y región",
    pregunta: "¿Qué sectores y regiones son más rentables? (margen neto, ROA y ROE)",
    usaAnio: false,
    grafico: {
      nombre: "Gráfico de puntos (mediana) con barra de rango intercuartílico",
      porque: ["Los indicadores de rentabilidad son muy <strong>asimétricos</strong>: unas pocas empresas con márgenes extremos moverían el promedio. Por eso el punto marca la <strong>mediana</strong>.",
        "La barra de <strong>Q1 a Q3</strong> muestra la <strong>dispersión</strong> dentro de cada grupo: dos sectores pueden tener la misma mediana y comportamientos muy distintos.",
        "Un punto ocupa menos que una barra, así que caben las tres medidas (mediana, Q1, Q3) en una fila por categoría, ordenadas de mayor a menor."],
      descartados: "<strong>Barras del promedio:</strong> ocultan la dispersión y se distorsionan con los extremos. <strong>Mapa de calor sector × región:</strong> muchas celdas quedarían con menos de 10 empresas confiables.",
      lectura: "Punto = mediana. Barra clara = la mitad central de las empresas (del cuartil 1 al cuartil 3). Solo registros con ratios confiables, años 2021–2025 juntos.",
    },
    controles: [{ k: "indicador", label: "Indicador", ops: [["margen_neto", "Margen neto"], ["roa", "ROA"], ["roe", "ROE"]] }, CTRL_DIM2],
    run(o) {
      const ind = o.indicador, dim = o.dimension, base = M2.df.filter((r) => r.ratios_confiables && isNum(r[ind]));
      const grupos = [...agrupar(base, dim).entries()].map(([k, rows]) => ({ k, ...cincoNumeros(rows.map((r) => r[ind])) }));
      const ok = grupos.filter((g) => g.n >= 10).sort((a, b) => b.med - a.med), excl = grupos.filter((g) => g.n < 10);
      const datos = ok.map((g) => ({ etiqueta: `${ETQ[dim](g.k)} (n=${fInt(g.n)})`, ...g, tip: `<b>${esc(ETQ[dim](g.k))}</b><br>Mediana: ${fPct(g.med, 1)}<br>Q1–Q3: ${fPct(g.q1, 1)} a ${fPct(g.q3, 1)}<br>${fInt(g.n)} registros` }));
      const g = contenedorGrafico(`${cap1(INDICADOR[ind])} por ${NOMBRE_DIM[dim]}: mediana y rango intercuartílico`, `Registros con ingresos y activos ≥ ${S.umbral} billones, ${M2.anios[0]}–${M2.anios[M2.anios.length - 1]}`,
        (w) => svgPuntosIQR(datos, { fmt: (v) => fPct(v, 1), ancho: w }),
        tabla([NOMBRE_DIM[dim], "Q1", "mediana", "Q3", "registros"], ok.map((x) => [ETQ[dim](x.k), fPct(x.q1, 1), fPct(x.med, 1), fPct(x.q3, 1), fInt(x.n)]), { num: [1, 2, 3, 4] }));
      const a = ok[0], z = ok[ok.length - 1], ancho = [...ok].sort((x, y) => (y.q3 - y.q1) - (x.q3 - x.q1))[0];
      const c = `<p><strong>${esc(ETQ[dim](a.k))}</strong> tiene el mayor ${INDICADOR[ind]} mediano (<strong>${fPct(a.med, 1)}</strong>) y <strong>${esc(ETQ[dim](z.k))}</strong> el menor (<strong>${fPct(z.med, 1)}</strong>). La mayor dispersión está en ${esc(ETQ[dim](ancho.k))} (la mitad central va de ${fPct(ancho.q1, 1)} a ${fPct(ancho.q3, 1)}): ahí conviven empresas muy rentables con otras de rentabilidad baja.</p>
        <p class="nota">Incluye ${fInt(base.length)} registros confiables (empresas con ingresos y activos ≥ ${S.umbral} billones).${excl.length ? ` Se omiten por tener menos de 10 registros: ${lista(excl.map((x) => `${ETQ[dim](x.k)} (${x.n})`))}.` : ""}</p>`;
      return { graficos: g, conclusion: c, resumen: `${cap1(INDICADOR[ind])}: mayor en ${ETQ[dim](a.k)} (${fPct(a.med, 1)}), menor en ${ETQ[dim](z.k)} (${fPct(z.med, 1)})` };
    },
  },
  {
    seccion: "Rentabilidad y salud financiera", corto: "Endeudamiento por sector",
    pregunta: "¿Qué sectores están más endeudados? (pasivos / activos)",
    usaAnio: false,
    grafico: {
      nombre: "Diagrama de caja (boxplot) horizontal por sector",
      porque: ["La pregunta es sobre cómo <strong>se distribuye</strong> el endeudamiento en cada sector, no solo sobre un promedio. El boxplot resume cinco números en una sola marca: mínimo y máximo típicos, cuartiles y mediana.",
        "Permite ver a la vez el <strong>nivel</strong> (mediana) y el <strong>riesgo</strong> (qué tan alta llega la caja y el bigote derecho, es decir, cuántas empresas están muy apalancadas).",
        "La línea punteada en 50 % marca el punto en que la deuda iguala al patrimonio, como referencia de lectura."],
      descartados: "<strong>Barras del promedio:</strong> no muestran cuántas empresas están en zona de riesgo. <strong>Histogramas por sector:</strong> seis histogramas ocupan mucho espacio y son difíciles de comparar.",
      lectura: "Caja = mitad central de las empresas (Q1–Q3); línea gruesa = mediana; bigotes = rango sin valores atípicos (regla 1,5 × IQR). Solo registros confiables.",
    },
    controles: [CTRL_DIM2],
    run(o) {
      const dim = o.dimension, base = M2.df.filter((r) => r.ratios_confiables && isNum(r.endeudamiento));
      const grupos = [...agrupar(base, dim).entries()].map(([k, rows]) => ({ k, alto: rows.filter((r) => r.endeudamiento > 0.7).length / rows.length, ...cincoNumeros(rows.map((r) => r.endeudamiento)) }))
        .filter((g) => g.n >= 10).sort((a, b) => b.med - a.med);
      const datos = grupos.map((g) => ({ etiqueta: `${ETQ[dim](g.k)} (n=${fInt(g.n)})`, ...g, tip: `<b>${esc(ETQ[dim](g.k))}</b><br>Mediana: ${fPct(g.med, 1)}<br>Q1–Q3: ${fPct(g.q1, 1)} a ${fPct(g.q3, 1)}<br>Con endeudamiento > 70 %: ${fPct(g.alto, 1)}` }));
      const g = contenedorGrafico(`Endeudamiento (pasivos / activos) por ${NOMBRE_DIM[dim]}`, `Registros con ingresos y activos ≥ ${S.umbral} billones, ${M2.anios[0]}–${M2.anios[M2.anios.length - 1]}. Línea punteada: 50 %`,
        (w) => svgCajas(datos, { fmt: (v) => fPct(v), ancho: w, ref: 0.5 }),
        tabla([NOMBRE_DIM[dim], "Q1", "mediana", "Q3", "% > 70 %", "registros"], grupos.map((x) => [ETQ[dim](x.k), fPct(x.q1, 1), fPct(x.med, 1), fPct(x.q3, 1), fPct(x.alto, 1), fInt(x.n)]), { num: [1, 2, 3, 4, 5] }));
      const [a, b] = grupos, z = grupos[grupos.length - 1], riesgo = [...grupos].sort((x, y) => y.alto - x.alto)[0];
      const c = `<p><strong>${esc(ETQ[dim](a.k))} (${fPct(a.med)})</strong> y <strong>${esc(ETQ[dim](b.k))} (${fPct(b.med)})</strong> son los más endeudados: la empresa típica financia con deuda más de la mitad de sus activos. <strong>${esc(ETQ[dim](z.k))}</strong> es el menos endeudado (<strong>${fPct(z.med)}</strong>).</p>
        <p>La mayor proporción de empresas con endeudamiento superior al 70 % está en <strong>${esc(ETQ[dim](riesgo.k))}</strong> (${fPct(riesgo.alto)} de sus registros).</p>
        <p class="nota">Solo registros confiables: con cifras redondeadas como 0,02 / 0,04 el ratio da casi siempre 50 % por efecto del redondeo y no por la estructura real.</p>`;
      return { graficos: g, conclusion: c, resumen: `Más endeudados: ${ETQ[dim](a.k)} (${fPct(a.med)}) y ${ETQ[dim](b.k)}; menos: ${ETQ[dim](z.k)} (${fPct(z.med)})` };
    },
  },
  {
    seccion: "Rentabilidad y salud financiera", corto: "Pérdidas y patrimonio negativo",
    pregunta: "¿Cuántas empresas tienen pérdidas o patrimonio negativo, y en qué sectores se concentran?",
    usaAnio: true,
    grafico: {
      nombre: "Barras horizontales agrupadas: % con pérdida y % con patrimonio negativo",
      porque: ["Son <strong>dos proporciones relacionadas</strong> sobre las mismas categorías; agruparlas permite compararlas en cada sector y entre sectores.",
        "Se usan <strong>porcentajes</strong> y no conteos, porque los sectores tienen tamaños muy distintos (Comercio tiene muchas más empresas que Minería). Los conteos aparecen en la tabla y en las tarjetas.",
        "Barras <strong>agrupadas y no apiladas</strong>: una misma empresa puede tener pérdida y patrimonio negativo a la vez, así que no son partes de un mismo total."],
      descartados: "<strong>Barras apiladas:</strong> sumarían casos que se solapan. <strong>Torta de empresas con pérdida por sector:</strong> mostraría dónde está el volumen, pero escondería la tasa de riesgo de cada sector.",
      lectura: "Azul: % de empresas del sector con pérdida en el año. Dorado: % con patrimonio negativo. Ordenado por % con pérdida.",
    },
    controles: [CTRL_DIM2],
    run(o) {
      const f = porAnio(M2.anio), dim = o.dimension;
      const grupos = [...agrupar(f, dim).entries()].map(([k, rows]) => ({ k, n: rows.length, p: rows.filter((r) => r.tiene_perdida).length, pn: rows.filter((r) => r.patrimonio_negativo).length }))
        .sort((a, b) => b.p / b.n - a.p / a.n);
      const series = [{ nombre: "% con pérdida", color: AZUL }, { nombre: "% con patrimonio negativo", color: NARANJA }];
      const cats = grupos.map((g) => ({ etiqueta: ETQ[dim](g.k), valores: [g.p / g.n, g.pn / g.n],
        tips: [`<b>${esc(ETQ[dim](g.k))}</b><br>Con pérdida: ${fInt(g.p)} de ${fInt(g.n)} (${fPct(g.p / g.n, 1)})`, `<b>${esc(ETQ[dim](g.k))}</b><br>Patrimonio negativo: ${fInt(g.pn)} de ${fInt(g.n)} (${fPct(g.pn / g.n, 1)})`] }));
      const P = suma(grupos.map((g) => g.p)), PN = suma(grupos.map((g) => g.pn)), N = f.length, ambos = f.filter((r) => r.tiene_perdida && r.patrimonio_negativo).length;
      const k = kpis([[fInt(P), `empresas con pérdida (${fPct(P / N, 1)})`], [fInt(PN), `con patrimonio negativo (${fPct(PN / N, 1)})`], [fInt(ambos), "con ambas condiciones"]]);
      const g = k + contenedorGrafico(`Empresas con pérdida y con patrimonio negativo por ${NOMBRE_DIM[dim]}, ${M2.anio}`, "% sobre las empresas de cada categoría",
        (w) => svgBarrasAgrupadasH(cats, series, { fmt: (v) => fPct(v, 1), ancho: w }),
        tabla([NOMBRE_DIM[dim], "empresas", "con pérdida", "% pérdida", "patrimonio negativo", "% patr. negativo"], grupos.map((x) => [ETQ[dim](x.k), fInt(x.n), fInt(x.p), fPct(x.p / x.n, 1), fInt(x.pn), fPct(x.pn / x.n, 1)]), { num: [1, 2, 3, 4, 5] }));
      const tasa = grupos[0], vol = [...grupos].sort((a, b) => b.p - a.p)[0], pnMax = [...grupos].sort((a, b) => b.pn / b.n - a.pn / a.n)[0];
      const c = `<p>En ${M2.anio}, <strong>${fInt(P)} empresas (${fPct(P / N, 1)})</strong> reportaron pérdidas y <strong>${fInt(PN)} (${fPct(PN / N, 1)})</strong> tenían patrimonio negativo. Por <strong>tasa</strong>, el más afectado es <strong>${esc(ETQ[dim](tasa.k))}</strong> (${fPct(tasa.p / tasa.n, 1)} con pérdida); por <strong>volumen</strong>, la mayor cantidad está en <strong>${esc(ETQ[dim](vol.k))}</strong> (${fInt(vol.p)} empresas, ${fPct(vol.p / P)} de todas las pérdidas). El patrimonio negativo es más frecuente en ${esc(ETQ[dim](pnMax.k))} (${fPct(pnMax.pn / pnMax.n, 1)}).</p>
        <p class="nota">Son cifras mínimas: las pérdidas o patrimonios negativos menores a 5.000 millones de COP aparecen como 0 por el redondeo de la fuente.</p>`;
      return { graficos: g, conclusion: c, resumen: `${fInt(P)} con pérdida y ${fInt(PN)} con patrimonio negativo; mayor tasa en ${ETQ[dim](tasa.k)} (${M2.anio})` };
    },
  },
  /* ======================= EVOLUCIÓN ======================= */
  {
    seccion: "Evolución 2021–2025", corto: "Crecimiento de ingresos y utilidades",
    pregunta: "¿Cómo crecieron los ingresos y las utilidades por sector y región año a año?",
    usaAnio: false,
    grafico: {
      nombre: "Mapa de calor categoría × año con escala divergente",
      porque: ["La respuesta tiene <strong>dos dimensiones</strong> (categoría y año) y un valor con <strong>signo</strong> (crece o cae). El mapa de calor muestra las 24–40 cifras a la vez y deja ver patrones por fila (sector) y por columna (año).",
        "La <strong>escala divergente</strong> (terracota = caída, gris = 0, azul = crecimiento) separa de inmediato los años malos de los buenos; el valor escrito en cada celda da la cifra exacta.",
        "La columna <strong>«Acumulado»</strong> resume el periodo completo, y la fila <strong>«Total»</strong> sirve de referencia para comparar cada sector con el conjunto."],
      descartados: "<strong>Líneas de 6–9 series:</strong> se cruzan y es difícil leer la variación de cada año. <strong>Barras agrupadas por año:</strong> 36 barras en un solo gráfico son ilegibles.",
      lectura: "Cada celda es la variación % del total del grupo frente al año anterior. Por defecto se usa el panel balanceado (empresas presentes los 5 años), para que la variación no se deba a empresas que entran o salen del ranking.",
    },
    controles: [{ k: "metrica", label: "Métrica", ops: [["ingresos_billones", "Ingresos"], ["ganancia_billones", "Utilidades"]] }, CTRL_DIM2,
      { k: "base", label: "Empresas", ops: [["panel", "Panel balanceado (5 años)"], ["todas", "Todas las del top"]] }],
    run(o) {
      const met = o.metrica, dim = o.dimension, lab = METRICAS[met], A = M2.anios;
      const base = o.base === "panel" ? M2.df.filter((r) => r.en_los_5_anios) : M2.df;
      const sumas = new Map(), total = A.map(() => 0);
      for (const r of base) { const k = r[dim]; if (!sumas.has(k)) sumas.set(k, A.map(() => 0)); const i = A.indexOf(r.anio); sumas.get(k)[i] += r[met]; total[i] += r[met]; }
      const vari = (v) => [...A.slice(1).map((_, i) => (v[i] > 0 ? v[i + 1] / v[i] - 1 : NaN)), v[0] > 0 ? v[v.length - 1] / v[0] - 1 : NaN];
      const filasD = [...sumas.entries()].map(([k, v]) => ({ k, etq: ETQ[dim](k), v, var: vari(v) })).sort((a, b) => (isNum(b.var.at(-1)) ? b.var.at(-1) : -9) - (isNum(a.var.at(-1)) ? a.var.at(-1) : -9));
      const tot = { etq: "Total del grupo", var: vari(total), v: total }, todas = [tot, ...filasD];
      const cols = [...A.slice(1).map((a) => `${a - 1}→${a}`), `Acumulado ${A[0]}–${A.at(-1)}`];
      const abs = ordenar(todas.flatMap((f) => f.var.slice(0, -1)).filter(isNum).map(Math.abs));
      const cap = [0.1, 0.2, 0.25, 0.5, 1, 2].find((c) => c >= cuantil(abs, .9)) || 2;
      const g = contenedorGrafico(`Variación anual de ${lab} por ${NOMBRE_DIM[dim]}`, `${o.base === "panel" ? `Panel balanceado: ${fInt(new Set(base.map((r) => r.nit)).size)} empresas presentes los 5 años` : "Todas las empresas del top de cada año"} · valores nominales`,
        (w) => svgMapaCalor(todas.map((f) => f.etq), cols, todas.map((f) => f.var), { fmt: (v) => (v > 0 ? "+" : "") + fPct(v), cap, ancho: w, separarUltima: true }),
        tabla([NOMBRE_DIM[dim], ...A.map(String), ...cols], todas.map((f) => [f.etq, ...f.v.map((x) => fNum(x, 1)), ...f.var.map((x) => (isNum(x) ? fPct(x, 1) : "n.a."))]), { num: [...A.keys(), ...cols.keys()].map((_, i) => i + 1) }));
      const val = filasD.filter((f) => isNum(f.var.at(-1))), best = val[0], worst = val.at(-1);
      let peor = null; for (const f of filasD) f.var.slice(0, -1).forEach((v, i) => { if (isNum(v) && (!peor || v < peor.v)) peor = { f, v, col: cols[i] }; });
      const siempre = filasD.filter((f) => f.var.slice(0, -1).every((v) => isNum(v) && v > 0)).map((f) => f.etq);
      const c = `<p>El total de ${lab} del grupo varió así: ${tot.var.slice(0, -1).map((v, i) => `${cols[i]} <strong>${isNum(v) ? (v > 0 ? "+" : "") + fPct(v) : "n.a."}</strong>`).join(", ")}; en el acumulado, <strong>${isNum(tot.var.at(-1)) ? (tot.var.at(-1) > 0 ? "+" : "") + fPct(tot.var.at(-1)) : "n.a."}</strong>.</p>
        <p>En el periodo completo, <strong>${esc(best.etq)}</strong> fue el que más creció (${best.var.at(-1) > 0 ? "+" : ""}${fPct(best.var.at(-1))}) y <strong>${esc(worst.etq)}</strong> ${worst.var.at(-1) > 0 ? "el que menos creció" : "el de peor resultado"} (${worst.var.at(-1) > 0 ? "+" : ""}${fPct(worst.var.at(-1))}). ${peor ? `La mayor caída de un solo año fue en ${esc(peor.f.etq)} (${peor.col}: ${fPct(peor.v)}).` : ""} ${siempre.length ? `Crecieron todos los años: ${lista(siempre.map(esc))}.` : "Ningún grupo creció todos los años."}</p>
        <p class="nota">Cifras nominales (incluyen inflación).${met === "ganancia_billones" ? " Las utilidades son volátiles: cuando la base del año anterior es cercana a cero, las variaciones porcentuales se vuelven muy grandes." : ""}${o.base === "todas" ? " Con «todas las del top», parte de la variación se debe a empresas que entran o salen del ranking." : ""}</p>`;
      return { graficos: g, conclusion: c, resumen: `${tCase(lab)} del grupo: ${isNum(tot.var.at(-1)) ? (tot.var.at(-1) > 0 ? "+" : "") + fPct(tot.var.at(-1)) : "n.a."} acumulado; más crecimiento en ${best.etq}, menos en ${worst.etq}` };
    },
  },
  {
    seccion: "Evolución 2021–2025", corto: "Entradas y salidas del top 10.000",
    pregunta: "¿Qué empresas entran y salen del top 10.000 cada año? (solo 5.917 aparecen en los cinco años)",
    usaAnio: true,
    grafico: {
      nombre: "Barras apiladas por año: entradas por primera vez y reingresos (+ tarjetas y tablas)",
      porque: ["Cada año el ranking tiene exactamente 10.000 empresas, así que <strong>las salidas son iguales a las entradas</strong>: basta con una barra por año, cuya altura es la rotación del ranking.",
        "Separar <strong>reingresos</strong> de <strong>primeras entradas</strong> distingue la rotación temporal de la renovación real del grupo.",
        "Las <strong>tarjetas</strong> dan el contexto (empresas distintas y las que permanecen los 5 años) y las <strong>tablas</strong> responden <em>qué empresas</em> entraron y salieron en el año elegido."],
      descartados: "<strong>Diagrama de Sankey:</strong> con 15.032 empresas y 5 años sería un enredo de flujos. <strong>Barras divergentes de entradas vs. salidas:</strong> serían simétricas cada año. <strong>Barra de 10.000 con las que continúan:</strong> el bloque de permanencia (~85 %) aplasta a las entradas y no se leen.",
      lectura: "Altura total = empresas que entran al top ese año (y las mismas que salen). Azul: entran por primera vez desde 2021. Dorado: vuelven después de haber salido.",
    },
    controles: [],
    run() {
      const A = M2.anios, sets = new Map(A.map((a) => [a, new Set(porAnio(a).map((r) => r.nit))])), primero = new Map();
      for (const a of A) for (const n of sets.get(a)) if (!primero.has(n)) primero.set(n, a);
      const flujo = A.slice(1).map((a) => {
        const prev = sets.get(a - 1) || new Set(), cur = sets.get(a), entr = [...cur].filter((n) => !prev.has(n));
        const reing = entr.filter((n) => primero.get(n) < a - 1); // ya estuvo antes del año anterior y volvió
        return { a, cont: cur.size - entr.length, primera: entr.length - reing.length, reing: reing.length, entr: entr.length };
      });
      const ys = M2.anio === A[0] ? A[1] : M2.anio, prev = sets.get(ys - 1), cur = sets.get(ys);
      const ingY = new Map(porAnio(ys).map((r) => [r.nit, r])), ingP = new Map(porAnio(ys - 1).map((r) => [r.nit, r]));
      const entradas = porAnio(ys).filter((r) => !prev.has(r.nit)).sort((a, b) => b.ingresos_billones - a.ingresos_billones);
      const salidas = porAnio(ys - 1).filter((r) => !cur.has(r.nit)).sort((a, b) => b.ingresos_billones - a.ingresos_billones);
      const vuelve = (n) => A.some((a) => a > ys && sets.get(a).has(n));
      const nCinco = [...primero.keys()].filter((n) => A.every((a) => sets.get(a).has(n))).length, distintas = primero.size;
      const prom = suma(flujo.map((f) => f.entr)) / flujo.length;
      const series = [{ nombre: "Entran por primera vez", color: AZUL, valores: flujo.map((f) => f.primera) }, { nombre: "Reingresan", color: NARANJA, valores: flujo.map((f) => f.reing) }];
      const k = kpis([[fInt(distintas), `empresas distintas en ${A[0]}–${A.at(-1)}`], [fInt(nCinco), `presentes los 5 años (${fPct(nCinco / distintas)})`], [fInt(Math.round(prom)), `entradas promedio por año (${fPct(prom / 10000, 1)})`]]);
      const g = k + contenedorGrafico("Empresas que entran al top 10.000 cada año", "Número de empresas; las salidas de cada año son iguales a las entradas",
        (w) => svgBarrasApiladasV(flujo.map((f) => String(f.a)), series, { fmtEje: (t) => fInt(t), ancho: w }),
        tabla(["año", "continúan", "primera vez", "reingresan", "total entradas (= salidas)"], flujo.map((f) => [f.a, fInt(f.cont), fInt(f.primera), fInt(f.reing), fInt(f.entr)]), { num: [1, 2, 3, 4] })) +
        `<div class="grid2"><div><h4>Mayores entradas en ${ys}</h4>${tabla(["empresa", "sector", `ingresos ${ys}`, "tipo"], entradas.slice(0, 10).map((r) => [corto(r.razon_social_actual), nSector(r.macrosector), fNum(r.ingresos_billones, 2), primero.get(r.nit) === ys ? "Primera vez" : "Reingreso"]), { num: [2] })}</div>
         <div><h4>Mayores salidas en ${ys}</h4>${tabla(["empresa", "sector", `ingresos ${ys - 1}`, "¿vuelve después?"], salidas.slice(0, 10).map((r) => [corto(r.razon_social_actual), nSector(r.macrosector), fNum(r.ingresos_billones, 2), vuelve(r.nit) ? "Sí" : ys === A.at(-1) ? "—" : "No"]), { num: [2] })}</div></div>`;
      const fy = flujo.find((f) => f.a === ys), e0 = entradas[0], s0 = salidas[0], tend = flujo.at(-1).entr > flujo[0].entr ? "aumentó" : flujo.at(-1).entr < flujo[0].entr ? "disminuyó" : "se mantuvo";
      const c = `<p>Cada año entran en promedio <strong>${fInt(Math.round(prom))} empresas (${fPct(prom / 10000, 1)})</strong> al top 10.000 y salen las mismas. En total pasaron <strong>${fInt(distintas)} empresas distintas</strong> por el ranking, pero solo <strong>${fInt(nCinco)} (${fPct(nCinco / distintas)})</strong> estuvieron los cinco años: el núcleo estable es más pequeño de lo que parece. La rotación ${tend} entre ${flujo[0].a} (${fInt(flujo[0].entr)}) y ${flujo.at(-1).a} (${fInt(flujo.at(-1).entr)}).</p>
        <p>En ${ys} entraron <strong>${fInt(fy.entr)}</strong> empresas (${fInt(fy.primera)} por primera vez y ${fInt(fy.reing)} que regresan). La mayor entrada fue <strong>${esc(e0.razon_social_actual)}</strong> (${fNum(e0.ingresos_billones, 2)} billones) y la mayor salida <strong>${esc(s0.razon_social_actual)}</strong> (${fNum(s0.ingresos_billones, 2)} billones en ${ys - 1}).</p>
        <p class="nota">Una empresa puede salir porque otras crecieron más, porque dejó de reportar, cambió de NIT (fusión o escisión) o se liquidó; los datos no permiten distinguir el motivo.</p>`;
      return { graficos: g, conclusion: c, resumen: `~${fInt(Math.round(prom))} entradas y salidas por año; solo ${fInt(nCinco)} empresas (${fPct(nCinco / distintas)}) están los 5 años` };
    },
  },
  {
    seccion: "Evolución 2021–2025", corto: "De ganancia a pérdida y viceversa",
    pregunta: "¿Qué empresas pasaron de ganancia a pérdida, o al revés?",
    usaAnio: true,
    grafico: {
      nombre: "Barras verticales agrupadas por periodo + matriz de transición",
      porque: ["Se comparan <strong>dos flujos opuestos</strong> (ganancia → pérdida y pérdida → ganancia) a lo largo de <strong>4 periodos</strong>: las barras agrupadas muestran en cada periodo cuál pesa más y cómo cambia en el tiempo.",
        "La <strong>matriz de transición</strong> (tabla de doble entrada) completa la foto del periodo elegido: cuántas empresas mantienen o cambian su estado.",
        "Las <strong>tablas de empresas</strong> responden el «qué empresas» de la pregunta, ordenadas por el tamaño del cambio."],
      descartados: "<strong>Gráfico de pendientes (slope):</strong> con cientos de empresas las líneas se superponen. <strong>Líneas:</strong> 4 puntos por serie no justifican una línea y ocultan el valor de cada periodo.",
      lectura: "Dorado: empresas que pasaron de ganancia a pérdida. Azul: de pérdida a ganancia. Solo empresas presentes en los dos años de cada periodo.",
    },
    controles: [],
    run() {
      const A = M2.anios, gan = new Map(M2.df.map((r) => [r.nit + "|" + r.anio, r]));
      const est = (g) => (g > 0 ? "Ganancia" : g < 0 ? "Pérdida" : "Cero (no medible)");
      const pares = A.slice(1).map((a) => {
        let gp = 0, pg = 0; const casosGP = [], casosPG = [], M = {};
        for (const r of porAnio(a)) {
          const p = gan.get(r.nit + "|" + (a - 1)); if (!p) continue;
          const e0 = est(p.ganancia_billones), e1 = est(r.ganancia_billones), key = e0 + "|" + e1; M[key] = (M[key] || 0) + 1;
          if (e0 === "Ganancia" && e1 === "Pérdida") { gp++; casosGP.push([r, p]); }
          if (e0 === "Pérdida" && e1 === "Ganancia") { pg++; casosPG.push([r, p]); }
        }
        return { a, et: `${a - 1}→${a}`, gp, pg, casosGP, casosPG, M };
      });
      const ys = M2.anio === A[0] ? A[1] : M2.anio, sel = pares.find((p) => p.a === ys);
      const series = [{ nombre: "Ganancia → pérdida", color: NARANJA, valores: pares.map((p) => p.gp) }, { nombre: "Pérdida → ganancia", color: AZUL, valores: pares.map((p) => p.pg) }];
      const E = ["Ganancia", "Cero (no medible)", "Pérdida"];
      const matriz = tabla([`${ys - 1} \\ ${ys}`, ...E, "total"], E.map((e0) => [e0, ...E.map((e1) => fInt(sel.M[e0 + "|" + e1] || 0)), fInt(suma(E.map((e1) => sel.M[e0 + "|" + e1] || 0)))]), { num: [1, 2, 3, 4] });
      const caso = (lst, ord) => tabla(["empresa", "sector", `${ys - 1}`, `${ys}`], lst.sort(ord).slice(0, 10).map(([r, p]) => [corto(r.razon_social_actual), nSector(r.macrosector), fNum(p.ganancia_billones, 2), fNum(r.ganancia_billones, 2)]), { num: [2, 3] });
      const g = contenedorGrafico("Empresas que cambian de resultado frente al año anterior", "Número de empresas presentes en ambos años; utilidades en billones de COP",
        (w) => svgBarrasAgrupadasV(pares.map((p) => p.et), series, { fmtEje: (t) => fInt(t), ancho: w }),
        tabla(["periodo", "ganancia → pérdida", "pérdida → ganancia", "saldo neto"], pares.map((p) => [p.et, fInt(p.gp), fInt(p.pg), (p.pg - p.gp > 0 ? "+" : "") + fInt(p.pg - p.gp)]), { num: [1, 2, 3] })) +
        `<h4 style="margin:14px 0 0">Matriz de transición ${ys - 1} → ${ys}</h4>${matriz}
        <div class="grid2"><div><h4>Mayores caídas: ganancia → pérdida (${sel.et})</h4>${caso(sel.casosGP, (x, y) => (y[1].ganancia_billones - y[0].ganancia_billones) - (x[1].ganancia_billones - x[0].ganancia_billones))}</div>
        <div><h4>Mayores recuperaciones: pérdida → ganancia (${sel.et})</h4>${caso(sel.casosPG, (x, y) => (y[0].ganancia_billones - y[1].ganancia_billones) - (x[0].ganancia_billones - x[1].ganancia_billones))}</div></div>`;
      const peor = [...pares].sort((a, b) => b.gp - a.gp)[0], mejor = [...pares].sort((a, b) => b.pg - b.gp - (a.pg - a.gp))[0];
      const top = [...sel.casosGP].sort((x, y) => (y[1].ganancia_billones - y[0].ganancia_billones) - (x[1].ganancia_billones - x[0].ganancia_billones))[0];
      const c = `<p>En ${sel.et}, <strong>${fInt(sel.gp)}</strong> empresas pasaron de ganancia a pérdida y <strong>${fInt(sel.pg)}</strong> de pérdida a ganancia (saldo ${sel.pg - sel.gp >= 0 ? "favorable" : "desfavorable"} de ${fInt(Math.abs(sel.pg - sel.gp))}). El periodo con más deterioro fue <strong>${peor.et}</strong> (${fInt(peor.gp)} empresas pasaron a pérdida) y el de mejor saldo neto <strong>${mejor.et}</strong>.${top ? ` El caso más grande de ${sel.et} fue <strong>${esc(top[0].razon_social_actual)}</strong>, que pasó de ${fNum(top[1].ganancia_billones, 2)} a ${fNum(top[0].ganancia_billones, 2)} billones.` : ""}</p>
        <p class="nota">Solo se detectan cambios de al menos 5.000 millones de COP; las empresas con resultado redondeado a 0 quedan en «cero (no medible)» y no se cuentan como cambio.</p>`;
      return { graficos: g, conclusion: c, resumen: `${sel.et}: ${fInt(sel.gp)} pasaron a pérdida y ${fInt(sel.pg)} a ganancia; más deterioro en ${peor.et}` };
    },
  },
];

/* ---------- Interfaz del módulo 2 ---------- */
const opcionesDe = (i) => (M2.opciones[i] ||= Object.fromEntries(PREGUNTAS[i].controles.map((c) => [c.k, c.ops[0][0]])));

function renderListaPreguntas() {
  let html = "", sec = "";
  PREGUNTAS.forEach((q, i) => {
    if (q.seccion !== sec) { sec = q.seccion; html += `<li class="lista-seccion">${esc(sec)}</li>`; }
    const h = M2.hechas.has(i);
    html += `<li><button class="paso ${h ? "is-done" : ""} ${M2.actual === i ? "is-active" : ""}" data-preg="${i}"><span class="paso__num">${h ? "✓" : i + 1}</span><span class="paso__txt">${esc(q.corto)}<span class="paso__estado">${h ? "Ejecutada" : "Pendiente"}</span></span></button></li>`;
  });
  html += `<li class="lista-seccion">Resumen</li><li><button class="paso ${M2.actual === PREGUNTAS.length ? "is-active" : ""}" data-preg="${PREGUNTAS.length}"><span class="paso__num">Σ</span><span class="paso__txt">Justificación de gráficos y conclusiones<span class="paso__estado">${M2.hechas.size} de ${PREGUNTAS.length} ejecutadas</span></span></button></li>`;
  $("#listaPreguntas").innerHTML = html;
  actualizarM3();
}

function renderPregunta() {
  GRAFICOS.length = 0;
  const cont = $("#detallePregunta");
  if (M2.actual === PREGUNTAS.length) { cont.innerHTML = vistaResumen(); return; }
  const i = M2.actual, q = PREGUNTAS[i], o = opcionesDe(i), hay = M2.df.length > 0, hecha = M2.hechas.has(i);
  const ctrls = q.controles.map((c) => `<label class="control">${esc(c.label)}<select data-ctrl="${c.k}">${c.ops.map(([v, l]) => `<option value="${v}" ${o[c.k] === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`).join("");
  const nav = `${i > 0 ? `<button class="btn btn--sm" data-irp="${i - 1}">← Anterior</button>` : ""}<button class="btn btn--sm" data-irp="${i + 1}">${i < PREGUNTAS.length - 1 ? "Siguiente →" : "Resumen →"}</button>`;
  let resultado = `<p class="muted">${hay ? "Pulsa <strong>Ejecutar pregunta</strong> para generar el gráfico y la conclusión." : "Carga datos: completa el módulo 1 o carga el CSV de la base limpia."}</p>`;
  if (hay && hecha) {
    try { const r = q.run(o); M2.resumen[i] = r.resumen; resultado = `${r.graficos}<div class="conclusion"><h3>Conclusión rápida</h3>${r.conclusion}</div>`; }
    catch (e) { console.error(e); resultado = `<div class="caja caja--aviso">No se pudo calcular esta pregunta con los datos cargados: ${esc(e.message)}</div>`; }
  }
  cont.innerHTML = `
    <div class="detalle__head">
      <div><div class="detalle__kicker">Pregunta ${i + 1} de ${PREGUNTAS.length} · ${esc(q.seccion)}</div><h2>${esc(q.pregunta)}</h2></div>
      <div class="detalle__botones">${nav}</div>
    </div>
    <div class="caja caja--porque"><h3>Gráfico recomendado: ${esc(q.grafico.nombre)}</h3>
      <p style="margin:6px 0 2px"><strong>Por qué este gráfico</strong></p><ul>${q.grafico.porque.map((p) => `<li>${p}</li>`).join("")}</ul>
      <p style="margin:6px 0 2px"><strong>Alternativas descartadas</strong></p><p>${q.grafico.descartados}</p>
      <p style="margin:6px 0 2px"><strong>Cómo leerlo</strong></p><p>${q.grafico.lectura}</p></div>
    <div class="ejecutar">
      ${ctrls}${q.usaAnio ? `<span class="control control--info">Año de análisis: <strong>${M2.anio ?? "—"}</strong> <span class="muted">(se cambia arriba)</span></span>` : `<span class="control control--info">Periodo: <strong>${M2.anios.length ? `${M2.anios[0]}–${M2.anios.at(-1)}` : "—"}</strong></span>`}
      <button class="btn btn--primary" data-accion="ejecutar-preg" ${hay ? "" : "disabled"}>${hecha ? "Volver a ejecutar" : "Ejecutar pregunta"}</button>
    </div>
    <div class="resultado">${hecha ? "<h3>Resultado</h3>" : ""}${resultado}</div>`;
  dibujarGraficos();
}

function vistaResumen() {
  const filas = PREGUNTAS.map((q, i) => [`<strong>${i + 1}</strong>`, esc(q.pregunta), `<strong>${esc(q.grafico.nombre)}</strong>`, q.grafico.porque[0], q.grafico.descartados,
    M2.resumen[i] ? esc(M2.resumen[i]) : `<span class="muted">Ejecuta la pregunta</span>`]);
  return `<div class="detalle__head"><div><div class="detalle__kicker">Resumen del módulo 2</div><h2>Justificación de gráficos y conclusiones</h2></div>
      <div class="detalle__botones"><button class="btn btn--sm" data-irp="${PREGUNTAS.length - 1}">← Anterior</button></div></div>
    <p>Criterios generales que guiaron la elección de cada gráfico:</p>
    <ul>
      <li><strong>Primero la tarea, después el gráfico.</strong> Comparar magnitudes → barras; ver una distribución → caja o puntos con rango; medir concentración → curva de Lorenz; ver cambios con signo en dos dimensiones → mapa de calor divergente; ver la composición de un total fijo → barras apiladas.</li>
      <li><strong>Medidas robustas.</strong> Por la asimetría extrema de las cifras, los resúmenes usan la mediana y los cuartiles, nunca el promedio solo.</li>
      <li><strong>Sin tortas ni ejes dobles.</strong> Las tortas no permiten comparar más de 4–5 categorías y los ejes dobles inducen a comparar escalas distintas.</li>
      <li><strong>El color tiene una función:</strong> identidad (series fijas), magnitud con signo (escala divergente) tono oscuro para resaltar al líder, o gris para lo que es contexto (el grupo «Otros»). La paleta corporativa (azul institucional, dorado, verde azulado, terracota, violeta y oliva) está validada para personas con daltonismo.</li>
      <li><strong>Cada gráfico trae su tabla de datos</strong> («Ver datos en tabla») y tooltips, para que ningún valor dependa solo del color.</li>
    </ul>
    <div class="tabla-wrap tabla-wrap--alta"><table class="tabla-just"><thead><tr><th>#</th><th>Pregunta</th><th>Gráfico recomendado</th><th>Por qué</th><th>Alternativas descartadas</th><th>Conclusión rápida</th></tr></thead>
    <tbody>${filas.map((f) => `<tr>${f.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    ${M2.hechas.size < PREGUNTAS.length && M2.df.length ? `<p class="muted">Usa <strong>Ejecutar todas las preguntas</strong> para completar la columna de conclusiones.</p>` : ""}`;
}

async function ejecutarPregunta(i) {
  if (!M2.df.length) return;
  M2.hechas.add(i); renderListaPreguntas(); renderPregunta();
}
async function ejecutarTodas() {
  if (!M2.df.length) return;
  ocupado(true, "Ejecutando las 9 preguntas…"); await pausa();
  PREGUNTAS.forEach((q, i) => { try { M2.resumen[i] = q.run(opcionesDe(i)).resumen; M2.hechas.add(i); } catch (e) { console.error(e); } });
  GRAFICOS.length = 0; ocupado(false);
  renderListaPreguntas(); renderPregunta();
  toast("Las 9 preguntas quedaron ejecutadas. Revisa cada una o el resumen.");
}
function recalcularResumen() {
  for (const i of M2.hechas) { try { M2.resumen[i] = PREGUNTAS[i].run(opcionesDe(i)).resumen; } catch (e) { console.error(e); } }
  GRAFICOS.length = 0;
}

function initModulo2() {
  const dz = $("#dropzone2"), inp = $("#archivo2");
  dz.addEventListener("click", () => inp.click());
  dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.click(); } });
  inp.addEventListener("change", () => cargarLimpio(inp.files[0]));
  ["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("is-over"); }));
  dz.addEventListener("drop", (e) => cargarLimpio(e.dataTransfer.files[0]));
  $("#listaPreguntas").addEventListener("click", (e) => { const b = e.target.closest("[data-preg]"); if (b) { M2.actual = +b.dataset.preg; renderListaPreguntas(); renderPregunta(); } });
  $("#detallePregunta").addEventListener("click", (e) => {
    const ir = e.target.closest("[data-irp]"); if (ir) { M2.actual = +ir.dataset.irp; renderListaPreguntas(); renderPregunta(); $("#detallePregunta").scrollIntoView({ block: "nearest" }); return; }
    if (e.target.closest("[data-accion='ejecutar-preg']")) ejecutarPregunta(M2.actual);
  });
  $("#detallePregunta").addEventListener("change", (e) => {
    const s = e.target.closest("[data-ctrl]"); if (!s) return;
    opcionesDe(M2.actual)[s.dataset.ctrl] = s.value;
    if (M2.hechas.has(M2.actual)) renderPregunta();
  });
  $("#m2Anio").addEventListener("change", (e) => { M2.anio = +e.target.value; recalcularResumen(); renderPregunta(); });
  $("#btnTodas").addEventListener("click", () => { irATab("preguntas"); ejecutarTodas(); });
  renderListaPreguntas(); renderPregunta();
}

/* ---------------------------------------------------------------------
   7. REGISTRO, DICCIONARIO Y EXPORTACIÓN
   --------------------------------------------------------------------- */
const ORDEN_COLS = ["nit", "razon_social", "razon_social_actual", "anio", "supervisor", "region", "region_original", "departamento", "ciudad",
  "ciiu", "ciiu_division", "ciiu_seccion", "macrosector", ...COLS_FIN, "log10_ingresos", "margen_neto", "roa", "roe", "endeudamiento",
  "tiene_perdida", "patrimonio_negativo", "anios_en_top", "en_los_5_anios", "ranking_ingresos", "crecimiento_ingresos", "ratios_confiables",
  "flag_ciudad_ambigua", "flag_cambio_macrosector", "flag_cambio_region", "flag_ecuacion_contable", "flag_ingresos_cero_redondeo",
  "flag_ganancia_cero_redondeo", "flag_activos_cero_redondeo", "flag_pasivos_cero_redondeo", "flag_patrimonio_cero_redondeo",
  "flag_atipico_ingresos", "flag_ratio_extremo"];
const DESCRIPCIONES = {
  nit: ["texto", "NIT sin comas. Llave de la empresa"], razon_social: ["texto", "Razón social reportada ese año (normalizada)"],
  razon_social_actual: ["texto", "Razón social del año más reciente del NIT"], anio: ["entero", "Año de corte de los estados financieros"],
  supervisor: ["texto", "Superintendencia que supervisa la empresa"], region: ["texto", "Región recalculada desde el departamento (tabla fija)"],
  region_original: ["texto", "Región tal como venía en la fuente"], departamento: ["texto", "Departamento de domicilio corregido"],
  ciudad: ["texto", "Ciudad de domicilio normalizada"], ciiu: ["texto", "Código CIIU Rev. 4 a 4 dígitos"], ciiu_division: ["entero", "Primeros 2 dígitos del CIIU"],
  ciiu_seccion: ["texto", "Sección CIIU (letra A-U)"], macrosector: ["texto", "Macrosector reportado en la fuente"],
  ingresos_billones: ["decimal", "Ingresos operacionales, billones de COP"], ganancia_billones: ["decimal", "Ganancia (pérdida) neta, billones de COP"],
  activos_billones: ["decimal", "Total activos, billones de COP"], pasivos_billones: ["decimal", "Total pasivos, billones de COP"],
  patrimonio_billones: ["decimal", "Total patrimonio, billones de COP"], log10_ingresos: ["decimal", "Logaritmo base 10 de los ingresos"],
  margen_neto: ["decimal", "Ganancia / ingresos (solo si ratios_confiables)"], roa: ["decimal", "Ganancia / activos (solo si ratios_confiables)"],
  roe: ["decimal", "Ganancia / patrimonio (si ratios_confiables y patrimonio > 0)"], endeudamiento: ["decimal", "Pasivos / activos (si activos > 0)"],
  tiene_perdida: ["booleano", "Ganancia < 0 (detecta pérdidas ≥ 5.000 millones)"], patrimonio_negativo: ["booleano", "Patrimonio < 0"],
  anios_en_top: ["entero", "Número de años (1-5) en el top 10.000"], en_los_5_anios: ["booleano", "Aparece los 5 años (panel balanceado)"],
  ranking_ingresos: ["entero", "Posición por ingresos dentro del año (1 = mayor)"], crecimiento_ingresos: ["decimal", "Variación de ingresos vs. año anterior (si ingresos previos ≥ umbral)"],
  ratios_confiables: ["booleano", "Ingresos y activos ≥ umbral; ratios sin distorsión por redondeo"], flag_ciudad_ambigua: ["booleano", "Ciudad registrada como 'ANTIOQUIA'"],
  flag_cambio_macrosector: ["booleano", "El NIT cambia de macrosector entre años"], flag_cambio_region: ["booleano", "El NIT cambia de región entre años"],
  flag_ecuacion_contable: ["booleano", "Activos ≠ Pasivos + Patrimonio (tolerancia 0,02)"], flag_ingresos_cero_redondeo: ["booleano", "Ingresos = 0 por redondeo"],
  flag_ganancia_cero_redondeo: ["booleano", "Ganancia = 0 por redondeo (|valor real| < 5.000 millones)"], flag_activos_cero_redondeo: ["booleano", "Activos = 0 por redondeo"],
  flag_pasivos_cero_redondeo: ["booleano", "Pasivos = 0 por redondeo"], flag_patrimonio_cero_redondeo: ["booleano", "Patrimonio = 0 por redondeo"],
  flag_atipico_ingresos: ["booleano", "Ingresos atípicamente altos (IQR sobre log10, por año)"], flag_ratio_extremo: ["booleano", "|Margen| > 100 %, |ROE| > 200 % o endeudamiento > 1,5"],
};

function construirSalidas() {
  const filas = [...S.df].sort((a, b) => a.anio - b.anio || a.ranking_ingresos - b.ranking_ingresos);
  S.limpio = { df: filas, filas, cols: ORDEN_COLS };
  S.diccionario = ORDEN_COLS.map((c) => [c, ...(DESCRIPCIONES[c] || ["", ""])]);
}

function resumenCalidad() {
  const o = S.crudo, d = S.df;
  const uniq = (arr) => new Set(arr).size;
  const filas = [
    ["Filas", fInt(o.length), fInt(d.length)],
    ["Columnas", S.encabezados.length, S.hechos.has(16) ? ORDEN_COLS.length : Object.keys(d[0] || {}).length],
    ["Departamentos únicos", uniq(o.map((r) => r["DEPARTAMENTO DOMICILIO"])), d[0]?.departamento !== undefined ? uniq(d.map((r) => r.departamento)) : "—"],
    ["Ciudades únicas", uniq(o.map((r) => r["CIUDAD DOMICILIO"])), d[0]?.ciudad !== undefined ? uniq(d.map((r) => r.ciudad)) : "—"],
    ["Regiones únicas", uniq(o.map((r) => r["REGIÓN"])), d[0]?.region !== undefined ? uniq(d.map((r) => r.region)) : "—"],
    ["Columnas financieras numéricas", 0, d[0] && typeof d[0].ingresos_billones === "number" ? COLS_FIN.length : 0],
    ["Registros con ratios confiables", "—", d[0]?.ratios_confiables !== undefined ? fInt(d.filter((r) => r.ratios_confiables).length) : "—"],
  ];
  return tabla(["indicador", "antes", "después"], filas, { num: [1, 2] });
}
const tablaRegistro = () => tabla(["paso", "acción", "registros afectados"], S.registro.map((r) => [r.paso, r.accion, fInt(r.afectadas)]), { num: [0, 2], alto: 520 });
const tablaDiccionario = () => tabla(["columna", "tipo", "descripción"], S.diccionario, { alto: 520 });

function limpiarSalidas() {
  $("#resumenCalidad").innerHTML = `<p class="muted">Aún no se ha ejecutado la limpieza.</p>`;
  $("#tablaRegistro").innerHTML = `<p class="muted">Cada paso ejecutado agrega aquí las acciones realizadas y los registros afectados.</p>`;
  $("#tablaDiccionario").innerHTML = `<p class="muted">Se genera en el paso 16.</p>`;
  $$("#tab-registro [data-export]").forEach((b) => (b.disabled = true));
  if (M2.origen === "modulo1") vaciarM2();
}

function actualizarSalidas() {
  if (S.hechos.has(2)) $("#resumenCalidad").innerHTML = resumenCalidad();
  if (S.registro.length) $("#tablaRegistro").innerHTML = tablaRegistro();
  if (S.hechos.has(16)) {
    $("#tablaDiccionario").innerHTML = tablaDiccionario();
    $$("#tab-registro [data-export]").forEach((b) => (b.disabled = false));
    if (M2.origen !== "csv") prepararM2(S.limpio.filas, "modulo1", "módulo 1");
  }
}

/* CSV de salida */
const csvCampo = (v) => {
  if (v == null || (typeof v === "number" && Number.isNaN(v))) return "";
  if (typeof v === "boolean") return v ? "True" : "False";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const aCSV = (enc, filas) => "﻿" + [enc.join(","), ...filas.map((f) => f.map(csvCampo).join(","))].join("\n");

let descargas = null;
try { if (window.claude && typeof window.claude.use === "function") window.claude.use("downloads").then((ns) => (descargas = ns)).catch(() => {}); } catch (_) { /* sin capacidad: descarga directa */ }

async function descargar(nombre, contenido) {
  const blob = new Blob([contenido], { type: "text/csv;charset=utf-8" });
  if (descargas) {
    try { await descargas.save({ filename: nombre, data: blob }); toast(`Archivo guardado: ${nombre}`); }
    catch (e) { toast(e && e.code === "declined" ? "Descarga cancelada." : `No se pudo descargar (${(e && (e.message || e.code)) || "error"}).`); }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

async function exportar(tipo) {
  if (!S.limpio) return;
  if (tipo === "limpio") {
    ocupado(true, "Generando CSV…"); await pausa();
    const txt = aCSV(ORDEN_COLS, S.limpio.filas.map((r) => ORDEN_COLS.map((c) => r[c])));
    ocupado(false);
    await descargar("empresas_grandes_colombia_limpio.csv", txt);
  } else if (tipo === "diccionario") await descargar("diccionario_datos.csv", aCSV(["columna", "tipo", "descripcion"], S.diccionario));
  else if (tipo === "registro") await descargar("registro_limpieza.csv", aCSV(["paso", "accion", "registros_afectados"], S.registro.map((r) => [r.paso, r.accion, r.afectadas])));
}

/* ---------------------------------------------------------------------
   8. MÓDULO 3: CONTEXTO Y DECISIONES DEL NEGOCIO
   Contenido del informe ejecutivo «Vender no es ganar». Las cifras se
   verificaron contra la base limpia (umbral de ratios: 0,5 billones).
   Se activa cuando las 9 preguntas del módulo 2 están ejecutadas.
   --------------------------------------------------------------------- */
const M3 = { actual: 0, desbloqueado: false };
const m3Listo = () => M2.df.length > 0 && M2.hechas.size === PREGUNTAS.length;
const SECTORES3 = ["Servicios", "Construcción", "Minero", "Agropecuario", "Manufactura", "Comercio"];
const CLAVE3 = { "Servicios": "SERVICIOS", "Construcción": "CONSTRUCCION", "Minero": "MINERO", "Agropecuario": "AGROPECUARIO", "Manufactura": "MANUFACTURA", "Comercio": "COMERCIO" };
const fuente3 = (t) => `<p class="m3-fuente">Fuente: ${t}</p>`;
const significa3 = (t) => `<div class="conclusion"><h3>Qué significa</h3><p>${t}</p></div>`;

const DATOS3 = {
  conc: { anios: ["2021", "2022", "2023", "2024", "2025"], gini: [0.75, 0.76, 0.74, 0.73, 0.72], top100: [36.2, 38.3, 36.9, 34.8, 33.2], top1000: [69.5, 70.4, 68.8, 67.1, 66.4], mitad: [7.5, 7.5, 8.1, 8.8, 9.0] },
  // % ingresos, % ganancias netas, % activos (2025)
  sect: { "Servicios": [26.4, 54.2, 44.2], "Construcción": [4.9, 6.2, 10.0], "Minero": [9.0, 10.0, 12.0], "Agropecuario": [2.3, 1.2, 1.8], "Manufactura": [22.9, 15.8, 15.9], "Comercio": [34.6, 12.5, 16.1] },
  // margen mediano, ROA mediano, endeudamiento mediano, % pérdidas 2025, % endeudamiento > 70 %
  riesgo: { "Minero": [17.6, 10.4, 38.5, 18.6, 7.9], "Construcción": [9.8, 3.3, 66.7, 4.2, 44.6], "Servicios": [8.8, 5.9, 58.9, 5.3, 33.2], "Manufactura": [4.3, 5.0, 57.3, 4.2, 20.9], "Agropecuario": [3.1, 3.7, 56.3, 5.0, 25.0], "Comercio": [2.1, 3.8, 63.6, 2.5, 41.2] },
  // % empresas, % ingresos (2025)
  region: [["Bogotá - Cundinamarca", 48.1, 56.4], ["Antioquia", 18.8, 17.2], ["Costa Pacífica", 10.3, 8.0], ["Costa Atlántica", 9.9, 10.6], ["Centro - Oriente", 5.7, 3.2], ["Eje Cafetero", 3.7, 2.6], ["Centro - Sur", 1.9, 1.3], ["Llanos", 1.6, 0.7]],
  evol: [["2021", 1306.3, 118.3, 302], ["2022", 1727.6, 166.2, 413], ["2023", 1908.7, 125.7, 499], ["2024", 1764.1, 116.2, 519], ["2025", 1852.8, 131.7, 417]],
};
const pct1 = (v) => NF(1).format(v) + " %";

const SECCIONES3 = [
  {
    corto: "Mensaje principal", grupo: "Panorama",
    titulo: "Vender no es ganar",
    html: () => `<p class="m3-lead">Análisis estructural del poder corporativo y la eficiencia operativa de las 10.000 empresas más grandes de Colombia, 2021–2025.</p>` +
      kpis([["33,2 %", "de los ingresos lo genera el top 100 (2025)"], ["0,72", "índice de Gini de los ingresos (2025)"], ["34,6 % vs 12,5 %", "Comercio: % de ingresos frente a % de ganancias"], ["48,1 %", "de las grandes empresas está en Bogotá - Cundinamarca"]]) +
      `<div class="conclusion"><h3>Mensaje principal</h3><p>La escala de ventas no equivale a rentabilidad ni a estabilidad. Quien decide sobre crédito, inversión o política pública debe mirar más allá del volumen de ingresos: la eficiencia (ROA), el nivel de endeudamiento y la concentración regional.</p></div>
      <p class="muted">Este módulo resume el informe ejecutivo del proyecto. Los módulos 1 y 2 muestran cómo se limpiaron los datos y cómo se obtuvo cada cifra.</p>` +
      fuente3("Informe ejecutivo del proyecto; Resumen analítico, tablas 3, 4 y 5."),
  },
  {
    corto: "Contexto y reto", grupo: "Panorama",
    titulo: "Contexto macroeconómico y reto empresarial, 2021–2025",
    html: () => `<p>Entre 2021 y 2025 la economía colombiana se reactivó tras la contracción de 2020, causada por la pandemia de COVID-19 y la caída de los precios del petróleo. La inversión en infraestructura de transporte, con el programa de concesiones 4G y los 28 proyectos del Plan Maestro de Transporte Intermodal (PMTI), funcionó como motor contracíclico del crecimiento, el empleo y la reducción de la pobreza monetaria.</p>
      <p>Las grandes empresas concentran la facturación y la demanda de insumos, pero muestran una brecha entre la escala de ventas y la rentabilidad real.</p>
      <div class="caja caja--porque"><h3>Reto del proyecto</h3><p>Analizar qué determina la eficiencia operativa, la concentración económica y la permanencia de las grandes empresas en Colombia, más allá del volumen de sus ingresos.</p></div>` +
      fuente3("Mejía y Delgado (2020), Fedesarrollo; informe ejecutivo del proyecto."),
  },
  {
    corto: "Datos y método", grupo: "Panorama",
    titulo: "Datos y método en 5 líneas",
    html: () => `<ul class="m3-lista">
      <li><strong>Fuente:</strong> información autorreportada ante seis superintendencias (Sociedades, Salud, Transporte, Vigilancia, Servicios Públicos y Financiera).</li>
      <li><strong>Datos:</strong> 50.000 registros, 10.000 empresas por año, 2021–2025.</li>
      <li><strong>Limpieza:</strong> homologación de departamentos, corrección de ciudades registradas como departamento, región recalculada y banderas en lugar de borrar datos (módulo 1).</li>
      <li><strong>Estadística:</strong> se usa la <strong>mediana</strong> y no el promedio, porque los estados financieros son muy asimétricos y tienen valores atípicos.</li>
      <li><strong>Ratios confiables:</strong> margen, ROA, ROE y endeudamiento se calculan sobre 1.809 registros con ingresos y activos de al menos 0,5 billones, para evitar distorsiones por redondeo.</li></ul>
      <div class="caja caja--aviso"><h3>Nota de verificación</h3><p>Al contrastar el informe con la base limpia se precisaron tres cifras: (1) Bogotá - Cundinamarca genera el <strong>56,4 %</strong> de los ingresos de 2025 (el informe decía 55 %); (2) el 67,4 % corresponde a los <strong>departamentos</strong> Bogotá D.C., Antioquia y Valle del Cauca; (3) el 39 % son <strong>5.917 de 15.032 empresas distintas</strong> que pasaron por el ranking y estuvieron los cinco años.</p></div>` +
      fuente3("Superintendencias de Colombia (2025); registro de limpieza del módulo 1."),
  },
  {
    corto: "Concentración del ingreso", grupo: "Hallazgos",
    titulo: "Cien empresas generan un tercio de los ingresos",
    html: () => {
      const c = DATOS3.conc;
      return `<p>La facturación está muy concentrada. El Gini pasó de 0,75 en 2021 a su máximo de 0,76 en 2022 y bajó a 0,72 en 2025. El top 100 (el 1 % del ranking) llegó al 38,3 % de los ingresos en 2022 y bajó al 33,2 % en 2025. En 2025, el top 1.000 concentró el 66,4 % y la mitad más pequeña del ranking, apenas el 9,0 %.</p>` +
        contenedorGrafico("Participación en los ingresos totales, 2021–2025", "% de los ingresos del top 10.000",
          (w) => svgLineas([{ nombre: "Top 1.000 (10 %)", color: AZUL_OSCURO, valores: c.top1000 }, { nombre: "Top 100 (1 %)", color: AZUL, valores: c.top100 }, { nombre: "50 % más pequeño", color: DORADO, valores: c.mitad }], c.anios,
            { ancho: w, ymax: 80, fmtEje: (v) => fInt(v) + " %", fmtTip: (v) => pct1(v) }),
          tabla(["año", "Gini", "top 100 (1 %)", "top 1.000 (10 %)", "50 % más pequeño"], c.anios.map((a, i) => [a, NF(2).format(c.gini[i]), pct1(c.top100[i]), pct1(c.top1000[i]), pct1(c.mitad[i])]), { num: [1, 2, 3, 4] })) +
        significa3("Cualquier choque sobre las 100 empresas principales afecta a un tercio de la facturación de las grandes empresas del país. La concentración bajó un poco desde 2022, pero sigue siendo alta.") +
        fuente3("Resumen analítico, tabla 4; módulo 2, pregunta de concentración.");
    },
  },
  {
    corto: "Vender no es ganar", grupo: "Hallazgos",
    titulo: "Comercio vende más; Servicios gana más",
    html: () => {
      const s = DATOS3.sect;
      const cats = SECTORES3.map((k) => ({ etiqueta: k, valores: [s[k][0], s[k][1]], tips: [`<b>${k}</b><br>Ingresos: ${pct1(s[k][0])}`, `<b>${k}</b><br>Ganancias netas: ${pct1(s[k][1])}`] }));
      return `<p>En 2025, Comercio generó el 34,6 % de los ingresos (640,6 billones) pero solo el 12,5 % de las ganancias netas. Servicios, con el 26,4 % de los ingresos (488,7 billones), se quedó con el 54,2 % de las ganancias y el 44,2 % de los activos. Manufactura queda en un punto intermedio (22,9 % de ingresos y 15,8 % de ganancias) y Minería aporta el 9,0 % de las ventas y el 10,0 % de las ganancias.</p>` +
        contenedorGrafico("Participación en ingresos frente a participación en ganancias netas, 2025", "% del total de las 10.000 empresas",
          (w) => svgBarrasAgrupadasH(cats, [{ nombre: "% de ingresos", color: AZUL }, { nombre: "% de ganancias netas", color: DORADO }], { fmt: (v) => pct1(v), ancho: w }),
          tabla(["macrosector", "% ingresos", "% ganancias netas", "% activos", "brecha (puntos)"], SECTORES3.map((k) => [k, pct1(s[k][0]), pct1(s[k][1]), pct1(s[k][2]), (s[k][1] - s[k][0] > 0 ? "+" : "") + NF(1).format(s[k][1] - s[k][0])]), { num: [1, 2, 3, 4] })) +
        significa3("Vender mucho no garantiza rentabilidad. Comercio opera con altos volúmenes y márgenes estrechos; Servicios rentabiliza activos de infraestructura e intangibles.") +
        fuente3("Resumen analítico, tabla 3; módulo 2, pregunta de ingresos y ganancias por sector.");
    },
  },
  {
    corto: "Rentabilidad y riesgo", grupo: "Hallazgos",
    titulo: "El riesgo cambia de forma según el sector",
    html: () => {
      const r = DATOS3.riesgo, orden = Object.keys(r);
      const cats = orden.map((k) => ({ etiqueta: k, valores: [r[k][0], r[k][2]], tips: [`<b>${k}</b><br>Margen neto mediano: ${pct1(r[k][0])}`, `<b>${k}</b><br>Endeudamiento mediano: ${pct1(r[k][2])}`] }));
      return `<p>Minería tiene el mayor margen neto mediano (17,6 %), el mayor ROA (10,4 %) y el menor endeudamiento (38,5 %), pero también la mayor proporción de empresas con pérdidas en 2025 (18,6 %). Construcción tiene un margen de 9,8 % con el endeudamiento más alto (66,7 %): el 44,6 % de sus empresas debe más del 70 % de sus activos. Comercio tiene el margen más bajo (2,1 %) y un endeudamiento de 63,6 %, aunque pocas pérdidas (2,5 %).</p>` +
        contenedorGrafico("Margen neto y endeudamiento medianos por macrosector, 2021–2025", "Mediana sobre registros con ratios confiables",
          (w) => svgBarrasAgrupadasH(cats, [{ nombre: "Margen neto mediano", color: AZUL }, { nombre: "Endeudamiento mediano", color: GRIS_CONTEXTO }], { fmt: (v) => pct1(v), ancho: w }),
          tabla(["macrosector", "margen mediano", "ROA mediano", "endeudamiento", "% con pérdidas (2025)", "% endeudamiento > 70 %"], orden.map((k) => [k, ...r[k].map(pct1)]), { num: [1, 2, 3, 4, 5] })) +
        significa3("En Minería el riesgo viene de la volatilidad de los precios internacionales; en Comercio y Construcción, de la presión sobre el capital de trabajo y la deuda.") +
        fuente3("Resumen analítico, tablas 6 y 7; módulo 2, preguntas de rentabilidad, endeudamiento y pérdidas.");
    },
  },
  {
    corto: "Región y evolución", grupo: "Hallazgos",
    titulo: "Doble concentración: pocas empresas y pocas regiones",
    html: () => {
      const g = DATOS3.region, e = DATOS3.evol;
      const cats = g.map(([k, a, b]) => ({ etiqueta: k, valores: [a, b], tips: [`<b>${k}</b><br>Empresas: ${pct1(a)}`, `<b>${k}</b><br>Ingresos: ${pct1(b)}`] }));
      return `<p>Bogotá - Cundinamarca reúne 4.807 de las grandes empresas (48,1 %) y el 56,4 % de los ingresos de 2025. Los departamentos de Bogotá D.C., Antioquia y Valle del Cauca suman el 67,4 % de las 10.000 empresas. Llanos (1,6 %) y Centro - Sur (1,9 %) tienen una presencia marginal.</p>
        <p>Los ingresos crecieron de 1.306,3 billones en 2021 a un máximo de 1.908,7 billones en 2023 y cerraron 2025 en 1.852,8. Las utilidades tuvieron su mejor año en 2022 (166,2 billones) y su punto más bajo en 2024 (116,2 billones).</p>` +
        `<div class="graficos-par">` +
        contenedorGrafico("Empresas e ingresos por región, 2025", "% del total del top 10.000",
          (w) => svgBarrasAgrupadasH(cats, [{ nombre: "% de empresas", color: AZUL }, { nombre: "% de ingresos", color: DORADO }], { fmt: (v) => pct1(v), ancho: w }),
          tabla(["región", "% empresas", "% ingresos"], g.map(([k, a, b]) => [k, pct1(a), pct1(b)]), { num: [1, 2] })) +
        contenedorGrafico("Ingresos y utilidades totales, 2021–2025", "Billones de COP, valores nominales",
          (w) => svgLineas([{ nombre: "Ingresos", color: AZUL, valores: e.map((x) => x[1]) }, { nombre: "Utilidades", color: DORADO, valores: e.map((x) => x[2]) }], e.map((x) => x[0]),
            { ancho: w, fmtEje: (v) => fInt(v), fmtTip: (v) => NF(1).format(v) + " billones" }),
          tabla(["año", "ingresos (billones)", "utilidades (billones)", "empresas con pérdida"], e.map((x) => [x[0], NF(1).format(x[1]), NF(1).format(x[2]), fInt(x[3])]), { num: [1, 2, 3] })) +
        `</div>` +
        significa3("Hay una doble concentración, de mercado y geográfica: el desempeño de las grandes empresas depende casi por completo de tres centros urbanos.") +
        fuente3("Resumen analítico, tablas 1 y 5; base limpia (ingresos por región); módulo 2, preguntas de región y evolución.");
    },
  },
  {
    corto: "Recomendaciones", grupo: "Decisiones",
    titulo: "Cinco recomendaciones: del dato a la decisión",
    html: () => {
      const recs = [
        ["Mitigar el riesgo sistémico", "El top 100 genera el 33,2 % de los ingresos (2025).", "Alta vulnerabilidad ante choques en las empresas líderes.", "Supervisión macroprudencial del top 100 y líneas de fomento para el segmento medio.", "Gobierno (MinComercio), bancos y reguladores", "Resumen analítico, tabla 4"],
        ["Descentralizar la producción", "Bogotá - Cundinamarca reúne el 48,1 % de las empresas y el 56,4 % de los ingresos.", "Fuerte desequilibrio territorial.", "Beneficios para instalar operaciones en regiones periféricas y priorizar vías secundarias.", "Gobierno y entidades de fomento", "Resumen analítico, tabla 5; base limpia"],
        ["Gestionar el crédito en Comercio", "Comercio: 34,6 % de los ingresos, 12,5 % de las ganancias y 41,2 % de empresas con endeudamiento > 70 %.", "Operación masiva con márgenes delgados (2,1 % mediano).", "Exigir indicadores de rotación de cartera e inventario antes de ampliar cupos.", "Bancos y proveedores a crédito", "Resumen analítico, tablas 3 y 6"],
        ["Cubrir el riesgo en Minería", "Minería: margen mediano de 17,6 %, pero 18,6 % de empresas con pérdidas en 2025.", "Alta volatilidad ligada a los precios de las materias primas.", "Exigir coberturas financieras y garantías líquidas.", "Bancos e inversionistas", "Resumen analítico, tablas 6 y 7"],
        ["Priorizar la infraestructura", "Invertir 0,5 % del PIB al año en los 28 proyectos del PMTI generaría 159.000 empleos al año y 0,8 puntos de PIB.", "La infraestructura tiene un multiplicador alto (2,72).", "Acelerar licitaciones APP e incentivar la inversión institucional.", "Gobierno e inversionistas institucionales", "Mejía y Delgado (2020), fuente externa al dataset"],
      ];
      return `<div class="m3-recs">${recs.map(([t, d, s, dec, q, f], i) => `<article class="m3-rec"><div class="m3-rec__n">${i + 1}</div><div><h3>${esc(t)}</h3>
        <dl><dt>Dato</dt><dd>${esc(d)}</dd><dt>Qué significa</dt><dd>${esc(s)}</dd><dt>Decisión sugerida</dt><dd>${esc(dec)}</dd><dt>Para quién</dt><dd>${esc(q)}</dd></dl>
        <p class="m3-fuente">Fuente: ${esc(f)}</p></div></article>`).join("")}</div>`;
    },
  },
  {
    corto: "Matriz de decisiones", grupo: "Decisiones",
    titulo: "Qué decisiones permite tomar este dataset",
    html: () => tabla(["tipo de usuario", "decisión posible", "hallazgo que la respalda", "precaución"], [
      ["Bancos y entidades financieras", "Ajustar cupos de crédito y exigir garantías operativas por sector", "Comercio factura el 34,6 %, con margen mediano de 2,1 % y 41,2 % de empresas con endeudamiento > 70 % (tablas 3 y 6)", "Facturar mucho no garantiza solvencia ni capacidad de pago"],
      ["Inversionistas nacionales y extranjeros", "Priorizar Servicios e infraestructura frente a sectores extractivos volátiles", "Servicios concentra el 54,2 % de las ganancias netas y el 44,2 % de los activos en 2025 (tabla 3)", "Minería tiene margen alto (17,6 %), pero el 18,6 % de sus empresas reportó pérdidas en 2025"],
      ["Gobierno y entidades de fomento", "Incentivos tributarios y de crédito en regiones periféricas", "Bogotá - Cundinamarca concentra el 48,1 % de las empresas y el 56,4 % de los ingresos (tabla 5)", "Evitar subsidios genéricos; segmentar por tamaño y territorio"],
      ["Empresas y proveedores", "Elegir clientes a crédito evaluando rotación, margen y permanencia", "Solo 5.917 de 15.032 empresas (39 %) estuvieron en el ranking los cinco años (sección 8)", "Entre 1.400 y 1.800 empresas entran y salen del ranking cada año"],
    ]) + `<div class="conclusion"><h3>Cómo usar esta matriz</h3><p>Cada decisión se apoya en una cifra del dataset. Antes de aplicarla a una empresa concreta, revisa sus estados financieros: el análisis describe sectores y regiones, no casos individuales.</p></div>` +
      fuente3("Informe ejecutivo, matriz de decisiones; Resumen analítico."),
  },
  {
    corto: "Limitaciones y fuentes", grupo: "Decisiones",
    titulo: "Limitaciones del análisis y fuentes consultadas",
    html: () => `<h3>Limitaciones</h3><ol class="m3-lista">
      <li><strong>Solo grandes empresas:</strong> el dataset incluye las 10.000 más grandes por ingresos; no refleja a las mipymes ni a la informalidad.</li>
      <li><strong>Pesos corrientes:</strong> las cifras son nominales e incluyen la inflación del periodo 2021–2025.</li>
      <li><strong>Redondeo:</strong> la fuente reporta billones con dos decimales, así que solo se detectan pérdidas o patrimonios negativos desde unos 5.000 millones de pesos.</li>
      <li><strong>Datos autorreportados:</strong> provienen de los estados financieros entregados a los supervisores; las políticas contables pueden variar entre empresas.</li></ol>
      <h3>Fuentes consultadas</h3><ul class="m3-lista m3-fuentes">
      <li>Becerra, A. et al. (2017). <em>Análisis de multiplicadores a través de la matriz de contabilidad social (SAM)</em>. Bogotá, Colombia.</li>
      <li>Calderón, C. y Servén, L. (2004). <em>The Effects of Infrastructure Development on Growth and Income Distribution</em>. World Bank Policy Research Working Paper No. 3400.</li>
      <li>Mejía, L. F. y Delgado, M. (2020). <em>Impacto económico del Plan Maestro de Transporte Intermodal (PMTI)</em>. Fedesarrollo.</li>
      <li>Rodríguez-Roman, O. A. (2026). Mapping Corporate Power in Colombia: An Analysis of the Performance, Efficiency, and Concentration of the 10,000 Largest Companies. <em>INGE CUC, 22</em>(2). https://dx.doi.org/10.17981/ingecuc.22.2.2026.05</li>
      <li>Superintendencia de Sociedades de Colombia. (2025). <em>Base de datos de las 10.000 empresas más grandes de Colombia (2021–2025)</em>.</li></ul>`,
  },
];

function renderListaM3() {
  let html = "", g = "";
  SECCIONES3.forEach((s, i) => {
    if (s.grupo !== g) { g = s.grupo; html += `<li class="lista-seccion">${esc(g)}</li>`; }
    html += `<li><button class="paso ${M3.actual === i ? "is-active" : ""}" data-m3="${i}"><span class="paso__num">${i + 1}</span><span class="paso__txt">${esc(s.corto)}</span></button></li>`;
  });
  $("#listaContexto").innerHTML = html;
}
function renderM3() {
  GRAFICOS.length = 0;
  renderListaM3();
  const i = M3.actual, s = SECCIONES3[i], n = SECCIONES3.length;
  const nav = `${i > 0 ? `<button class="btn btn--sm" data-irm3="${i - 1}">← Anterior</button>` : ""}${i < n - 1 ? `<button class="btn btn--sm" data-irm3="${i + 1}">Siguiente →</button>` : ""}`;
  $("#detalleContexto").innerHTML = `<div class="detalle__head"><div><div class="detalle__kicker">${esc(s.grupo)} · ${i + 1} de ${n}</div><h2>${esc(s.titulo)}</h2></div><div class="detalle__botones">${nav}</div></div><div class="m3-cuerpo">${s.html()}</div>`;
  dibujarGraficos();
}
/** Se llama cada vez que cambia el estado del módulo 2. */
function actualizarM3() {
  const ok = m3Listo(), antes = M3.desbloqueado;
  M3.desbloqueado = ok;
  const tab = $(".tab[data-tab='contexto']"), btn = $("#btnContexto"), est = $("#m3Estado");
  if (!tab) return;
  tab.classList.toggle("tab--bloqueada", !ok); tab.setAttribute("aria-disabled", String(!ok));
  tab.querySelector(".candado").style.display = ok ? "none" : "";
  btn.disabled = !ok;
  est.innerHTML = ok ? `<span class="ok">✓ Módulo 3 disponible</span>` : `${M2.hechas.size} de ${PREGUNTAS.length} preguntas ejecutadas.`;
  $("#zonaM3").classList.toggle("is-on", ok);
  $("#zonaM3Titulo").textContent = ok ? "Disponible" : "Bloqueado";
  $("#zonaM3Txt").textContent = ok ? "Las 9 preguntas del módulo 2 están ejecutadas" : "Se activa al ejecutar las 9 preguntas del módulo 2";
  $("#iconoM3 path").setAttribute("d", ok ? "M5 12.5l4.5 4.5L19 7.5" : "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z");
  if (ok && !antes) toast("Módulo 3 habilitado: ya puedes ver el contexto y las decisiones del negocio.");
  if (!ok && $("#tab-contexto").classList.contains("is-active")) irATab("preguntas");
}
function initModulo3() {
  $("#listaContexto").addEventListener("click", (e) => { const b = e.target.closest("[data-m3]"); if (b) { M3.actual = +b.dataset.m3; renderM3(); } });
  $("#detalleContexto").addEventListener("click", (e) => { const b = e.target.closest("[data-irm3]"); if (b) { M3.actual = +b.dataset.irm3; renderM3(); $("#detalleContexto").scrollIntoView({ block: "nearest" }); } });
  $("#btnContexto").addEventListener("click", () => { irATab("contexto"); $(".tabs").scrollIntoView({ behavior: "smooth", block: "start" }); });
  actualizarM3();
}

/* ---------------------------------------------------------------------
   EVENTOS
   --------------------------------------------------------------------- */
function irATab(nombre) {
  if (nombre === "contexto" && !m3Listo()) { toast(`El módulo 3 se activa al ejecutar las 9 preguntas del módulo 2 (${M2.hechas.size} de ${PREGUNTAS.length} ejecutadas).`); return; }
  $$(".tab").forEach((x) => { const on = x.dataset.tab === nombre; x.classList.toggle("is-active", on); x.setAttribute("aria-selected", on); });
  $$(".tabpanel").forEach((p) => p.classList.toggle("is-active", p.id === "tab-" + nombre));
  if (nombre === "preguntas") renderPregunta();
  if (nombre === "contexto") renderM3();
}

function initEventos() {
  const dz = $("#dropzone"), inp = $("#archivo");
  dz.addEventListener("click", () => inp.click());
  dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.click(); } });
  inp.addEventListener("change", () => cargarArchivo(inp.files[0]));
  ["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("is-over"); }));
  dz.addEventListener("drop", (e) => cargarArchivo(e.dataTransfer.files[0]));

  $$(".tab").forEach((t) => t.addEventListener("click", () => irATab(t.dataset.tab)));

  $("#listaPasos").addEventListener("click", (e) => { const b = e.target.closest("[data-paso]"); if (b) { S.actual = +b.dataset.paso; renderPasos(); renderDetalle(); } });
  $("#detallePaso").addEventListener("click", (e) => {
    const ir = e.target.closest("[data-ir]"); if (ir) { S.actual = +ir.dataset.ir; renderPasos(); renderDetalle(); $("#detallePaso").scrollIntoView({ block: "nearest" }); return; }
    if (e.target.closest("[data-accion='ejecutar']")) ejecutarPaso(S.actual);
  });
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-export]"); if (b && !b.disabled) exportar(b.dataset.export); });

  $("#btnTodo").addEventListener("click", () => { irATab("limpieza"); ejecutarPaso(PASOS.length - 1); });
  $("#btnReiniciar").addEventListener("click", () => { reiniciar(); ejecutarPaso(0); toast("Se reinició la limpieza desde los datos originales."); });
  $("#umbral").addEventListener("change", (e) => cambiarUmbral(parseFloat(e.target.value)));
}

initEventos();
initModulo2();
initModulo3();
initTooltip();
cargarBaseIncluida();
let _rs; addEventListener("resize", () => { clearTimeout(_rs); _rs = setTimeout(dibujarGraficos, 150); });
renderPasos();
renderDetalle();

// Genera los datos AGREGADOS de la encuesta de satisfacción CIPAS para la página.
// Nunca exporta nombres, correos ni respuestas individuales.
//
// Uso (desde esta carpeta):
//   npm install
//   node --max-old-space-size=8192 generar.mjs "ruta\Encuesta de satisfacción CIPAS.xlsx"
//
// Lee las hojas "Base_Unificada" (formulario anterior, P1-P3) y "Base_Formulario_2025"
// (formulario nuevo, desde octubre de 2025) y escribe:
//   data/satisfaccion-cipas.json                  (lo que lee la sección #satisfaccion)
//   data/satisfaccion-cipas.csv                   (resumen por periodo, formulario anterior)
//   data/satisfaccion-cipas-formulario-2025.csv   (resumen por periodo, formulario nuevo)
//
// Para agregar datos nuevos: añade las filas nuevas a Base_Unificada (mismas
// columnas) y vuelve a correr este script.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";

const archivo = process.argv[2];
if (!archivo) { console.error("Falta la ruta del Excel."); process.exit(1); }

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const salida = path.join(raiz, "data");
fs.mkdirSync(salida, { recursive: true });

const wb = XLSX.readFile(archivo, { dense: true, sheets: ["Base_Unificada", "Base_Formulario_2025"] });
const hoja = wb.Sheets["Base_Unificada"];
if (!hoja) { console.error('No existe la hoja "Base_Unificada".'); process.exit(1); }
const filas = XLSX.utils.sheet_to_json(hoja, { defval: "" });

const MIN_N = 30;            // por debajo, el grupo se marca como muestra pequeña
const MIN_N_MOSTRAR = 10;    // por debajo, el grupo no se grafica
const PERIODOS = ["16-01", "16-02", "8-03", "16-04", "16-05", "8-06"]; // orden dentro del año

// --- Año académico de cada respuesta -------------------------------------
// Año de la fecha de respuesta; si el periodo es de segundo semestre (16-04,
// 16-05) y se respondió en enero, pertenece al año anterior (el 16-05 cierra en
// enero). De febrero en adelante se deja en su año: suele ser un periodo mal marcado.
// Fechas inválidas: año más frecuente de su misma exportación.
const fecha = v => (typeof v === "number" && v > 3000 ? XLSX.SSF.parse_date_code(v) : null);
const modaPorFuente = {};
for (const f of filas) {
  const d = fecha(f["Fecha de respuesta"]);
  if (!d) continue;
  const m = (modaPorFuente[f["Fuente"]] ??= {});
  m[d.y] = (m[d.y] || 0) + 1;
}
const anioDe = f => {
  const d = fecha(f["Fecha de respuesta"]);
  const p = String(f["Periodo académico"]).trim();
  if (!d) {
    const m = modaPorFuente[f["Fuente"]] || {};
    return Number(Object.keys(m).sort((a, b) => m[b] - m[a])[0]) || null;
  }
  if (d.m === 1 && (p === "16-04" || p === "16-05")) return d.y - 1;
  return d.y;
};

// --- Agregación ------------------------------------------------------------
const num = v => (typeof v === "number" && v >= 1 && v <= 5 ? v : null);
function resumen(grupo) {
  const r = { n: grupo.length };
  for (const k of ["P1", "P2", "P3"]) {
    const vals = grupo.map(f => num(f[`${k} (1-5)`])).filter(v => v !== null);
    r[k.toLowerCase()] = vals.length ? +(100 * vals.filter(v => v >= 4).length / vals.length).toFixed(1) : null;
  }
  const ind = grupo.map(f => Number(f["Índice promedio (1-5)"])).filter(v => v >= 1 && v <= 5);
  r.indice = ind.length ? +(ind.reduce((a, b) => a + b, 0) / ind.length).toFixed(2) : null;
  const rec = grupo.filter(f => /^s[ií]$/i.test(String(f["Recomendaría"]).trim())).length;
  r.recomienda = +(100 * rec / grupo.length).toFixed(1);
  r.muestraPequena = grupo.length < MIN_N;
  return r;
}
function conteo(grupo, col, excluir = []) {
  const c = {};
  for (const f of grupo) {
    const v = String(f[col]).trim() || "Sin respuesta";
    if (excluir.includes(v)) continue;
    c[v] = (c[v] || 0) + 1;
  }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([categoria, n]) => ({ categoria, n }));
}
const agrupar = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); (m[k] ??= []).push(x); return m; }, {});

const validas = filas.map(f => ({ ...f, _anio: anioDe(f), _periodo: String(f["Periodo académico"]).trim() }))
  .filter(f => f._anio && PERIODOS.includes(f._periodo));

const porPeriodo = Object.values(agrupar(validas, f => `${f._anio}|${f._periodo}`))
  .filter(g => g.length >= MIN_N_MOSTRAR)
  .map(g => {
    const { _anio: anio, _periodo: periodo } = g[0];
    return {
      anio, periodo, clave: `${anio} · ${periodo}`, ...resumen(g),
      tipologias: Object.entries(agrupar(g, f => f["Tipología"] || "Sin dato"))
        .filter(([, t]) => t.length >= MIN_N_MOSTRAR)
        .map(([tipologia, t]) => ({ tipologia, ...resumen(t) }))
        .sort((a, b) => b.n - a.n),
      gusto: conteo(g, "Categoría: lo que gustó", ["Sin respuesta", "Sin aspecto específico", "Otro"]),
      mejorar: conteo(g, "Categoría: a mejorar", ["Sin respuesta", "Otro"]),
    };
  })
  .sort((a, b) => a.anio - b.anio || PERIODOS.indexOf(a.periodo) - PERIODOS.indexOf(b.periodo));

const porAnio = Object.values(agrupar(validas, f => f._anio))
  .filter(g => g.length >= MIN_N_MOSTRAR)
  .map(g => ({
    anio: g[0]._anio, periodos: new Set(g.map(f => f._periodo)).size, ...resumen(g),
    tipologias: Object.entries(agrupar(g, f => f["Tipología"] || "Sin dato"))
      .filter(([, t]) => t.length >= MIN_N_MOSTRAR)
      .map(([tipologia, t]) => ({ tipologia, ...resumen(t) }))
      .sort((a, b) => b.n - a.n),
  }))
  .sort((a, b) => a.anio - b.anio);

const datos = {
  actualizado: new Date().toISOString().slice(0, 10),
  fuente: "Encuesta de satisfacción CIPAS (Microsoft Forms) — Vida Académica, VIACI",
  escala: "Likert 1 a 5. % de satisfacción = respuestas «De acuerdo» o «Totalmente de acuerdo».",
  preguntas: {
    p1: "Satisfacción con la atención, la dinámica y los recursos",
    p2: "Cumplimiento de expectativas",
    p3: "Aprendizaje significativo",
  },
  minMuestra: MIN_N,
  total: filas.length,
  excluidas: filas.length - porPeriodo.reduce((a, p) => a + p.n, 0),
  general: resumen(filas),
  gusto: conteo(filas, "Categoría: lo que gustó", ["Sin respuesta", "Sin aspecto específico", "Otro"]),
  mejorar: conteo(filas, "Categoría: a mejorar", ["Sin respuesta", "Otro"]),
  porAnio,
  porPeriodo,
  formulario2025: formularioNuevo(),
};

fs.writeFileSync(path.join(salida, "satisfaccion-cipas.json"), JSON.stringify(datos, null, 1));

const csv = [["Año", "Periodo", "Respuestas", "% P1", "% P2", "% P3", "Índice (1-5)", "% Recomendaría"].join(";"),
  ...porPeriodo.map(p => [p.anio, p.periodo, p.n, p.p1, p.p2, p.p3, p.indice, p.recomienda].join(";").replace(/\./g, ","))];
fs.writeFileSync(path.join(salida, "satisfaccion-cipas.csv"), "﻿" + csv.join("\r\n"));
if (datos.formulario2025) {
  const F = datos.formulario2025;
  const csv2 = [["Año", "Periodo", "Respuestas", "% Invitación", "% Metodología", "% Recursos", "% Continuidad", "Índice (1-5)"].join(";"),
    ...F.porPeriodo.map(p => [p.anio, p.periodo, p.n, p.inv, p.met, p.rec, p.con, p.indice].join(";").replace(/\./g, ","))];
  fs.writeFileSync(path.join(salida, "satisfaccion-cipas-formulario-2025.csv"), "﻿" + csv2.join("\r\n"));
  console.log(`Formulario nuevo: ${F.total} respuestas · ${F.porPeriodo.length} periodos · índice ${F.general.indice}`);
}

console.log(`Respuestas: ${filas.length} · en series: ${filas.length - datos.excluidas} · periodos: ${porPeriodo.length} · años: ${porAnio.length}`);
for (const p of porPeriodo) console.log(`  ${p.clave}: n=${p.n} P1=${p.p1}% P2=${p.p2}% P3=${p.p3}% índice=${p.indice}${p.muestraPequena ? " (muestra pequeña)" : ""}`);

// --- Formulario nuevo (desde octubre de 2025): hoja Base_Formulario_2025 ---------------
// Hace preguntas distintas a P1-P3: 4 comunes, propias de cada tipología, 2 sobre el
// docente y una de selección múltiple de aspectos a mejorar. Solo se exportan agregados.
function formularioNuevo() {
  const h = wb.Sheets["Base_Formulario_2025"];
  if (!h) return null;
  const F = XLSX.utils.sheet_to_json(h, { defval: "" });
  const COM = { inv: "Invitación (1-5)", met: "Metodología (1-5)", rec: "Recursos (1-5)", con: "Continuidad (1-5)" };
  const val = v => (typeof v === "number" && v >= 1 && v <= 5 ? v : null);
  const acuerdo = (g, col) => {
    const v = g.map(f => val(f[col])).filter(x => x !== null);
    return v.length ? +(100 * v.filter(x => x >= 4).length / v.length).toFixed(1) : null;
  };
  const res = g => {
    const r = { n: g.length };
    for (const [k, col] of Object.entries(COM)) r[k] = acuerdo(g, col);
    const ind = g.map(f => Number(f["Índice preguntas comunes (1-5)"])).filter(v => v >= 1 && v <= 5);
    r.indice = ind.length ? +(ind.reduce((a, b) => a + b, 0) / ind.length).toFixed(2) : null;
    r.muestraPequena = g.length < MIN_N;
    return r;
  };
  const especificas = Object.keys(F[0] || {}).filter(c => c.includes(" · "));
  const porPeriodo = Object.values(agrupar(
      F.filter(f => f["Año"] && PERIODOS.includes(String(f["Periodo académico"]).trim())),
      f => f["Año"] + "|" + String(f["Periodo académico"]).trim()))
    .filter(g => g.length >= MIN_N_MOSTRAR)
    .map(g => {
      const anio = Number(g[0]["Año"]), periodo = String(g[0]["Periodo académico"]).trim();
      return { anio, periodo, clave: `${anio} · ${periodo}`, ...res(g) };
    })
    .sort((a, b) => a.anio - b.anio || PERIODOS.indexOf(a.periodo) - PERIODOS.indexOf(b.periodo));
  const NOMBRE = { PM: "Primera Matrícula (PM)", CC: "Cursos de Complejidad (CC)", "H-Mediador": "Dinamizadas por H-Mediador",
    Territorial: "Territoriales", "H-Estudiantes": "Dinamizadas por H-Estudiantes" };
  const tipologias = Object.entries(agrupar(F, f => f["Tipología"] || "Sin dato"))
    .filter(([t, g]) => t !== "Sin dato" && g.length >= MIN_N_MOSTRAR)
    .map(([t, g]) => ({
      tipologia: NOMBRE[t] || t, ...res(g),
      especificas: especificas.filter(c => c.startsWith(t + " · "))
        .map(c => ({ pregunta: c.split(" · ")[1], n: g.filter(f => val(f[c]) !== null).length, acuerdo: acuerdo(g, c) })),
    }))
    .sort((a, b) => b.n - a.n);
  const docente = especificas.filter(c => c.startsWith("Docente · "))
    .map(c => ({ pregunta: c.split(" · ")[1], n: F.filter(f => val(f[c]) !== null).length, acuerdo: acuerdo(F, c) }));
  // Opciones fijas de la pregunta de selección múltiple (el texto libre de "Otra" no se publica)
  const OPCIONES = ["Manejo del tiempo", "Interacción de los participantes", "Espacios para la participación e interacción",
    "Recursos y materiales de apoyo", "Dominio y profundidad de los temas", "Organización y logística", "Claridad en las explicaciones"];
  const texto = f => String(f["Aspectos a mejorar"]);
  const mejorar = OPCIONES.map(o => ({ categoria: o, n: F.filter(f => texto(f).includes(o)).length })).sort((a, b) => b.n - a.n);
  return {
    total: F.length,
    preguntas: {
      inv: "La invitación me motivó a participar",
      met: "La metodología me motivó a interactuar",
      rec: "Los recursos fueron adecuados",
      con: "La CIPAS me motivó a seguir estudiando",
    },
    general: res(F), porPeriodo, tipologias, docente, mejorar,
    conMejora: F.filter(f => OPCIONES.some(o => texto(f).includes(o))).length,
  };
}

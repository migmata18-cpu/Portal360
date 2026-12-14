// ARCHIVO GENERADO por «npm run motor» a partir de src/servidor y src/dominio. No editar a mano.
// src/utilidades/fechas.ts
function aISO(fecha) {
	const mes = String(fecha.getMonth() + 1).padStart(2, "0");
	const dia = String(fecha.getDate()).padStart(2, "0");
	return `${fecha.getFullYear()}-${mes}-${dia}`;
}
function aFecha(iso) {
	const [anio, mes, dia] = iso.split("-").map(Number);
	return new Date(anio, mes - 1, dia);
}
function sumarDias(iso, dias) {
	const fecha = aFecha(iso);
	fecha.setDate(fecha.getDate() + dias);
	return aISO(fecha);
}
function fechasEntre(desde, hasta) {
	const fechas = [];
	for (let f = desde; f <= hasta; f = sumarDias(f, 1)) fechas.push(f);
	return fechas;
}
function formatear(iso) {
	return aFecha(iso).toLocaleDateString("es-VE", {
		day: "numeric",
		month: "short",
		year: "numeric"
	});
}

// src/dominio/desempeno.ts
const num$3 = (n) => n.toLocaleString("es-VE", { maximumFractionDigits: 2 });
const redondear$1 = (n) => Math.round(n * 10) / 10;
function cumplimiento(meta, alcanzado, sentido) {
	if (sentido === "Mayor es mejor") {
		const bruto = alcanzado / meta * 100;
		return {
			porcentaje: redondear$1(Math.min(Math.max(bruto, 0), 100)),
			regla: `${num$3(alcanzado)} ÷ ${num$3(meta)} × 100 = ${num$3(redondear$1(bruto))} %${bruto > 100 ? " (tope 100 %)" : ""}`
		};
	}
	if (alcanzado <= meta) return {
		porcentaje: 100,
		regla: `${num$3(alcanzado)} ≤ ${num$3(meta)}: meta cumplida = 100 %`
	};
	const bruto = meta / alcanzado * 100;
	return {
		porcentaje: redondear$1(bruto),
		regla: `${num$3(meta)} ÷ ${num$3(alcanzado)} × 100 = ${num$3(redondear$1(bruto))} %`
	};
}
const definitiva = (e) => e.estado === "Validada" || e.estado === "Cerrada";
function cumplimientoObjetivo(o) {
	if (o.sentido === "Menor es mejor" && !o.avances.length) return 0;
	return cumplimiento(o.meta, o.alcanzado, o.sentido).porcentaje;
}
function estadoObjetivo(o, hoy) {
	if (cumplimientoObjetivo(o) >= 100) return "Cumplido";
	if (hoy > o.limite) return "Vencido";
	return o.avances.length || o.alcanzado > 0 ? "En progreso" : "Pendiente";
}
const MESES = {
	Mensual: 1,
	Trimestral: 3,
	Semestral: 6,
	Anual: 12
};
function cierreSugerido(inicio, periodicidad) {
	const d = aFecha(inicio);
	const fin = new Date(d.getFullYear(), d.getMonth() + MESES[periodicidad], d.getDate());
	const iso = `${fin.getFullYear()}-${String(fin.getMonth() + 1).padStart(2, "0")}-${String(fin.getDate()).padStart(2, "0")}`;
	return sumarDias(iso, -1);
}

// src/dominio/bonos.ts
const PENALIZACION_RETARDO = 25;
const num$2 = (n) => n.toLocaleString("es-VE", { maximumFractionDigits: 2 });
const r1 = (n) => Math.round(n * 10) / 10;
const r2$1 = (n) => Math.round(n * 100) / 100;
const dinero = (n, moneda) => `${n.toLocaleString("es-VE", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2
})} ${moneda}`;
function reconocimientosDe(empleadoId, d) {
	const todos = /* @__PURE__ */ new Map();
	const de = (xs) => xs.filter((x) => !empleadoId || x.empleadoId === empleadoId);
	for (const r of de(d.reconocimientos)) todos.set(`induccion:${r.rutaId}:${r.tipo}`, {
		clave: `induccion:${r.rutaId}:${r.tipo}`,
		empleadoId: r.empleadoId,
		categoria: "Inducción",
		titulo: r.tipo,
		fecha: r.fecha.slice(0, 10),
		origen: "Inducción",
		estado: r.anulado ? "Anulado" : "Validado"
	});
	for (const i of de(d.incidencias).filter((x) => x.tipo === "Reconocimiento")) todos.set(`incidencia:${i.id}`, {
		clave: `incidencia:${i.id}`,
		empleadoId: i.empleadoId,
		categoria: "Ordinario",
		titulo: i.descripcion,
		fecha: i.fecha,
		origen: "Historial de incidencias",
		estado: "Validado"
	});
	for (const x of de(d.distinciones)) todos.set(`distincion:${x.id}`, {
		clave: `distincion:${x.id}`,
		empleadoId: x.empleadoId,
		categoria: x.categoria,
		titulo: x.titulo,
		fecha: x.fecha,
		origen: "Propuesta",
		estado: x.estado
	});
	return [...todos.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
}
function periodosDe(p) {
	const lista = [];
	for (let desde = p.vigenciaDesde; desde <= p.vigenciaHasta && lista.length < 400;) {
		const fin = cierreSugerido(desde, p.periodicidad);
		const hasta = fin > p.vigenciaHasta ? p.vigenciaHasta : fin;
		lista.push({
			desde,
			hasta,
			etiqueta: `${p.periodicidad}: ${formatear(desde)} al ${formatear(hasta)}`
		});
		desde = sumarDias(fin, 1);
	}
	return lista;
}
function planAplica(p, e, periodo) {
	if (p.estado !== "Activa" || !e.activo) return false;
	if (periodo && (p.vigenciaDesde > periodo.hasta || p.vigenciaHasta < periodo.desde)) return false;
	if (p.alcance === "Empleado") return p.empleadoId === e.id;
	if (p.alcance === "Cargo") return p.cargo?.toLowerCase() === e.cargo.toLowerCase() && (!p.departamento || p.departamento === e.departamento);
	if (p.alcance === "Departamento") return p.departamento === e.departamento;
	return true;
}
const copiaPlan = (p) => {
	const { estado: _e, actualizada: _a, ...resto } = structuredClone(p);
	return resto;
};
function redondear(monto, unidad, modo) {
	const f = unidad === "Centavo" ? .01 : unidad === "Unidad" ? 1 : 10;
	const pasos = monto / f;
	const n = modo === "Hacia abajo" ? Math.floor(pasos + 1e-9) : Math.round(pasos);
	return r2$1(Math.max(n * f, 0));
}
function tasaVigente(tasas, fecha) {
	return [...tasas].filter((t) => t.fecha <= fecha).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.registradaEn.localeCompare(a.registradaEn))[0] ?? null;
}
function convertir(monto, moneda, tasa) {
	if (moneda === "USD") return {
		usd: monto,
		bs: tasa ? r2$1(monto * tasa.valor) : null
	};
	return {
		bs: monto,
		usd: tasa ? r2$1(monto / tasa.valor) : null
	};
}
const enPeriodo = (fecha, p) => fecha >= p.desde && fecha <= p.hasta;
function calcularBono(plan, ctx, modo) {
	const { empleado: e, periodo } = ctx;
	const faltantes = [];
	let provisional = ctx.hoy <= periodo.hasta;
	if (modo === "Definitivo" && provisional) faltantes.push(`El período aún no termina (cierra el ${periodo.hasta}).`);
	const cierreDe = (id) => ctx.ciclos.find((c) => c.id === id)?.cierre ?? "";
	const ev = ctx.evaluaciones.filter((x) => x.empleadoId === e.id && enPeriodo(cierreDe(x.cicloId), periodo)).sort((a, b) => cierreDe(b.cicloId).localeCompare(cierreDe(a.cicloId)))[0];
	const evValida = ev && definitiva(ev) && ev.resultado ? ev : void 0;
	const evUsable = evValida ?? (modo === "Estimación" && ev?.resultado ? ev : void 0);
	if (evUsable && !evValida) provisional = true;
	const libres = (xs) => ({
		usar: xs.filter((x) => !ctx.usados.has(x.clave)),
		excluidos: xs.filter((x) => ctx.usados.has(x.clave)).map((x) => x.clave)
	});
	const objetivosDe = (alcance) => ctx.objetivos.filter((o) => o.alcance === alcance && (alcance === "Empleado" ? o.empleadoId === e.id : o.departamento === e.departamento) && enPeriodo(o.limite, periodo)).map((o) => ({
		clave: `objetivo:${o.id}`,
		o
	}));
	const validos = ctx.reconocimientos.filter((r) => r.empleadoId === e.id && r.estado === "Validado" && enPeriodo(r.fecha, periodo));
	const variables = plan.variables.map((v) => {
		const base = {
			variableId: v.id,
			tipo: v.tipo,
			peso: v.peso,
			elementos: [],
			excluidos: []
		};
		const listo = (cumplimiento, detalle, elementos = [], excluidos = []) => ({
			...base,
			cumplimiento: r1(cumplimiento),
			aporte: r1(cumplimiento * v.peso / 100),
			detalle,
			elementos,
			excluidos
		});
		const falta = (detalle, excluidos = []) => {
			faltantes.push(`${v.tipo}: ${detalle}`);
			return {
				...base,
				cumplimiento: null,
				aporte: null,
				detalle,
				excluidos
			};
		};
		if (v.tipo === "Desempeño") {
			if (!evUsable) return falta(ev ? "la evaluación del período aún no está validada." : "no hay una evaluación cuyo ciclo cierre en este período.");
			return listo(evUsable.resultado.puntuacion, `Puntuación ${num$2(evUsable.resultado.puntuacion)} de 100${evValida ? "" : " (provisional: aún no validada)"}.`, [`evaluacion:${evUsable.id}`]);
		}
		if (v.tipo === "Objetivos individuales" || v.tipo === "Objetivos departamentales") {
			const { usar, excluidos } = libres(objetivosDe(v.tipo === "Objetivos individuales" ? "Empleado" : "Departamento"));
			if (!usar.length) return falta(excluidos.length ? "sus objetivos ya se usaron en otro bono del período." : "no hay objetivos con fecha límite en el período.", excluidos);
			return listo(usar.reduce((s, x) => s + cumplimientoObjetivo(x.o), 0) / usar.length, `Promedio de ${usar.length} ${usar.length === 1 ? "objetivo" : "objetivos"}: ${usar.map((x) => `${x.o.titulo} ${num$2(cumplimientoObjetivo(x.o))} %`).join("; ")}.`, usar.map((x) => x.clave), excluidos);
		}
		if (v.tipo === "Reconocimientos ordinarios" || v.tipo === "Reconocimientos de inducción") {
			const { usar, excluidos } = libres(validos.filter((r) => v.tipo === "Reconocimientos de inducción" === (r.categoria === "Inducción")));
			const meta = v.meta ?? 1;
			return listo(Math.min(usar.length / meta, 1) * 100, `${usar.length} de ${meta} reconocimientos validados en el período (tope 100 %).${excluidos.length ? ` ${excluidos.length} ya usados en otro bono.` : ""}`, usar.map((r) => r.clave), excluidos);
		}
		const registrados = [...new Map(ctx.incidencias.filter((i) => i.empleadoId === e.id && i.tipo === "Retardo" && enPeriodo(i.fecha, periodo)).map((i) => [i.id, { clave: `incidencia:${i.id}` }])).values()];
		const { usar: retardos, excluidos } = libres(registrados);
		const tolerancia = v.meta ?? 0;
		const penalizacion = v.penalizacion ?? 25;
		const exceso = Math.max(retardos.length - tolerancia, 0);
		return listo(Math.max(100 - exceso * penalizacion, 0), `${retardos.length} retardos registrados por RR. HH.; tolerancia ${tolerancia}; cada retardo adicional resta ${penalizacion} puntos (mínimo 0).${excluidos.length ? ` ${excluidos.length} ya considerados en otro bono: no se penalizan otra vez.` : ""}`, retardos.map((x) => x.clave), excluidos);
	});
	const individuales = objetivosDe("Empleado").filter((x) => !ctx.usados.has(x.clave)).map((x) => x.o);
	const condiciones = plan.condiciones.map((c) => {
		const r = (estado, detalle) => ({
			condicionId: c.id,
			tipo: c.tipo,
			descripcion: c.descripcion || c.tipo,
			estado,
			detalle
		});
		switch (c.tipo) {
			case "Puntuación mínima":
				if (!evUsable) return r("Pendiente", "Sin evaluación validada en el período.");
				return r(evUsable.resultado.puntuacion >= c.valor ? "Cumple" : "No cumple", `${num$2(evUsable.resultado.puntuacion)} frente a un mínimo de ${num$2(c.valor)}.`);
			case "Objetivos cumplidos (%)": {
				if (!individuales.length) return r("Pendiente", "No hay objetivos individuales en el período.");
				const pct = r1(individuales.filter((o) => estadoObjetivo(o, ctx.hoy) === "Cumplido").length / individuales.length * 100);
				return r(pct >= c.valor ? "Cumple" : "No cumple", `${num$2(pct)} % de objetivos cumplidos frente a un mínimo de ${num$2(c.valor)} %.`);
			}
			case "Reconocimientos mínimos": return r(validos.length >= c.valor ? "Cumple" : "No cumple", `${validos.length} reconocimientos validados frente a un mínimo de ${c.valor}.`);
			case "Evaluación validada": return evValida ? r("Cumple", `Evaluación ${evValida.estado.toLowerCase()}.`) : r("Pendiente", ev ? `Evaluación en estado «${ev.estado}».` : "Sin evaluación cuyo ciclo cierre en el período.");
			case "Evidencias presentadas": {
				const cumplidos = individuales.filter((o) => estadoObjetivo(o, ctx.hoy) === "Cumplido");
				const sin = cumplidos.filter((o) => !o.evidencias.length);
				return sin.length ? r("Pendiente", `Falta evidencia en: ${sin.map((o) => o.titulo).join(", ")}.`) : r("Cumple", cumplidos.length ? "Todos los objetivos cumplidos tienen evidencia." : "No hay objetivos cumplidos que requieran evidencia.");
			}
			default: {
				const v = ctx.verificaciones.filter((x) => x.condicionId === c.id && x.empleadoId === e.id && x.periodo === periodo.desde).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
				return v ? r(v.cumple ? "Cumple" : "No cumple", `Verificada por RR. HH.: ${v.nota}`) : r("Pendiente", "Pendiente de verificación por RR. HH.");
			}
		}
	});
	for (const c of condiciones.filter((x) => x.estado === "Pendiente")) faltantes.push(`${c.descripcion}: ${c.detalle}`);
	const cumplimiento = variables.every((v) => v.cumplimiento !== null) ? r1(variables.reduce((s, v) => s + v.cumplimiento * v.peso / 100, 0)) : null;
	let porcentaje = null;
	const formula = [];
	if (cumplimiento !== null) {
		formula.push(`Cumplimiento ponderado = ${variables.map((v) => `${v.tipo} ${num$2(v.cumplimiento)} % × ${num$2(v.peso)} %`).join(" + ")} = ${num$2(cumplimiento)} %.`);
		if (plan.modalidad === "Proporcional") {
			porcentaje = cumplimiento;
			formula.push(`Proporcional: se paga el ${num$2(cumplimiento)} % del monto máximo.`);
		} else if (plan.modalidad === "Monto fijo") {
			porcentaje = cumplimiento >= (plan.metaFija ?? 100) ? 100 : 0;
			formula.push(`Monto fijo: ${num$2(cumplimiento)} % ${porcentaje ? "≥" : "<"} ${num$2(plan.metaFija ?? 100)} % → ${porcentaje ? "se alcanza" : "no se alcanza"} la meta.`);
		} else {
			const tramo = [...plan.escala].sort((a, b) => b.desde - a.desde).find((t) => cumplimiento >= t.desde);
			porcentaje = tramo?.porcentaje ?? 0;
			formula.push(tramo ? `Escala: desde ${num$2(tramo.desde)} % de cumplimiento corresponde el ${num$2(tramo.porcentaje)} % del máximo.` : "Escala: el cumplimiento no alcanza el primer tramo.");
		}
	}
	const noCumple = condiciones.some((c) => c.estado === "No cumple");
	const estado = noCumple ? "No elegible" : faltantes.length ? "Pendiente de datos" : "Elegible";
	let monto = null;
	if (porcentaje !== null) {
		const bruto = plan.montoMaximo * porcentaje / 100;
		monto = noCumple ? 0 : redondear(bruto, plan.redondeo, plan.modoRedondeo);
		formula.push(noCumple ? "No se otorga monto: hay condiciones obligatorias que no se cumplen." : `${dinero(plan.montoMaximo, plan.moneda)} × ${num$2(porcentaje)} % = ${dinero(r2$1(bruto), plan.moneda)} → redondeo a la ${plan.redondeo.toLowerCase()}, ${plan.modoRedondeo.toLowerCase()} = ${dinero(monto, plan.moneda)}.`);
	}
	if (noCumple && monto === null) {
		monto = 0;
		formula.push("No se otorga monto: hay condiciones obligatorias que no se cumplen.");
	}
	const metaMonetaria = estado === "Elegible" && monto !== null ? monto > 0 ? "Con monto" : "Meta no alcanzada" : null;
	if (metaMonetaria === "Meta no alcanzada") formula.push("Es elegible, pero el cumplimiento no alcanza la meta monetaria del plan: el monto es 0.");
	const conv = monto === null ? {
		usd: null,
		bs: null
	} : convertir(monto, plan.moneda, ctx.tasa);
	if (monto !== null && monto > 0) formula.push(ctx.tasa ? `Tasa de referencia ${num$2(ctx.tasa.valor)} Bs./USD del ${ctx.tasa.fecha} (${ctx.tasa.fuente}).` : "Sin tasa BCV registrada: no se muestra la equivalencia en la otra moneda.");
	return {
		modo,
		provisional,
		estado,
		faltantes,
		variables,
		condiciones,
		cumplimiento,
		porcentaje,
		monto,
		montoUsd: conv.usd,
		montoBs: conv.bs,
		metaMonetaria,
		formula
	};
}
function contextoDe(d, empleado, periodo, planId, hoy) {
	const usados = new Set(d.bonos.filter((b) => b.empleadoId === empleado.id && !(b.planId === planId && b.periodo.desde === periodo.desde) && b.estado !== "Anulado").flatMap((b) => b.usos));
	return {
		empleado,
		periodo,
		ciclos: d.ciclos,
		evaluaciones: d.evaluaciones,
		objetivos: d.objetivos,
		reconocimientos: reconocimientosDe(empleado.id, d),
		incidencias: d.incidencias,
		verificaciones: d.verificaciones,
		usados,
		tasa: tasaVigente(d.tasas, hoy),
		hoy
	};
}
const usosDe = (c) => [...new Set(c.variables.flatMap((v) => v.elementos).filter((x) => !x.startsWith("evaluacion:")))];

// src/dominio/calendario.ts
function pascua(anio) {
	const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100;
	const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
	const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
	const m = Math.floor((a + 11 * h + 22 * l) / 451);
	const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = (h + l - 7 * m + 114) % 31 + 1;
	return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}
function feriadosReferencia(anio) {
	const p = pascua(anio);
	const f = (fecha, nombre) => ({
		fecha,
		nombre,
		origen: "Nacional"
	});
	return [
		f(`${anio}-01-01`, "Año Nuevo"),
		f(sumarDias(p, -48), "Lunes de Carnaval"),
		f(sumarDias(p, -47), "Martes de Carnaval"),
		f(sumarDias(p, -3), "Jueves Santo"),
		f(sumarDias(p, -2), "Viernes Santo"),
		f(`${anio}-04-19`, "Declaración de la Independencia"),
		f(`${anio}-05-01`, "Día del Trabajador"),
		f(`${anio}-06-24`, "Batalla de Carabobo"),
		f(`${anio}-07-05`, "Día de la Independencia"),
		f(`${anio}-07-24`, "Natalicio del Libertador"),
		f(`${anio}-10-12`, "Día de la Resistencia Indígena"),
		f(`${anio}-12-24`, "Nochebuena"),
		f(`${anio}-12-25`, "Navidad"),
		f(`${anio}-12-31`, "Fin de año")
	].sort((x, y) => x.fecha.localeCompare(y.fecha));
}
const feriadoEn = (fecha, cal) => cal.feriados.find((f) => f.fecha === fecha);
const esLaborable = (fecha, cal) => cal.diasLaborables.includes(aFecha(fecha).getDay()) && !feriadoEn(fecha, cal);
function finDePeriodo(desde, dias, cal) {
	let f = desde, cuenta = esLaborable(desde, cal) ? 1 : 0;
	for (let guardia = 0; cuenta < dias && guardia < 400; guardia++) {
		f = sumarDias(f, 1);
		if (esLaborable(f, cal)) cuenta++;
	}
	return f;
}

// src/dominio/vacaciones.ts
const MINIMOS_LEGALES = {
	diasBase: 15,
	incrementoAnual: 1,
	maximoVacaciones: 30,
	bonoBase: 15,
	bonoIncremento: 1,
	maximoBono: 30,
	criterioBonoPrimerAnio: "Igual que vacaciones",
	divisorDiario: 30,
	remunerarDescansos: true,
	plazoMeses: 3,
	maximoAcumulados: 2,
	diasAdicionalesEmpresa: 0,
	bonoAdicionalEmpresa: 0,
	convenioEmpresa: ""
};
const MESES_PROMEDIO_VARIABLE = 3;
const MODALIDADES_VARIABLES = [
	"Comisión",
	"Unidad de obra",
	"Pieza",
	"Destajo"
];
const r2 = (n) => Math.round(n * 100) / 100;
const num$1 = (n) => n.toLocaleString("es-VE", { maximumFractionDigits: 2 });
function aniversario(ingreso, anios) {
	const [a, m, d] = ingreso.split("-").map(Number);
	const ultimo = new Date(a + anios, m, 0).getDate();
	return aISO(new Date(a + anios, m - 1, Math.min(d, ultimo)));
}
function antiguedad(ingreso, fecha) {
	if (fecha < ingreso) return {
		anios: 0,
		meses: 0,
		dias: 0
	};
	let anios = 0;
	while (aniversario(ingreso, anios + 1) <= fecha) anios++;
	const base = aniversario(ingreso, anios);
	const b = aFecha(base), f = aFecha(fecha);
	let meses = (f.getFullYear() - b.getFullYear()) * 12 + f.getMonth() - b.getMonth();
	if (f.getDate() < b.getDate()) meses--;
	const desdeMes = new Date(b.getFullYear(), b.getMonth() + meses, b.getDate());
	const dias = Math.round((f.getTime() - desdeMes.getTime()) / 864e5);
	return {
		anios,
		meses: Math.max(meses, 0),
		dias: Math.max(dias, 0)
	};
}
function diasVacacionesLegales(anio, p) {
	if (anio < 1) return 0;
	return Math.min(p.diasBase + (anio - 1) * p.incrementoAnual, p.maximoVacaciones);
}
function diasBonoLegales(anio, p) {
	if (anio < 1) return 0;
	const extra = p.criterioBonoPrimerAnio === "Literal" ? anio : anio - 1;
	return Math.min(p.bonoBase + extra * p.bonoIncremento, p.maximoBono);
}
function condicionesEn(c, fecha) {
	return [...c?.condiciones ?? []].filter((x) => x.vigenteDesde <= fecha).sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde) || b.registradoEn.localeCompare(a.registradoEn))[0] ?? null;
}
function fechasDisfrute(inicio, dias, cal, p) {
	let desde = inicio;
	for (let g = 0; !esLaborable(desde, cal) && g < 30; g++) desde = sumarDias(desde, 1);
	const fin = finDePeriodo(desde, dias, cal);
	let reintegro = sumarDias(fin, 1);
	for (let g = 0; !esLaborable(reintegro, cal) && g < 30; g++) reintegro = sumarDias(reintegro, 1);
	const ausencia = fechasEntre(desde, sumarDias(reintegro, -1)).filter((f) => !esLaborable(f, cal));
	const feriados = ausencia.filter((f) => feriadoEn(f, cal)).length;
	const descansos = ausencia.length - feriados;
	return {
		inicio: desde,
		dias,
		fin,
		reintegro,
		descansos,
		feriados,
		remunerables: p.remunerarDescansos ? dias + descansos + feriados : dias
	};
}
const mesAnterior = (mes, n = 1) => {
	const [a, m] = mes.split("-").map(Number);
	const d = new Date(a, m - 1 - n, 1);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const salarioDelMes = (c, mes) => [...c?.salarios ?? []].filter((s) => s.mes === mes).sort((a, b) => b.registradoEn.localeCompare(a.registradoEn))[0]?.monto;
function salarioBase(c, cond, inicio) {
	const mesInicio = inicio.slice(0, 7);
	const variable = MODALIDADES_VARIABLES.includes(cond.modalidad);
	const datos = Array.from({ length: variable ? 3 : 1 }, (_, i) => mesAnterior(mesInicio, i + 1)).reverse().map((mes) => ({
		mes,
		monto: salarioDelMes(c, mes)
	}));
	const faltan = datos.filter((x) => x.monto === void 0).map((x) => x.mes);
	if (faltan.length) return {
		faltan,
		variable
	};
	const montos = datos;
	return {
		faltan: [],
		variable,
		meses: montos,
		mensual: r2(montos.reduce((s, x) => s + x.monto, 0) / montos.length),
		metodo: variable ? `Promedio del salario normal de los ${3} meses anteriores al disfrute (art. 121, salario ${cond.modalidad.toLowerCase()})` : "Salario normal del mes efectivo de labores anterior al disfrute (art. 121)"
	};
}
const PENDIENTES_VALIDACION = [
	"Cómputo de los «días hábiles» de disfrute según el calendario laboral de la empresa (arts. 173, 184 y 190).",
	"Remuneración de los descansos y feriados comprendidos en el disfrute, contados hasta el día anterior al reintegro (arts. 119 y 194).",
	"Salario diario igual al salario normal mensual dividido entre 30.",
	"Criterio del bono vacacional en el primer año de servicio (art. 192).",
	"Feriados de la Ley de Fiestas Nacionales precargados como referencia (art. 184, literal c).",
	"El beneficio de alimentación se rige por su ley especial y no forma parte del salario normal (arts. 105 y 190)."
];
function calcularVacaciones(entrada, ctx) {
	const { empleado: e, parametros: p, calendario: cal } = ctx;
	const faltantes = [];
	const advertencias = [];
	const pendientesValidacion = [...PENDIENTES_VALIDACION];
	const formula = [];
	const ant = antiguedad(e.ingreso, entrada.inicio > ctx.hoy ? entrada.inicio : ctx.hoy);
	const numero = entrada.periodo;
	const causadoEl = numero >= 1 ? aniversario(e.ingreso, numero) : "";
	const periodo = numero >= 1 ? {
		numero,
		desde: aniversario(e.ingreso, numero - 1),
		hasta: sumarDias(causadoEl, -1),
		causadoEl
	} : null;
	if (!periodo) faltantes.push("Indica el período (año de servicio) que se disfruta.");
	else if (causadoEl > entrada.inicio) advertencias.push(`El período ${numero} se causa el ${causadoEl}: disfrutarlo antes sería un disfrute anticipado, sujeto a acuerdo y a validación legal (art. 190).`);
	const cond = condicionesEn(ctx.compensacion, entrada.inicio);
	if (!cond) faltantes.push("No hay condiciones de compensación vigentes para la fecha del disfrute.");
	const vacLeg = diasVacacionesLegales(numero, p);
	const vacAd = p.diasAdicionalesEmpresa + (cond?.diasAdicionalesVacaciones ?? 0);
	const bonoLeg = diasBonoLegales(numero, p);
	const bonoAd = p.bonoAdicionalEmpresa + (cond?.diasAdicionalesBono ?? 0);
	const dias = {
		vacacionesLegales: vacLeg,
		vacacionesAdicionales: vacAd,
		vacaciones: vacLeg + vacAd,
		bonoLegal: bonoLeg,
		bonoAdicional: bonoAd,
		bono: bonoLeg + bonoAd
	};
	if (periodo) formula.push(`Período ${numero}: ${vacLeg} días hábiles de vacaciones (art. 190: ${p.diasBase} + ${numero - 1} × ${p.incrementoAnual}, máximo ${p.maximoVacaciones})${vacAd ? ` + ${vacAd} contractuales` : ""} = ${dias.vacaciones}.`);
	if (periodo) formula.push(`Bono vacacional: ${bonoLeg} días de salario normal (art. 192, criterio «${p.criterioBonoPrimerAnio.toLowerCase()}», máximo ${p.maximoBono})${bonoAd ? ` + ${bonoAd} contractuales` : ""} = ${dias.bono}.`);
	if (!Number.isInteger(entrada.dias) || entrada.dias < 1) faltantes.push("Indica cuántos días hábiles se disfrutan.");
	else if (entrada.dias > dias.vacaciones) faltantes.push(`El período ${numero} da derecho a ${dias.vacaciones} días hábiles; se pidieron ${entrada.dias}.`);
	if (entrada.dias < dias.vacaciones && entrada.dias >= 1) {
		advertencias.push("Disfrute fraccionado durante la relación laboral: la ley exige el disfrute efectivo (art. 197) y no regula expresamente la división en varios tramos. Queda pendiente de validación jurídica; no es la «fracción» del art. 196, que solo aplica al terminar la relación.");
		pendientesValidacion.push("Fraccionamiento del disfrute durante una relación laboral activa (arts. 197 y 200).");
	}
	const disfrute = /^\d{4}-\d{2}-\d{2}$/.test(entrada.inicio) && entrada.dias >= 1 ? fechasDisfrute(entrada.inicio, entrada.dias, cal, p) : null;
	if (!disfrute) faltantes.push("Indica la fecha de inicio del disfrute.");
	else formula.push(`Disfrute: del ${disfrute.inicio} al ${disfrute.fin} (${disfrute.dias} días hábiles), reintegro el ${disfrute.reintegro}. Días remunerables: ${disfrute.dias} hábiles + ${disfrute.descansos} de descanso + ${disfrute.feriados} feriados = ${disfrute.remunerables}.`);
	let salario = null;
	if (cond && disfrute) {
		const base = salarioBase(ctx.compensacion, cond, disfrute.inicio);
		if (base.faltan.length) faltantes.push(`Falta el salario normal de ${base.faltan.join(", ")} (${base.variable ? "promedio de 3 meses, art. 121" : "mes anterior al disfrute, art. 121"}).`);
		else {
			salario = {
				modalidad: cond.modalidad,
				metodo: base.metodo,
				meses: base.meses,
				mensual: base.mensual,
				diario: r2(base.mensual / p.divisorDiario)
			};
			formula.push(`Salario normal de referencia: ${num$1(salario.mensual)} ${cond.moneda} (${salario.metodo}). Salario diario: ${num$1(salario.mensual)} ÷ ${p.divisorDiario} = ${num$1(salario.diario)} ${cond.moneda}.`);
		}
	}
	const conceptos = [];
	let total = null;
	let costoAdicional = null;
	if (!faltantes.length && salario && disfrute && cond) {
		const vac = r2(salario.diario * disfrute.remunerables);
		conceptos.push({
			concepto: "Remuneración de los días de vacaciones",
			monto: vac,
			base: `${num$1(salario.diario)} × ${disfrute.remunerables} días remunerables (arts. 190 y 194). Sustituye el salario ordinario de esos días: no es un pago adicional.`,
			costoAdicional: false
		});
		const bono = entrada.incluyeBono && !ctx.bonoYaIncluido ? r2(salario.diario * dias.bono) : 0;
		conceptos.push({
			concepto: "Bono vacacional",
			monto: bono,
			base: bono ? `${num$1(salario.diario)} × ${dias.bono} días (art. 192${dias.bonoAdicional ? ", incluye días contractuales" : ""}). Tiene carácter salarial.` : "Ya se incluyó en otra fracción de este período: se paga una sola vez (art. 192).",
			costoAdicional: true
		});
		if (cond.comidaAlojamientoMensual) {
			const valor = r2(cond.comidaAlojamientoMensual / p.divisorDiario * disfrute.remunerables);
			conceptos.push({
				concepto: "Comida o alojamiento",
				monto: valor,
				base: `Valor mensual ${num$1(cond.comidaAlojamientoMensual)} ÷ ${p.divisorDiario} × ${disfrute.remunerables} días (art. 193). Valor fijado por acuerdo de las partes: pendiente de validación.`,
				costoAdicional: false
			});
			pendientesValidacion.push("Valor de la comida o el alojamiento durante las vacaciones (art. 193).");
		}
		total = r2(conceptos.reduce((s, c) => s + (c.monto ?? 0), 0));
		costoAdicional = r2(conceptos.filter((c) => c.costoAdicional).reduce((s, c) => s + (c.monto ?? 0), 0));
		formula.push(`Total estimado: ${conceptos.map((c) => `${c.concepto.toLowerCase()} ${num$1(c.monto ?? 0)}`).join(" + ")} = ${num$1(total)} ${cond.moneda}.`);
		formula.push(`Costo adicional para la empresa (no sustituye salario ordinario): ${num$1(costoAdicional)} ${cond.moneda}.`);
	}
	const alimentacion = cond?.alimentacionMensual ? `Se mantiene durante las vacaciones (art. 190), según su ley especial (monto mensual registrado: ${num$1(cond.alimentacionMensual)} ${cond.moneda}). No forma parte del salario normal (art. 105) y no se suma a este total.` : "Se mantiene durante las vacaciones (art. 190), según su ley especial. Sin monto registrado: no se suma a este total.";
	const tasa = tasaVigente(ctx.tasas, ctx.hoy);
	const conv = total !== null && cond ? convertir(total, cond.moneda, tasa) : {
		usd: null,
		bs: null
	};
	if (total !== null) formula.push(tasa ? `Tasa de referencia ${num$1(tasa.valor)} Bs./USD vigente desde el ${tasa.fecha} (${tasa.fuente}): conversión presupuestaria, no una liquidación validada.` : "Sin tasa BCV registrada para la fecha del cálculo: no se muestra la conversión.");
	return {
		estado: faltantes.length ? "Pendiente de información" : "Calculado",
		faltantes,
		pendientesValidacion,
		advertencias,
		antiguedad: ant,
		periodo,
		dias,
		disfrute,
		salario,
		moneda: cond?.moneda ?? "Bs.",
		conceptos,
		total,
		costoAdicional,
		totalUsd: conv.usd,
		totalBs: conv.bs,
		alimentacion,
		formula
	};
}
const calendarioDe = (c) => ({
	diasLaborables: c.diasLaborables,
	feriados: c.feriados
});

// src/servidor/motor.ts
const responder = (estado, ok, mensaje, extra = {}) => ({
	estado,
	cuerpo: {
		ok,
		mensaje,
		...extra
	}
});
const MENSAJES_BASE = /* @__PURE__ */ new Set([
	"42501",
	"P0002",
	"23514",
	"23505",
	"22023",
	"P0001"
]);
const mensajeDe = (e) => e.code && MENSAJES_BASE.has(e.code) ? e.message : "La base de datos rechazó el registro.";
const hoyCaracas = (ahora = /* @__PURE__ */ new Date()) => new Intl.DateTimeFormat("en-CA", {
	timeZone: "America/Caracas",
	year: "numeric",
	month: "2-digit",
	day: "2-digit"
}).format(ahora);
function leerPeticion(cuerpo) {
	if (!cuerpo || typeof cuerpo !== "object") return null;
	const c = cuerpo;
	if (c.accion === "bonos" && typeof c.planId === "string" && typeof c.periodo === "string" && Array.isArray(c.empleadoIds) && c.empleadoIds.length <= 500 && c.empleadoIds.every((x) => typeof x === "string")) return {
		accion: "bonos",
		planId: c.planId,
		periodo: c.periodo,
		empleadoIds: c.empleadoIds
	};
	const e = c.entrada;
	if (c.accion === "estimacion" && e && typeof e.empleadoId === "string" && Number.isInteger(e.periodo) && typeof e.inicio === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.inicio) && Number.isInteger(e.dias) && typeof e.incluyeBono === "boolean") return {
		accion: "estimacion",
		entrada: {
			empleadoId: e.empleadoId,
			periodo: e.periodo,
			inicio: e.inicio,
			dias: e.dias,
			incluyeBono: e.incluyeBono
		}
	};
	return null;
}
var Rechazo = class extends Error {};
function empleadoActivo(datos, id) {
	const e = datos.empleados.find((x) => x.id === id);
	if (!e?.activo) throw new Rechazo("El empleado no existe o está inactivo.");
	return e;
}
async function calcularBonos(p, yo, datos, deps) {
	const plan = datos.planes.find((x) => x.id === p.planId);
	if (plan?.estado !== "Activa") throw new Rechazo("Selecciona un plan activo.");
	const periodo = periodosDe(plan).find((x) => x.desde === p.periodo);
	if (!periodo) throw new Rechazo("Selecciona un período del plan.");
	const hoy = deps.hoy();
	if (periodo.hasta >= hoy) throw new Rechazo("El período aún no termina: solo se admite una estimación.");
	const ids = [...new Set(p.empleadoIds)];
	if (!ids.length) throw new Rechazo("Selecciona al menos una persona.");
	const calculos = ids.map((id) => {
		const e = empleadoActivo(datos, id);
		if (e.id === yo) throw new Rechazo("No puedes calcular tu propio bono.");
		if (!planAplica(plan, e, periodo)) throw new Rechazo(`El plan no aplica a ${e.nombre} en este período.`);
		if (datos.bonos.filter((b) => b.planId === plan.id && b.periodo.desde === periodo.desde && b.empleadoId === id).some((b) => b.estado !== "Anulado")) throw new Rechazo(`${e.nombre} ya tiene un cálculo definitivo de este plan en el período. Anúlalo con justificación para recalcular.`);
		const calculo = calcularBono(copiaPlan(plan), contextoDe(datos, e, periodo, plan.id, hoy), "Definitivo");
		if (calculo.estado === "Pendiente de datos") throw new Rechazo(`Faltan datos para ${e.nombre}: ${calculo.faltantes[0]}`);
		return {
			e,
			calculo
		};
	});
	let registrados = 0;
	for (const { e, calculo } of calculos) {
		const elegible = calculo.estado === "Elegible";
		const { error } = await deps.rpc("registrar_calculo_bono", {
			p_plan: plan.id,
			p_periodo_desde: periodo.desde,
			p_empleado: e.id,
			p_calculado_por: yo,
			p_calculo: calculo,
			p_monto: elegible ? calculo.monto ?? 0 : 0,
			p_monto_usd: calculo.montoUsd,
			p_monto_bs: calculo.montoBs,
			p_elegible: elegible,
			p_usos: elegible ? usosDe(calculo) : []
		});
		if (error) {
			const previo = registrados ? ` Se registraron ${registrados} de ${calculos.length} cálculos; el resto no se guardó.` : "";
			return responder(409, false, `${e.nombre}: ${mensajeDe(error)}${previo}`, { registrados });
		}
		registrados += 1;
	}
	return responder(200, true, registrados === 1 ? "Cálculo definitivo registrado." : `${registrados} cálculos definitivos registrados.`, { registrados });
}
async function guardarEstimacion(p, yo, datos, deps) {
	const { entrada } = p;
	if (entrada.empleadoId === yo) throw new Rechazo("No puedes gestionar tu propia compensación ni tus propias vacaciones.");
	const e = empleadoActivo(datos, entrada.empleadoId);
	if (entrada.dias < 1 || entrada.dias > 90 || entrada.periodo < 1 || entrada.periodo > 80) throw new Rechazo("Revisa el período y los días de disfrute.");
	const bonoYaIncluido = datos.estimaciones.some((x) => x.estado === "Revisada" && x.entrada.empleadoId === e.id && x.entrada.periodo === entrada.periodo && x.entrada.incluyeBono);
	if (entrada.incluyeBono && bonoYaIncluido) throw new Rechazo(`El bono vacacional del período ${entrada.periodo} ya está incluido en otra estimación revisada: se paga una sola vez.`);
	const hoy = deps.hoy();
	const comp = datos.compensaciones.find((c) => c.empleadoId === e.id);
	const calendario = calendarioDe(datos.configuracion);
	const calculo = calcularVacaciones(entrada, {
		empleado: e,
		compensacion: comp,
		parametros: datos.configuracion.vacaciones,
		calendario,
		tasas: datos.tasas,
		hoy,
		bonoYaIncluido
	});
	if (calculo.estado !== "Calculado" || !calculo.disfrute) throw new Rechazo(`Pendiente de información: ${calculo.faltantes[0] ?? "faltan datos"}`);
	const rango = [entrada.inicio, calculo.disfrute.reintegro];
	const montoBono = calculo.conceptos.find((c) => c.concepto === "Bono vacacional")?.monto ?? 0;
	const { error } = await deps.rpc("registrar_estimacion_vacacional", {
		p_empleado: e.id,
		p_creada_por: yo,
		p_periodo: entrada.periodo,
		p_inicio: entrada.inicio,
		p_dias: entrada.dias,
		p_incluye_bono: entrada.incluyeBono,
		p_moneda: calculo.moneda,
		p_total: calculo.total ?? 0,
		p_costo_adicional: calculo.costoAdicional ?? 0,
		p_monto_bono: entrada.incluyeBono ? montoBono : 0,
		p_calculo: calculo,
		p_calendario: {
			diasLaborables: [...datos.configuracion.diasLaborables],
			feriados: datos.configuracion.feriados.filter((f) => f.fecha >= rango[0] && f.fecha <= rango[1])
		},
		p_condiciones: condicionesEn(comp, entrada.inicio)
	});
	if (error) return responder(409, false, mensajeDe(error));
	return responder(200, true, "Estimación revisada y guardada.", { registrados: 1 });
}
async function atenderMotor(peticion, deps) {
	if (peticion.metodo !== "POST") return responder(405, false, "Método no permitido.");
	const jwt = /^Bearer\s+(.+)$/i.exec(peticion.autorizacion ?? "")?.[1];
	if (!jwt) return responder(401, false, "Inicia sesión de nuevo.");
	const authId = await deps.usuarioDelToken(jwt);
	if (!authId) return responder(401, false, "Tu sesión expiró. Inicia sesión de nuevo.");
	const yo = await deps.fichaRRHH(authId);
	if (!yo) return responder(403, false, "Esta acción es exclusiva de Recursos Humanos.");
	const p = leerPeticion(peticion.cuerpo);
	if (!p) return responder(400, false, "La solicitud no es válida.");
	try {
		const datos = await deps.leerDatos();
		return p.accion === "bonos" ? await calcularBonos(p, yo, datos, deps) : await guardarEstimacion(p, yo, datos, deps);
	} catch (e) {
		if (e instanceof Rechazo) return responder(422, false, e.message);
		return responder(500, false, "No se pudo completar el cálculo. Inténtalo de nuevo.");
	}
}

// src/datos/catalogos.ts
const DEPARTAMENTOS = [
	"Recursos Humanos",
	"Tecnología",
	"Ventas",
	"Finanzas",
	"Operaciones"
];
const TIPOS_PERMISO = [
	"Permiso personal",
	"Permiso médico",
	"Permiso por estudios",
	"Permiso por duelo"
];
const TIPOS_SOLICITUD = ["Vacaciones", ...TIPOS_PERMISO];

// src/dominio/configuracion.ts
const PERMISOS_PREDETERMINADOS = [
	{
		tipo: "Permiso personal",
		requiereSoporte: false,
		documento: "",
		plazoDias: 0,
		protegido: false,
		retroactivoDias: 0
	},
	{
		tipo: "Permiso médico",
		requiereSoporte: true,
		documento: "Récipe o constancia médica",
		plazoDias: 5,
		protegido: true,
		retroactivoDias: 15
	},
	{
		tipo: "Permiso por estudios",
		requiereSoporte: true,
		documento: "Constancia de estudios o de evaluación",
		plazoDias: 5,
		protegido: false,
		retroactivoDias: 0
	},
	{
		tipo: "Permiso por duelo",
		requiereSoporte: true,
		documento: "Acta de defunción u otro soporte",
		plazoDias: 10,
		protegido: true,
		retroactivoDias: 15
	}
];
const CATEGORIAS_PREDETERMINADAS = [
	{
		nombre: "Sobresaliente",
		minimo: 90
	},
	{
		nombre: "Destacado",
		minimo: 75
	},
	{
		nombre: "Satisfactorio",
		minimo: 60
	},
	{
		nombre: "En desarrollo",
		minimo: 40
	},
	{
		nombre: "Insuficiente",
		minimo: 0
	}
];
function crearConfiguracion(anio = (/* @__PURE__ */ new Date()).getFullYear()) {
	return {
		diasLaborables: [
			1,
			2,
			3,
			4,
			5
		],
		feriados: [...feriadosReferencia(anio), ...feriadosReferencia(anio + 1)],
		permisos: structuredClone(PERMISOS_PREDETERMINADOS),
		umbrales: Object.fromEntries(DEPARTAMENTOS.map((d) => [d, {
			atencion: 70,
			critica: 50
		}])),
		desempeno: {
			categorias: structuredClone(CATEGORIAS_PREDETERMINADAS),
			umbralBono: 75
		},
		induccion: { maxCorrecciones: 1 },
		vacaciones: structuredClone(MINIMOS_LEGALES),
		bonos: { separacionEstricta: true }
	};
}

// src/datos/supabase/lectura.ts
var ErrorLectura = class extends Error {
	causa;
	constructor(causa) {
		super(causa.message ?? "Error de lectura");
		this.causa = causa;
	}
};
const TAMANO_PAGINA = 1e3;
async function todo(cliente, tabla, columnas = "*", orden) {
	const filas = [];
	for (let desde = 0;; desde += TAMANO_PAGINA) {
		let consulta = cliente.from(tabla).select(columnas);
		if (orden) consulta = consulta.order(orden);
		const { data, error } = await consulta.range(desde, desde + TAMANO_PAGINA - 1);
		if (error) throw new ErrorLectura(error);
		filas.push(...data ?? []);
		if (!data || data.length < TAMANO_PAGINA) return filas;
	}
}
async function funcion(cliente, nombre) {
	const { data, error } = await cliente.rpc(nombre);
	if (error) throw new ErrorLectura(error);
	return data ?? [];
}
const agrupar = (filas, clave) => {
	const m = /* @__PURE__ */ new Map();
	for (const f of filas) {
		const k = String(f[clave]);
		const lista = m.get(k);
		if (lista) lista.push(f);
		else m.set(k, [f]);
	}
	return (k) => k == null ? [] : m.get(String(k)) ?? [];
};
const num = (v) => v === null || v === void 0 ? 0 : Number(v);
const numONull = (v) => v === null || v === void 0 ? null : Number(v);
const opcional = (clave, valor) => valor === null || valor === void 0 ? {} : { [clave]: valor };
function archivoDe(bucket, ruta, nombre, tamano, tipo) {
	if (!ruta && !nombre) return void 0;
	return {
		nombre: nombre ?? "archivo",
		tamano: num(tamano),
		tipo: tipo ?? "",
		...ruta ? { almacen: {
			bucket,
			ruta
		} } : {}
	};
}
const COLUMNAS_EMPLEADO = "id, nombre, correo, rol, supervisor_id, ingreso, dias_vacaciones, activo, avatar_color, avatar_estilo, cargos(nombre), departamentos(nombre)";
function aEmpleado(f) {
	return {
		id: f.id,
		nombre: f.nombre,
		correo: f.correo,
		cargo: f.cargos?.nombre ?? "",
		departamento: f.departamentos?.nombre ?? "Operaciones",
		rol: f.rol,
		supervisorId: f.supervisor_id,
		ingreso: f.ingreso,
		diasVacaciones: f.dias_vacaciones,
		activo: f.activo,
		...f.avatar_color !== null && f.avatar_estilo !== null && f.avatar_color !== void 0 ? { avatar: {
			color: f.avatar_color,
			estilo: f.avatar_estilo
		} } : {}
	};
}
const ESTADOS_ACCESO = [
	"Sin cuenta",
	"Invitación pendiente",
	"Cuenta activa",
	"Acceso desactivado"
];
function aAcceso(f) {
	return {
		empleadoId: f.empleado_id,
		estado: ESTADOS_ACCESO.includes(f.estado) ? f.estado : "Sin cuenta",
		accesoActivo: f.acceso_activo,
		invitacionEnviada: f.invitacion_enviada_en,
		invitacionVence: f.invitacion_vence_en,
		invitacionVencida: f.invitacion_vencida,
		ultimoAcceso: f.ultimo_acceso
	};
}
function parametrosDeFila(c, base) {
	const n = (k, d) => c[k] === void 0 || c[k] === null ? d : Number(c[k]);
	return {
		diasBase: n("vac_dias_base", base.diasBase),
		incrementoAnual: n("vac_incremento", base.incrementoAnual),
		maximoVacaciones: n("vac_maximo", base.maximoVacaciones),
		bonoBase: n("vac_bono_base", base.bonoBase),
		bonoIncremento: n("vac_bono_incremento", base.bonoIncremento),
		maximoBono: n("vac_bono_maximo", base.maximoBono),
		criterioBonoPrimerAnio: c.vac_criterio_bono ?? base.criterioBonoPrimerAnio,
		divisorDiario: n("vac_divisor", base.divisorDiario),
		remunerarDescansos: c.vac_remunerar_descansos ?? base.remunerarDescansos,
		plazoMeses: n("vac_plazo_meses", base.plazoMeses),
		maximoAcumulados: n("vac_max_acumulados", base.maximoAcumulados),
		diasAdicionalesEmpresa: n("vac_dias_adicionales_empresa", base.diasAdicionalesEmpresa),
		bonoAdicionalEmpresa: n("vac_bono_adicional_empresa", base.bonoAdicionalEmpresa),
		convenioEmpresa: c.vac_convenio_empresa ?? base.convenioEmpresa
	};
}
function aConfiguracion(cfg, feriados, permisos, umbrales, categorias, deptoDe) {
	const base = crearConfiguracion();
	if (!cfg) return base;
	const umbralesPorDepto = { ...base.umbrales };
	for (const u of umbrales) {
		const d = deptoDe(u.departamento_id);
		if (d) umbralesPorDepto[d] = {
			atencion: u.atencion,
			critica: u.critica
		};
	}
	const orden = base.permisos.map((p) => p.tipo);
	return {
		diasLaborables: [...cfg.dias_laborables ?? base.diasLaborables].map(Number),
		feriados: feriados.map((f) => ({
			fecha: f.fecha,
			nombre: f.nombre,
			origen: f.origen
		})).sort((a, b) => a.fecha.localeCompare(b.fecha)),
		permisos: permisos.length ? permisos.map((p) => ({
			tipo: p.tipo,
			requiereSoporte: p.requiere_soporte,
			documento: p.documento,
			plazoDias: p.plazo_dias,
			protegido: p.protegido,
			retroactivoDias: p.retroactivo_dias
		})).sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo)) : base.permisos,
		umbrales: umbralesPorDepto,
		desempeno: {
			categorias: categorias.length ? categorias.map((c) => ({
				nombre: c.nombre,
				minimo: c.minimo
			})).sort((a, b) => b.minimo - a.minimo) : base.desempeno.categorias,
			umbralBono: cfg.umbral_bono ?? base.desempeno.umbralBono
		},
		induccion: { maxCorrecciones: cfg.max_correcciones ?? base.induccion.maxCorrecciones },
		vacaciones: parametrosDeFila(cfg, base.vacaciones),
		bonos: { separacionEstricta: cfg.separacion_estricta ?? true }
	};
}
const aEvento = (h) => ({
	fecha: h.fecha,
	actorId: h.actor_id ?? "sistema",
	accion: h.accion,
	...opcional("detalle", h.detalle)
});
async function leerDatos(cliente, op = {}) {
	const gestor = op.servidor || op.rol === "admin";
	const vacia = async () => [];
	const t = (tabla, columnas, orden) => todo(cliente, tabla, columnas, orden);
	const [filasEmpleados, cargos, departamentos, configuracion, feriados, configPermisos, umbrales, categorias, solicitudes, soportes, incidencias, historial, plantillas, plantillaEtapas, plantillaTareas, rutas, rutaEtapas, rutaTareas, detalles, observaciones, extensiones, motivos, reconocimientosInd, matrices, indicadores, objetivos, avances, evidencias, ciclos, evaluaciones, contenidos, calificaciones, envios, observacionesEv, planes, variables, condiciones, tramos, tasas, verificaciones, bonos, ajustes, usos, distinciones, condicionesComp, salarios, ajustesSaldo, postergaciones, estimaciones, ausencias, directorio, bonosEquipo, accesos] = await Promise.all([
		t("empleados", COLUMNAS_EMPLEADO, "nombre"),
		t("cargos", "id, nombre, departamento_id", "nombre"),
		t("departamentos", "id, nombre", "nombre"),
		t("configuracion"),
		t("feriados", "*", "fecha"),
		t("config_permisos"),
		t("umbrales_cobertura"),
		t("categorias_desempeno"),
		t("solicitudes", "*", "creada_en"),
		t("soportes", "*", "cargado_en"),
		t("incidencias", "*", "fecha"),
		t("historial_eventos", "entidad, entidad_id, actor_id, accion, detalle, fecha", "id"),
		gestor ? t("plantillas_induccion") : vacia(),
		gestor ? t("plantilla_etapas", "*", "orden") : vacia(),
		gestor ? t("plantilla_tareas", "*", "orden") : vacia(),
		t("rutas_induccion", "*", "inicio"),
		t("ruta_etapas", "*", "orden"),
		t("ruta_tareas", "*", "orden"),
		t("ruta_tarea_detalle"),
		t("tarea_observaciones", "*", "fecha"),
		t("extensiones_plazo", "*", "fecha"),
		t("extension_motivos"),
		t("reconocimientos_induccion", "*", "fecha"),
		gestor ? t("matrices", "*", "nombre") : vacia(),
		gestor ? t("matriz_indicadores", "*", "orden") : vacia(),
		t("objetivos", "*", "creado_en"),
		t("objetivo_avances", "*", "fecha"),
		t("objetivo_evidencias", "*", "fecha"),
		t("ciclos", "*", "inicio"),
		t("evaluaciones", "*", "creada_en"),
		t("evaluacion_contenido"),
		t("calificaciones"),
		t("evaluacion_envios", "*", "numero"),
		t("evaluacion_observaciones", "*", "numero"),
		t("planes_bono", "*", "nombre"),
		t("plan_variables"),
		t("plan_condiciones"),
		t("plan_tramos"),
		t("tasas_bcv", "*", "fecha"),
		gestor ? t("verificaciones_condicion", "*", "fecha") : vacia(),
		t("bonos", "*", "calculado_en"),
		t("ajustes_pago", "*", "fecha"),
		gestor ? t("bono_usos") : vacia(),
		t("distinciones", "*", "propuesto_en"),
		t("compensacion_condiciones", "*", "registrado_en"),
		t("salarios_mensuales", "*", "registrado_en"),
		t("ajustes_saldo", "*", "fecha"),
		t("postergaciones", "*", "fecha"),
		t("estimaciones_vacacionales", "*", "creada_en"),
		op.servidor ? vacia() : funcion(cliente, "ausencias_visibles"),
		op.servidor ? vacia() : funcion(cliente, "directorio"),
		op.servidor || gestor ? vacia() : funcion(cliente, "bonos_equipo"),
		op.servidor || !gestor ? vacia() : funcion(cliente, "estado_accesos")
	]);
	const nombreDepto = new Map(departamentos.map((d) => [Number(d.id), d.nombre]));
	const nombreCargo = new Map(cargos.map((c) => [Number(c.id), c.nombre]));
	const deptoDe = (id) => id == null ? void 0 : nombreDepto.get(Number(id));
	const depto = (id) => deptoDe(id) ?? null;
	const cargo = (id) => id == null ? null : nombreCargo.get(Number(id)) ?? null;
	const eventos = agrupar(historial, "entidad_id");
	const historialDe = (entidad, id) => eventos(id).filter((h) => h.entidad === entidad).map(aEvento);
	const empleados = filasEmpleados.map(aEmpleado);
	const config = aConfiguracion(configuracion[0], feriados, configPermisos, umbrales, categorias, deptoDe);
	const listaSolicitudes = solicitudes.map((s) => ({
		id: s.id,
		empleadoId: s.empleado_id,
		tipo: s.tipo,
		desde: s.desde,
		hasta: s.hasta,
		motivo: s.motivo,
		estado: s.estado,
		creada: String(s.creada_en).slice(0, 10),
		urgente: s.urgente,
		...opcional("planId", s.plan_id),
		...opcional("resueltaPor", s.resuelta_por),
		...opcional("comentario", s.comentario),
		historial: historialDe("solicitud", s.id)
	})).reverse();
	const listaSoportes = soportes.map((d) => ({
		id: d.id,
		solicitudId: d.solicitud_id,
		empleadoId: d.empleado_id,
		version: d.version,
		archivo: archivoDe("soportes-permisos", d.ruta_archivo, d.nombre_archivo, d.tamano, d.tipo_mime),
		cargadoEn: d.cargado_en,
		fueraDePlazo: d.fuera_de_plazo,
		estado: d.estado,
		...opcional("observacion", d.observacion),
		...opcional("revisadoPor", d.revisado_por),
		...opcional("revisadoEn", d.revisado_en)
	}));
	const listaIncidencias = incidencias.map((i) => ({
		id: i.id,
		empleadoId: i.empleado_id,
		tipo: i.tipo,
		fecha: i.fecha,
		descripcion: i.descripcion
	})).reverse();
	const etapasDePlantilla = agrupar(plantillaEtapas, "plantilla_id");
	const tareasDeEtapaPlantilla = agrupar(plantillaTareas, "etapa_id");
	const listaPlantillas = plantillas.map((p) => ({
		id: p.id,
		nombre: p.nombre,
		descripcion: p.descripcion,
		departamento: depto(p.departamento_id),
		cargo: cargo(p.cargo_id),
		actualizada: p.actualizada,
		etapas: etapasDePlantilla(p.id).map((e) => ({
			id: e.clave,
			dia: e.dia,
			nombre: e.nombre,
			objetivo: e.objetivo,
			explicacion: e.explicacion,
			instrucciones: e.instrucciones,
			criterios: e.criterios ?? [],
			revisor: e.revisor,
			tareas: tareasDeEtapaPlantilla(e.id).map((x) => ({
				id: x.clave,
				titulo: x.titulo,
				descripcion: x.descripcion,
				evidencia: x.evidencia,
				restringida: x.restringida
			}))
		}))
	}));
	const etapasDeRuta = agrupar(rutaEtapas, "ruta_id");
	const tareasDeEtapa = agrupar(rutaTareas, "etapa_id");
	const detalleDe = new Map(detalles.map((d) => [d.tarea_id, d]));
	const observacionesDe = agrupar(observaciones, "tarea_id");
	const extensionesDe = agrupar(extensiones, "ruta_id");
	const motivoDe = new Map(motivos.map((m) => [m.extension_id, m.motivo]));
	const listaRutas = rutas.map((r) => ({
		id: r.id,
		empleadoId: r.empleado_id,
		plantillaId: r.plantilla_id ?? "",
		plantillaNombre: r.plantilla_nombre,
		inicio: r.inicio,
		cohorte: r.cohorte,
		etapas: etapasDeRuta(r.id).map((e) => ({
			id: e.id,
			dia: e.dia,
			nombre: e.nombre,
			objetivo: e.objetivo,
			explicacion: e.explicacion,
			instrucciones: e.instrucciones,
			criterios: e.criterios ?? [],
			revisor: e.revisor,
			tareas: tareasDeEtapa(e.id).map((x) => {
				const d = detalleDe.get(x.id);
				const archivo = archivoDe("evidencias-induccion", d?.ruta_archivo, d?.nombre_archivo, d?.tamano, d?.tipo_mime);
				return {
					id: x.id,
					titulo: x.titulo,
					descripcion: x.descripcion,
					evidencia: x.evidencia,
					restringida: x.restringida,
					estado: x.estado,
					correcciones: x.correcciones,
					...opcional("entregadaEn", x.entregada_en),
					...opcional("validadaPor", x.validada_por),
					...opcional("validadaEn", x.validada_en),
					...opcional("nota", d?.nota),
					...opcional("observacion", d?.observacion),
					...opcional("archivo", archivo),
					observaciones: observacionesDe(x.id).map((o) => ({
						fecha: o.fecha,
						actorId: o.actor_id,
						texto: o.texto,
						conformidad: o.conformidad,
						...opcional("archivo", archivoDe("evidencias-induccion", o.ruta_archivo, o.nombre_archivo))
					}))
				};
			})
		})),
		extensiones: extensionesDe(r.id).map((x) => ({
			fecha: x.fecha,
			actorId: x.actor_id ?? "sistema",
			dias: x.dias,
			atribuible: x.atribuible,
			motivo: motivoDe.get(x.id) ?? "Justificación reservada a Recursos Humanos."
		})),
		historial: historialDe("ruta", r.id)
	}));
	const listaReconocimientos = reconocimientosInd.map((x) => ({
		id: x.id,
		empleadoId: x.empleado_id,
		tipo: x.tipo,
		rutaId: x.ruta_id,
		cohorte: x.cohorte,
		fecha: x.fecha,
		detalle: x.detalle,
		bono: "Pendiente de la fase 2F",
		...x.anulado_en ? { anulado: {
			fecha: x.anulado_en,
			actorId: x.anulado_por,
			motivo: x.anulado_motivo ?? ""
		} } : {}
	}));
	const indicadoresDe = agrupar(indicadores, "matriz_id");
	const listaMatrices = matrices.map((m) => ({
		id: m.id,
		nombre: m.nombre,
		descripcion: m.descripcion,
		alcance: m.alcance,
		departamento: depto(m.departamento_id),
		cargo: cargo(m.cargo_id),
		empleadoId: m.empleado_id,
		estado: m.estado,
		version: m.version,
		actualizada: m.actualizada,
		indicadores: indicadoresDe(m.id).map((i) => ({
			id: i.clave,
			nombre: i.nombre,
			descripcion: i.descripcion,
			objetivo: i.objetivo,
			tipo: i.tipo,
			unidad: i.unidad,
			meta: numONull(i.meta),
			sentido: i.sentido,
			peso: num(i.peso),
			criterio: i.criterio,
			evidencia: i.evidencia,
			responsable: i.responsable
		}))
	}));
	const avancesDe = agrupar(avances, "objetivo_id");
	const evidenciasDe = agrupar(evidencias, "objetivo_id");
	const listaObjetivos = objetivos.map((o) => ({
		id: o.id,
		titulo: o.titulo,
		descripcion: o.descripcion,
		alcance: o.alcance,
		empleadoId: o.empleado_id,
		cargo: cargo(o.cargo_id),
		departamento: depto(o.departamento_id),
		unidad: o.unidad,
		meta: num(o.meta),
		sentido: o.sentido,
		alcanzado: num(o.alcanzado),
		limite: o.limite,
		creadoPor: o.creado_por ?? "",
		avances: avancesDe(o.id).map((a) => ({
			fecha: a.fecha,
			actorId: a.actor_id,
			valor: num(a.valor),
			observacion: a.observacion
		})),
		evidencias: evidenciasDe(o.id).map((x) => ({
			fecha: x.fecha,
			actorId: x.actor_id,
			nota: x.nota,
			archivo: archivoDe("evidencias-desempeno", x.ruta_archivo, x.nombre_archivo, x.tamano, x.tipo_mime)
		}))
	}));
	const listaCiclos = ciclos.map((c) => ({
		id: c.id,
		nombre: c.nombre,
		periodicidad: c.periodicidad,
		inicio: c.inicio,
		cierre: c.cierre,
		estado: c.estado,
		evaluador: "Supervisor directo",
		validador: "Recursos Humanos"
	}));
	const contenidoDe = new Map(contenidos.map((c) => [c.evaluacion_id, c]));
	const calificacionesDe = agrupar(calificaciones, "evaluacion_id");
	const enviosDe = agrupar(envios, "evaluacion_id");
	const observacionesDeEv = agrupar(observacionesEv, "evaluacion_id");
	const aCalificacion = (c) => ({
		indicadorId: c.indicadorId ?? c.indicador_clave,
		nota: numONull(c.nota),
		alcanzado: numONull(c.alcanzado),
		comentario: c.comentario ?? "",
		...opcional("archivo", c.archivo ?? archivoDe("evidencias-desempeno", c.ruta_archivo, c.nombre_archivo))
	});
	const aResultado = (r, puntuacion, categoria) => {
		if (!r && puntuacion == null) return null;
		return {
			puntuacion: num(r?.puntuacion ?? puntuacion),
			categoria: r?.categoria ?? categoria ?? "",
			detalle: (r?.detalle ?? []).map((d) => ({
				indicadorId: d.indicadorId,
				puntos: num(d.puntos),
				aporte: num(d.aporte),
				regla: d.regla ?? ""
			}))
		};
	};
	const SIN_MATRIZ = {
		id: "",
		nombre: "Se mostrará cuando RR. HH. valide la evaluación",
		version: 0,
		indicadores: []
	};
	const listaEvaluaciones = evaluaciones.map((e) => {
		const c = contenidoDe.get(e.id);
		return {
			id: e.id,
			cicloId: e.ciclo_id,
			empleadoId: e.empleado_id,
			evaluadorId: e.evaluador_id,
			estado: e.estado,
			matriz: c ? c.matriz_copia : SIN_MATRIZ,
			calificaciones: calificacionesDe(e.id).map(aCalificacion),
			fortalezas: c?.fortalezas ?? "",
			mejoras: c?.mejoras ?? "",
			observaciones: c?.observaciones ?? "",
			resultado: c ? aResultado(c.resultado, c.puntuacion, c.categoria) : null,
			envios: enviosDe(e.id).map((x) => ({
				fecha: x.fecha,
				actorId: x.actor_id,
				calificaciones: (x.calificaciones ?? []).map(aCalificacion),
				resultado: aResultado(x.resultado, x.puntuacion, x.categoria)
			})),
			...opcional("validadaPor", e.validada_por),
			...opcional("validadaEn", e.validada_en),
			...opcional("cerradaPor", e.cerrada_por),
			...opcional("cerradaEn", e.cerrada_en),
			observacionesTrabajador: observacionesDeEv(e.id).map((o) => ({
				fecha: o.fecha,
				texto: o.texto,
				...o.respuesta ? { respuesta: {
					fecha: o.respondida_en,
					actorId: o.respondida_por,
					texto: o.respuesta
				} } : {}
			})),
			historial: historialDe("evaluacion", e.id)
		};
	});
	const variablesDe = agrupar(variables, "plan_id");
	const condicionesDe = agrupar(condiciones, "plan_id");
	const tramosDe = agrupar(tramos, "plan_id");
	const listaPlanes = planes.map((p) => ({
		id: p.id,
		nombre: p.nombre,
		descripcion: p.descripcion,
		alcance: p.alcance,
		departamento: depto(p.departamento_id),
		cargo: cargo(p.cargo_id),
		empleadoId: p.empleado_id,
		periodicidad: p.periodicidad,
		vigenciaDesde: p.vigencia_desde,
		vigenciaHasta: p.vigencia_hasta,
		montoMaximo: num(p.monto_maximo),
		moneda: p.moneda,
		variables: variablesDe(p.id).sort((a, b) => String(a.clave).localeCompare(String(b.clave))).map((v) => ({
			id: v.clave,
			tipo: v.tipo,
			peso: num(v.peso),
			meta: numONull(v.meta),
			penalizacion: numONull(v.penalizacion)
		})),
		condiciones: condicionesDe(p.id).sort((a, b) => String(a.clave).localeCompare(String(b.clave))).map((c) => ({
			id: c.clave,
			tipo: c.tipo,
			valor: numONull(c.valor),
			descripcion: c.descripcion
		})),
		modalidad: p.modalidad,
		metaFija: numONull(p.meta_fija),
		escala: tramosDe(p.id).map((x) => ({
			desde: num(x.desde),
			porcentaje: num(x.porcentaje)
		})).sort((a, b) => b.desde - a.desde),
		redondeo: p.redondeo,
		modoRedondeo: p.modo_redondeo,
		revisor: "Recursos Humanos",
		aprobador: "Recursos Humanos (otra persona)",
		estado: p.estado,
		version: p.version,
		actualizada: p.actualizada
	}));
	const listaTasas = tasas.map((x) => ({
		id: x.id,
		fecha: x.fecha,
		valor: num(x.valor),
		fuente: x.fuente,
		registradaPor: x.registrada_por,
		registradaEn: x.registrada_en
	}));
	const tasaPorId = new Map(listaTasas.map((x) => [x.id, x]));
	const tasaDe = (id, valor) => {
		if (!id) return null;
		const x = tasaPorId.get(id);
		return x ? {
			...x,
			valor: valor == null ? x.valor : num(valor)
		} : null;
	};
	const ajustesDe = agrupar(ajustes, "bono_id");
	const usosDe = agrupar(usos, "bono_id");
	const aCopiaPlan = (c) => ({
		...c,
		montoMaximo: num(c.montoMaximo),
		metaFija: numONull(c.metaFija),
		variables: (c.variables ?? []).map((v) => ({
			id: v.id,
			tipo: v.tipo,
			peso: num(v.peso),
			meta: numONull(v.meta),
			penalizacion: numONull(v.penalizacion)
		})),
		condiciones: (c.condiciones ?? []).map((x) => ({
			id: x.id,
			tipo: x.tipo,
			valor: numONull(x.valor),
			descripcion: x.descripcion ?? ""
		})),
		escala: (c.escala ?? []).map((x) => ({
			desde: num(x.desde),
			porcentaje: num(x.porcentaje)
		}))
	});
	const etiquetaDe = (plan, desde, hasta) => periodosDe(plan).find((x) => x.desde === desde)?.etiqueta ?? `${plan.periodicidad}: ${desde} al ${hasta}`;
	const listaBonos = bonos.map((b) => {
		const plan = aCopiaPlan(b.plan_copia ?? {});
		return {
			id: b.id,
			planId: b.plan_id,
			empleadoId: b.empleado_id,
			plan,
			calculo: b.calculo,
			tasa: tasaDe(b.tasa_id, b.tasa_valor),
			estado: b.estado,
			periodo: {
				desde: b.periodo_desde,
				hasta: b.periodo_hasta,
				etiqueta: etiquetaDe(plan, b.periodo_desde, b.periodo_hasta)
			},
			calculadoPor: b.calculado_por,
			calculadoEn: b.calculado_en,
			...opcional("revisadoPor", b.revisado_por),
			...opcional("revisadoEn", b.revisado_en),
			...opcional("aprobadoPor", b.aprobado_por),
			...opcional("aprobadoEn", b.aprobado_en),
			...b.pago_fecha ? { pago: {
				fecha: b.pago_fecha,
				referencia: b.pago_referencia,
				actorId: b.pago_por
			} } : {},
			...b.anulado_en ? { anulado: {
				fecha: b.anulado_en,
				actorId: b.anulado_por,
				motivo: b.anulado_motivo ?? ""
			} } : {},
			...opcional("reemplazaA", b.reemplaza_a),
			ajustes: ajustesDe(b.id).map((a) => ({
				fecha: a.fecha,
				actorId: a.actor_id,
				tipo: a.tipo,
				monto: numONull(a.monto),
				referencia: a.referencia,
				motivo: a.motivo
			})),
			usos: usosDe(b.id).map((u) => u.clave),
			historial: historialDe("bono", b.id)
		};
	});
	for (const b of bonosEquipo) {
		if (listaBonos.some((x) => x.id === b.bono_id)) continue;
		const plan = {
			id: "",
			nombre: b.plan_nombre ?? "Plan de bonos",
			descripcion: "",
			alcance: "General",
			departamento: null,
			cargo: null,
			empleadoId: null,
			periodicidad: "Trimestral",
			vigenciaDesde: b.periodo_desde,
			vigenciaHasta: b.periodo_hasta,
			montoMaximo: 0,
			moneda: "USD",
			variables: [],
			condiciones: [],
			modalidad: "Proporcional",
			metaFija: null,
			escala: [],
			redondeo: "Unidad",
			modoRedondeo: "Hacia abajo",
			revisor: "Recursos Humanos",
			aprobador: "Recursos Humanos (otra persona)",
			version: 1
		};
		listaBonos.push({
			id: b.bono_id,
			planId: "",
			empleadoId: b.empleado_id,
			plan,
			tasa: null,
			estado: b.estado,
			calculadoPor: "",
			calculadoEn: "",
			ajustes: [],
			usos: [],
			historial: [],
			montosOcultos: true,
			periodo: {
				desde: b.periodo_desde,
				hasta: b.periodo_hasta,
				etiqueta: `${b.periodo_desde} al ${b.periodo_hasta}`
			},
			calculo: {
				modo: "Definitivo",
				provisional: false,
				estado: b.estado === "No elegible" ? "No elegible" : "Elegible",
				faltantes: [],
				variables: [],
				condiciones: [],
				cumplimiento: null,
				porcentaje: null,
				monto: null,
				montoUsd: null,
				montoBs: null,
				metaMonetaria: null,
				formula: []
			}
		});
	}
	const listaVerificaciones = verificaciones.map((v) => ({
		id: v.id,
		planId: v.plan_id,
		condicionId: v.condicion_clave,
		empleadoId: v.empleado_id,
		periodo: v.periodo_desde,
		cumple: v.cumple,
		nota: v.nota,
		actorId: v.actor_id,
		fecha: v.fecha
	}));
	const listaDistinciones = distinciones.map((x) => ({
		id: x.id,
		empleadoId: x.empleado_id,
		categoria: x.categoria,
		titulo: x.titulo,
		motivo: x.motivo,
		fecha: x.fecha,
		periodo: x.periodo,
		...opcional("evidencia", archivoDe("documentos-reconocimientos", x.ruta_evidencia, x.nombre_evidencia)),
		propuestoPor: x.propuesto_por,
		propuestoEn: x.propuesto_en,
		estado: x.estado,
		...opcional("revisadoPor", x.revisado_por),
		...opcional("revisadoEn", x.revisado_en),
		...opcional("justificacion", x.justificacion),
		historial: historialDe("distincion", x.id)
	})).reverse();
	const titulares = new Set([
		...condicionesComp,
		...salarios,
		...ajustesSaldo
	].map((x) => x.empleado_id));
	const condDe = agrupar(condicionesComp, "empleado_id");
	const salDe = agrupar(salarios, "empleado_id");
	const ajSaldoDe = agrupar(ajustesSaldo, "empleado_id");
	const listaCompensaciones = [...titulares].map((id) => ({
		empleadoId: id,
		condiciones: condDe(id).map((c) => ({
			vigenteDesde: c.vigente_desde,
			modalidad: c.modalidad,
			moneda: c.moneda,
			diasAdicionalesVacaciones: c.dias_adicionales_vacaciones,
			diasAdicionalesBono: c.dias_adicionales_bono,
			convenio: c.convenio,
			alimentacionMensual: numONull(c.alimentacion_mensual),
			comidaAlojamientoMensual: numONull(c.comida_alojamiento_mensual),
			registradoPor: c.registrado_por ?? "",
			registradoEn: c.registrado_en
		})),
		salarios: salDe(id).map((s) => ({
			mes: s.mes,
			monto: num(s.monto),
			registradoPor: s.registrado_por ?? "",
			registradoEn: s.registrado_en,
			nota: s.nota
		})),
		ajustesSaldo: ajSaldoDe(id).map((a) => ({
			fecha: a.fecha,
			actorId: a.actor_id,
			anterior: a.anterior,
			nuevo: a.nuevo,
			motivo: a.motivo
		}))
	}));
	const listaPostergaciones = postergaciones.map((x) => ({
		id: x.id,
		empleadoId: x.empleado_id,
		periodo: x.periodo,
		motivo: x.motivo,
		justificacion: x.justificacion,
		solicitadaPorTrabajador: x.solicitada_por_trabajador,
		fecha: x.fecha,
		registradaPor: x.registrada_por
	}));
	const listaEstimaciones = estimaciones.filter((x) => gestor || x.estado === "Revisada").map((x) => ({
		id: x.id,
		entrada: {
			empleadoId: x.empleado_id,
			periodo: x.periodo,
			inicio: x.inicio,
			dias: x.dias,
			incluyeBono: x.incluye_bono
		},
		calculo: x.calculo,
		parametros: parametrosDeFila(x.parametros ?? {}, config.vacaciones),
		calendario: {
			diasLaborables: (x.calendario?.diasLaborables ?? []).map(Number),
			feriados: x.calendario?.feriados ?? []
		},
		condiciones: x.condiciones ?? null,
		tasa: tasaDe(x.tasa_id, x.tasa_valor),
		creadaPor: x.creada_por,
		creadaEn: x.creada_en,
		estado: x.estado,
		...x.anulada_en ? { anulada: {
			fecha: x.anulada_en,
			actorId: x.anulada_por,
			motivo: x.anulada_motivo ?? ""
		} } : {}
	})).reverse();
	const listaAusencias = ausencias.map((a, i) => ({
		id: a.solicitud_id ? `a-${a.solicitud_id}` : `a-anonima-${i}`,
		solicitudId: a.solicitud_id,
		empleadoId: a.empleado_id,
		departamento: deptoDe(a.departamento_id) ?? "Operaciones",
		categoria: a.categoria,
		estado: a.estado,
		desde: a.desde,
		hasta: a.hasta
	}));
	const yo = empleados.find((e) => e.id === op.usuarioId);
	const alcance = new Set(gestor ? directorio.map((d) => d.departamento) : [yo?.departamento, ...directorio.filter((d) => d.supervisor_id === op.usuarioId).map((d) => d.departamento)].filter(Boolean));
	const plantilla = {};
	for (const d of directorio) if (alcance.has(d.departamento)) plantilla[d.departamento] = (plantilla[d.departamento] ?? 0) + 1;
	return {
		empleados,
		solicitudes: listaSolicitudes,
		soportes: listaSoportes,
		incidencias: listaIncidencias,
		inducciones: listaRutas,
		plantillas: listaPlantillas,
		reconocimientos: listaReconocimientos,
		matrices: listaMatrices,
		objetivos: listaObjetivos,
		ciclos: listaCiclos,
		evaluaciones: listaEvaluaciones,
		planes: listaPlanes,
		bonos: listaBonos,
		tasas: listaTasas,
		verificaciones: listaVerificaciones,
		distinciones: listaDistinciones,
		compensaciones: listaCompensaciones,
		postergaciones: listaPostergaciones,
		estimaciones: listaEstimaciones,
		ausencias: listaAusencias,
		plantilla,
		configuracion: config,
		accesos: accesos.map(aAcceso),
		cargos: [...new Set(cargos.map((c) => c.nombre))]
	};
}

export { atenderMotor, hoyCaracas, leerDatos };
// Compensaciones de demostración: salarios y beneficios COMPLETAMENTE FICTICIOS, en bolívares.
import type { Compensacion, CondicionesCompensacion, Empleado, ModalidadSalarial, Postergacion } from '@/tipos'
import { hoy } from '@/utilidades/fechas'

const mesesAtras = (n: number) => {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function ficha(e: Empleado, modalidad: ModalidadSalarial, salarios: number[], extra: Partial<CondicionesCompensacion> = {}): Compensacion {
  const condiciones: CondicionesCompensacion = {
    vigenteDesde: e.ingreso, modalidad, moneda: 'Bs.', diasAdicionalesVacaciones: 0, diasAdicionalesBono: 0, convenio: '',
    alimentacionMensual: null, comidaAlojamientoMensual: null, registradoPor: 'e1', registradoEn: `${e.ingreso}T12:00:00.000Z`, ...extra,
  }
  // salarios[0] es el mes anterior al actual; se registran hasta 6 meses hacia atrás.
  return {
    empleadoId: e.id, condiciones: [condiciones], ajustesSaldo: [],
    salarios: salarios.map((monto, i) => ({ mes: mesesAtras(i + 1), monto, registradoPor: 'e1', registradoEn: `${hoy()}T08:00:00.000Z`, nota: 'Dato ficticio de demostración' })),
  }
}

export function compensacionesDemo(empleados: Empleado[]): Compensacion[] {
  const e = (id: string) => empleados.find((x) => x.id === id)!
  return [
    ficha(e('e1'), 'Salario fijo mensual', [18000, 18000, 18000, 18000], { alimentacionMensual: 1500 }),
    ficha(e('e2'), 'Salario fijo mensual', [9000], { alimentacionMensual: 1500 }),
    // Ventas: comisión. El salario base es el promedio de los 3 meses anteriores (art. 121).
    ficha(e('e3'), 'Comisión', [11000, 9500, 12500, 8000], { alimentacionMensual: 1500 }),
    // Convenio con días adicionales por encima de la ley.
    ficha(e('e4'), 'Salario fijo mensual', [12000, 12000, 12000, 11500], { diasAdicionalesVacaciones: 2, diasAdicionalesBono: 5, convenio: 'Convención colectiva ficticia 2025-2027', alimentacionMensual: 1500 }),
    ficha(e('e5'), 'Destajo', [10200, 9800, 10600, 9900], { alimentacionMensual: 1500, comidaAlojamientoMensual: 1200 }),
    ficha(e('e6'), 'Salario fijo mensual', [16000, 16000, 16000, 15000], { alimentacionMensual: 1500 }),
    // Daniela: sin salarios registrados, para probar «Pendiente de información».
    { empleadoId: 'e7', condiciones: ficha(e('e7'), 'Salario fijo mensual', []).condiciones, salarios: [], ajustesSaldo: [] },
    ficha(e('e8'), 'Salario fijo mensual', [14000, 14000, 14000], { alimentacionMensual: 1500 }),
    ficha(e('e10'), 'Comisión', [21000, 19500, 23000], { alimentacionMensual: 1500 }),
    ficha(e('e11'), 'Salario fijo mensual', [13000, 13000, 13000], { alimentacionMensual: 1500 }),
    ficha(e('e12'), 'Salario fijo mensual', [12500, 12500, 12500], { alimentacionMensual: 1500 }),
  ]
}

/** Gabriel pidió acumular un período (art. 199). */
export function postergacionesDemo(): Postergacion[] {
  return [{ id: 'pg1', empleadoId: 'e10', periodo: 5, motivo: 'Acumulación (art. 199)', justificacion: 'Solicita acumular para un viaje familiar el próximo año.', solicitadaPorTrabajador: true, fecha: `${hoy()}T09:00:00.000Z`, registradaPor: 'e1' }]
}

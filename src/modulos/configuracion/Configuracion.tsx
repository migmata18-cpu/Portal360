import { Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Campo, Encabezado, ErrorFormulario, Etiqueta } from '@/componentes/Basicos'
import { useSesion } from '@/contexto/sesion'
import { useEnvio } from '@/contexto/useEnvio'
import { DEPARTAMENTOS } from '@/datos/catalogos'
import { validarConfiguracion } from '@/dominio/configuracion'
import type { Configuracion as Config } from '@/tipos'
import { formatear } from '@/utilidades/fechas'

const DIAS = [[1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'], [5, 'Viernes'], [6, 'Sábado'], [0, 'Domingo']] as const

export function Configuracion() {
  const { configuracion, guardarConfiguracion, avisar } = useSesion()
  const [c, setC] = useState<Config>(() => structuredClone(configuracion))
  const [anio, setAnio] = useState(() => new Date().getFullYear())
  const [nuevo, setNuevo] = useState({ fecha: '', nombre: '' })
  const [errores, setErrores] = useState<string[]>([])
  const { enviando, error, enviar } = useEnvio()
  const anios = [...new Set(c.feriados.map((f) => Number(f.fecha.slice(0, 4))))].sort()

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    const er = validarConfiguracion(c)
    setErrores(er)
    if (er.length) return
    if (await enviar(() => guardarConfiguracion(c))) avisar('Configuración guardada.')
  }
  const permiso = (i: number, cambios: Partial<Config['permisos'][number]>) =>
    setC({ ...c, permisos: c.permisos.map((p, j) => (j === i ? { ...p, ...cambios } : p)) })
  const agregarFeriado = () => {
    if (!nuevo.fecha || nuevo.nombre.trim().length < 3) return setErrores(['Indica la fecha y un nombre de al menos 3 caracteres para el feriado.'])
    if (c.feriados.some((f) => f.fecha === nuevo.fecha)) return setErrores(['Esa fecha ya es feriado.'])
    setErrores([])
    setC({ ...c, feriados: [...c.feriados, { fecha: nuevo.fecha, nombre: nuevo.nombre.trim(), origen: 'Empresa' as const }].sort((a, b) => a.fecha.localeCompare(b.fecha)) })
    setAnio(Number(nuevo.fecha.slice(0, 4)))
    setNuevo({ fecha: '', nombre: '' })
  }

  return (
    <form noValidate onSubmit={guardar} className="pila">
      <Encabezado titulo="Configuración" texto="Permisos, calendario, cobertura, desempeño, inducción y bonos.">
        <button className="boton" disabled={enviando}>Guardar configuración</button>
      </Encabezado>
      {errores.length > 0 && <ul className="alerta lista-errores" role="alert">{errores.map((e) => <li key={e}>{e}</li>)}</ul>}
      <ErrorFormulario mensaje={error} />

      <section className="tarjeta">
        <h2>Tipos de permiso y soportes</h2>
        <p className="suave">Los permisos protegidos admiten fechas pasadas dentro del margen indicado y la cobertura nunca los bloquea. Qué permisos son legalmente protegidos se validará en la fase 2C.</p>
        <table>
          <thead><tr><th>Permiso</th><th>Requiere soporte</th><th>Documento</th><th>Plazo (días)</th><th>Protegido</th><th>Retroactivo (días)</th></tr></thead>
          <tbody>{c.permisos.map((p, i) => (
            <tr key={p.tipo}>
              <td data-etiqueta="Permiso"><strong>{p.tipo}</strong></td>
              <td data-etiqueta="Soporte"><input type="checkbox" aria-label={`${p.tipo}: requiere soporte`} checked={p.requiereSoporte} onChange={(e) => permiso(i, { requiereSoporte: e.target.checked })} /></td>
              <td data-etiqueta="Documento"><input aria-label={`${p.tipo}: documento`} disabled={!p.requiereSoporte} value={p.documento} onChange={(e) => permiso(i, { documento: e.target.value })} /></td>
              <td data-etiqueta="Plazo"><input type="number" min="0" max="60" aria-label={`${p.tipo}: plazo`} disabled={!p.requiereSoporte} value={p.plazoDias} onChange={(e) => permiso(i, { plazoDias: Number(e.target.value) })} /></td>
              <td data-etiqueta="Protegido"><input type="checkbox" aria-label={`${p.tipo}: protegido`} checked={p.protegido} onChange={(e) => permiso(i, { protegido: e.target.checked })} /></td>
              <td data-etiqueta="Retroactivo"><input type="number" min="0" max="60" aria-label={`${p.tipo}: días retroactivos`} value={p.retroactivoDias} onChange={(e) => permiso(i, { retroactivoDias: Number(e.target.value) })} /></td>
            </tr>))}
          </tbody>
        </table>
      </section>

      <section className="tarjeta">
        <h2>Calendario laboral</h2>
        <fieldset className="opciones">
          <legend>Días laborables</legend>
          {DIAS.map(([n, nombre]) => (
            <label className="casilla" key={n}><input type="checkbox" checked={c.diasLaborables.includes(n)}
              onChange={(e) => setC({ ...c, diasLaborables: e.target.checked ? [...c.diasLaborables, n] : c.diasLaborables.filter((d) => d !== n) })} />{nombre}</label>))}
        </fieldset>
        <p className="nota">Los feriados nacionales están precargados como referencia (LOTTT y Ley de Fiestas Nacionales) y deben validarse en la fase 2C.</p>
        <div className="filtros">
          <label className="rango">Año<select value={anio} onChange={(e) => setAnio(Number(e.target.value))}>{anios.map((a) => <option key={a}>{a}</option>)}</select></label>
        </div>
        <ul className="lista">{c.feriados.filter((f) => f.fecha.startsWith(String(anio))).map((f) => (
          <li key={f.fecha}>
            <div><strong>{f.nombre}</strong><small>{formatear(f.fecha)}</small></div>
            <div className="botones"><Etiqueta valor={f.origen === 'Nacional' ? 'Nacional' : 'Empresa'} />
              <button type="button" className="icono" aria-label={`Quitar feriado ${f.nombre}`} onClick={() => setC({ ...c, feriados: c.feriados.filter((x) => x.fecha !== f.fecha) })}><Trash2 size={16} /></button></div>
          </li>))}
        </ul>
        <div className="campos tres-col">
          <Campo etiqueta="Fecha del nuevo feriado"><input type="date" value={nuevo.fecha} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} /></Campo>
          <Campo etiqueta="Nombre"><input value={nuevo.nombre} maxLength={60} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} /></Campo>
          <button type="button" className="boton secundario alineado" onClick={agregarFeriado}><Plus size={18} aria-hidden />Agregar feriado</button>
        </div>
      </section>

      <section className="tarjeta">
        <h2>Umbrales de cobertura</h2>
        <p className="suave">Porcentaje mínimo del personal que debe estar disponible. Por debajo del umbral de atención se avisa; por debajo del crítico se destaca la alerta. Nunca se rechaza una solicitud de forma automática.</p>
        <table>
          <thead><tr><th>Departamento</th><th>Atención por debajo de (%)</th><th>Crítica por debajo de (%)</th></tr></thead>
          <tbody>{DEPARTAMENTOS.map((d) => (
            <tr key={d}>
              <td data-etiqueta="Departamento"><strong>{d}</strong></td>
              <td data-etiqueta="Atención (%)"><input type="number" min="2" max="100" aria-label={`${d}: umbral de atención`} value={c.umbrales[d].atencion} onChange={(e) => setC({ ...c, umbrales: { ...c.umbrales, [d]: { ...c.umbrales[d], atencion: Number(e.target.value) } } })} /></td>
              <td data-etiqueta="Crítica (%)"><input type="number" min="1" max="99" aria-label={`${d}: umbral crítico`} value={c.umbrales[d].critica} onChange={(e) => setC({ ...c, umbrales: { ...c.umbrales, [d]: { ...c.umbrales[d], critica: Number(e.target.value) } } })} /></td>
            </tr>))}
          </tbody>
        </table>
      </section>

      <section className="tarjeta">
        <h2>Desempeño</h2>
        <p className="suave">Categorías de resultado (de 0 a 100) y puntuación mínima preliminar para bonos. La puntuación es solo un requisito: los bonos y sus montos se definirán en la fase 2F.</p>
        <table>
          <thead><tr><th>Categoría</th><th>Desde (puntos)</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
          <tbody>{c.desempeno.categorias.map((cat, i) => (
            <tr key={i}>
              <td data-etiqueta="Categoría"><input aria-label={`Categoría ${i + 1}: nombre`} maxLength={30} value={cat.nombre} onChange={(e) => setC({ ...c, desempeno: { ...c.desempeno, categorias: c.desempeno.categorias.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)) } })} /></td>
              <td data-etiqueta="Desde"><input type="number" min="0" max="100" aria-label={`Categoría ${i + 1}: mínimo`} value={cat.minimo} onChange={(e) => setC({ ...c, desempeno: { ...c.desempeno, categorias: c.desempeno.categorias.map((x, j) => (j === i ? { ...x, minimo: Number(e.target.value) } : x)) } })} /></td>
              <td data-etiqueta="Acciones"><button type="button" className="icono" aria-label={`Quitar categoría ${cat.nombre}`} disabled={c.desempeno.categorias.length <= 2} onClick={() => setC({ ...c, desempeno: { ...c.desempeno, categorias: c.desempeno.categorias.filter((_, j) => j !== i) } })}><Trash2 size={16} /></button></td>
            </tr>))}
          </tbody>
        </table>
        <div className="campos separada">
          {c.desempeno.categorias.length < 6 && <button type="button" className="boton secundario alineado" onClick={() => setC({ ...c, desempeno: { ...c.desempeno, categorias: [...c.desempeno.categorias, { nombre: '', minimo: 50 }] } })}><Plus size={18} aria-hidden />Agregar categoría</button>}
          <Campo etiqueta="Puntuación mínima para bonos (preliminar)"><input type="number" min="0" max="100" value={c.desempeno.umbralBono} onChange={(e) => setC({ ...c, desempeno: { ...c.desempeno, umbralBono: Number(e.target.value) } })} /></Campo>
        </div>
      </section>

      <section className="tarjeta">
        <h2>Inducción</h2>
        <div className="campos">
          <Campo etiqueta="Correcciones máximas para Onboarding Estrella"><input type="number" min="0" max="10" value={c.induccion.maxCorrecciones} onChange={(e) => setC({ ...c, induccion: { maxCorrecciones: Number(e.target.value) } })} /></Campo>
        </div>
        <p className="suave pie-nota">Se aplica a los reconocimientos que se otorguen desde ahora; los ya registrados no cambian.</p>
      </section>

      <section className="tarjeta">
        <h2>Bonos: separación de funciones</h2>
        <label className="casilla"><input type="checkbox" checked={c.bonos.separacionEstricta} onChange={(e) => setC({ ...c, bonos: { separacionEstricta: e.target.checked } })} />Exigir siempre que apruebe una persona distinta de quien calculó y revisó</label>
        <p className="suave pie-nota">Con más de una persona activa en RR. HH. esto se exige siempre. Hoy hay una sola: si lo activas, nadie podrá aprobar bonos hasta que exista otra. En ningún caso alguien aprueba su propio bono.</p>
      </section>
    </form>
  )
}

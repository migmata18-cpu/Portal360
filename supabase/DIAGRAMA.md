# Diagrama de relaciones de la base de datos (52 tablas)

Generado a partir de las llaves foráneas reales de `01_estructura.sql` (97 relaciones).
Para que se pueda leer, cada módulo se muestra por separado y se omiten las 33 relaciones de
«quién hizo qué» (columnas como `resuelta_por`, `validada_por`, `aprobado_por` o `actor_id`), que
apuntan todas a `empleados`.

Lectura: `||--o{` = uno a muchos; `|o--o{` = uno a muchos opcional; `||--o|` o `|o--o|` = uno a uno.

## Vista general

```mermaid
flowchart LR
  ORG["Organización y configuración<br/>8 tablas"]
  SOL["Solicitudes, documentos<br/>y trazabilidad · 5"]
  IND["Inducción · 11"]
  DES["Desempeño · 12"]
  BON["Bonos y reconocimientos · 11"]
  VAC["Compensación y<br/>vacaciones · 5"]
  AUTH[("auth.users<br/>Supabase Auth")]
  AUTH -- "auth_user_id (1:1)" --> ORG
  ORG --> SOL & IND & DES & BON & VAC
  DES -- "evaluaciones y objetivos alimentan" --> BON
  IND -- "reconocimientos de inducción alimentan" --> BON
```

## Organización y configuración (8 tablas)

Personas, estructura y reglas generales. `configuracion`, `config_permisos`, `feriados` y `categorias_desempeno` son catálogos sin relaciones.

```mermaid
erDiagram
  departamentos |o--o{ cargos : "departamento_id"
  auth_users |o--o| empleados : "auth_user_id"
  cargos ||--o{ empleados : "cargo_id"
  departamentos ||--o{ empleados : "departamento_id"
  empleados |o--o{ empleados : "supervisor_id"
  departamentos ||--o| umbrales_cobertura : "departamento_id"
  configuracion {
    text catalogo
  }
  config_permisos {
    text catalogo
  }
  feriados {
    text catalogo
  }
  categorias_desempeno {
    text catalogo
  }
```

## Solicitudes, documentos y trazabilidad (5 tablas)

`historial_eventos` y `auditoria` registran cualquier entidad (sin llave foránea fija) y solo admiten inserciones.

```mermaid
erDiagram
  empleados ||--o{ incidencias : "empleado_id"
  empleados ||--o{ solicitudes : "empleado_id"
  empleados ||--o{ soportes : "empleado_id"
  solicitudes ||--o{ soportes : "solicitud_id"
  historial_eventos {
    text solo_insercion
  }
  auditoria {
    text solo_insercion
  }
```

## Inducción (11 tablas)

La plantilla se copia en la ruta al asignarla: cambiar la plantilla no altera rutas en curso.

```mermaid
erDiagram
  extensiones_plazo ||--o| extension_motivos : "extension_id"
  rutas_induccion ||--o{ extensiones_plazo : "ruta_id"
  plantillas_induccion ||--o{ plantilla_etapas : "plantilla_id"
  plantilla_etapas ||--o{ plantilla_tareas : "etapa_id"
  cargos |o--o{ plantillas_induccion : "cargo_id"
  departamentos |o--o{ plantillas_induccion : "departamento_id"
  empleados ||--o{ reconocimientos_induccion : "empleado_id"
  rutas_induccion ||--o{ reconocimientos_induccion : "ruta_id"
  rutas_induccion ||--o{ ruta_etapas : "ruta_id"
  ruta_tareas ||--o| ruta_tarea_detalle : "tarea_id"
  ruta_etapas ||--o{ ruta_tareas : "etapa_id"
  empleados ||--o{ rutas_induccion : "empleado_id"
  plantillas_induccion |o--o{ rutas_induccion : "plantilla_id"
  ruta_tareas ||--o{ tarea_observaciones : "tarea_id"

```

## Desempeño (12 tablas)

Cada evaluación guarda una copia congelada de la matriz; cada envío queda como versión inalterable.

```mermaid
erDiagram
  evaluaciones ||--o{ calificaciones : "evaluacion_id"
  evaluaciones ||--o| evaluacion_contenido : "evaluacion_id"
  matrices |o--o{ evaluacion_contenido : "matriz_id"
  evaluaciones ||--o{ evaluacion_envios : "evaluacion_id"
  evaluaciones ||--o{ evaluacion_observaciones : "evaluacion_id"
  ciclos ||--o{ evaluaciones : "ciclo_id"
  empleados ||--o{ evaluaciones : "evaluador_id"
  empleados ||--o{ evaluaciones : "empleado_id"
  cargos |o--o{ matrices : "cargo_id"
  departamentos |o--o{ matrices : "departamento_id"
  empleados |o--o{ matrices : "empleado_id"
  matrices ||--o{ matriz_indicadores : "matriz_id"
  matrices ||--o{ matriz_versiones : "matriz_id"
  objetivos ||--o{ objetivo_avances : "objetivo_id"
  objetivos ||--o{ objetivo_evidencias : "objetivo_id"
  cargos |o--o{ objetivos : "cargo_id"
  departamentos |o--o{ objetivos : "departamento_id"
  empleados |o--o{ objetivos : "empleado_id"

```

## Bonos y reconocimientos (11 tablas)

Cada bono guarda la copia del plan y la tasa usada; `bono_usos` impide que un mismo elemento alimente dos bonos.

```mermaid
erDiagram
  bonos ||--o{ ajustes_pago : "bono_id"
  bonos ||--o{ bono_usos : "bono_id"
  bonos |o--o{ bonos : "reemplaza_a"
  empleados ||--o{ bonos : "empleado_id"
  planes_bono ||--o{ bonos : "plan_id"
  tasas_bcv |o--o{ bonos : "tasa_id"
  empleados ||--o{ distinciones : "empleado_id"
  planes_bono ||--o{ plan_condiciones : "plan_id"
  planes_bono ||--o{ plan_tramos : "plan_id"
  planes_bono ||--o{ plan_variables : "plan_id"
  planes_bono ||--o{ plan_versiones : "plan_id"
  cargos |o--o{ planes_bono : "cargo_id"
  departamentos |o--o{ planes_bono : "departamento_id"
  empleados |o--o{ planes_bono : "empleado_id"
  empleados ||--o{ verificaciones_condicion : "empleado_id"
  planes_bono ||--o{ verificaciones_condicion : "plan_id"

```

## Compensación y vacaciones (LOTTT) (5 tablas)

Datos visibles solo para la persona titular y RR. HH.

```mermaid
erDiagram
  empleados ||--o{ ajustes_saldo : "empleado_id"
  empleados ||--o{ compensacion_condiciones : "empleado_id"
  empleados ||--o{ estimaciones_vacacionales : "empleado_id"
  tasas_bcv |o--o{ estimaciones_vacacionales : "tasa_id"
  empleados ||--o{ postergaciones : "empleado_id"
  empleados ||--o{ salarios_mensuales : "empleado_id"

```

## Relación con Supabase Auth

`empleados.auth_user_id` → `auth.users.id` (uno a uno, opcional). Se completa solo cuando el correo de la cuenta está confirmado y coincide con una ficha activa; si la cuenta se elimina, la ficha y su historial se conservan (`on delete set null`).

# Decisiones y limitaciones (fases 2C a 3)

Documento de trabajo del proyecto Portal360. Todos los datos de la aplicación son ficticios.

## Protección de información sensible

- Las matrices de evaluación, los objetivos y los planes de bonos bloquean palabras como «médico», «reposo», «maternidad», «duelo», «vacaciones» o «ausencia protegida».
- **Limitación:** ese filtro busca palabras; no entiende el sentido del texto. Puede dejar pasar redacciones indirectas o bloquear textos legítimos.
- Por eso no es la única protección:
  - el motor de desempeño y el de bonos no reciben permisos, reposos, vacaciones ni ausencias, así que no pueden penalizarlos;
  - activar una matriz o un plan exige que una persona de RR. HH. confirme que lo revisó;
  - la variable «Puntualidad» solo usa retardos registrados por RR. HH., cada uno una vez y en un solo bono; los puntos que resta cada retardo los configura cada plan (1 a 50) y quedan sujetos a la revisión humana al activar.

## Separación de funciones

- Nadie se evalúa, valida, calcula, revisa, aprueba ni registra el pago de su propia evaluación o bono.
- La demostración tiene dos personas de RR. HH. (Valeria Rojas y Martín Salazar): debe aprobar una persona distinta de quien calculó y revisó.
- Si solo quedara una persona activa, podría aprobar quien calculó y quedaría registrado; con «separación estricta» activada en Configuración, nunca.
- Nadie de RR. HH. gestiona su propia compensación, sus vacaciones ni sus estimaciones.

## Bonos

- Los montos los calcula siempre el motor: no existe ninguna acción que permita escribir un monto.
- Estimación (provisional) y cálculo definitivo son distintos. El definitivo exige período terminado, evaluación validada o cerrada, y todas las condiciones verificadas.
- Cada cálculo definitivo guarda una copia congelada del plan, las variables, las condiciones, la fórmula y la tasa usada.
- Corregir un cálculo exige anularlo con justificación y volver a calcularlo; el anterior se conserva.
- Los períodos de cálculo los determina la periodicidad de cada plan, desde el inicio de su vigencia. La evaluación cuenta en el período donde cierra su ciclo.
- Objetivos, reconocimientos y retardos usados en un bono definitivo quedan reservados: no alimentan otro bono.
- Ser elegible y alcanzar la meta monetaria son cosas distintas: un bono puede ser elegible con monto 0 («Meta no alcanzada»).
- Después de registrar un pago solo se agregan ajustes auditados (corrección de datos o pago complementario hasta el monto máximo); el registro original no se modifica.
- Los incentivos son informativos y distintos del bono vacacional y de las demás obligaciones laborales. Nunca descuentan remuneraciones ya devengadas.

## Tasa BCV

- RR. HH. la registra a mano, con fecha de vigencia y fuente. La aplicación no la consulta ni la inventa, y los datos de demostración no incluyen ninguna.
- La conversión entre monedas es presupuestaria: no es una liquidación salarial validada legalmente. Nunca se usa automáticamente una tasa con fecha futura, y cada cálculo definitivo o estimación revisada conserva la tasa que usó.

## Vacaciones (LOTTT)

- El motor vacacional es independiente del de bonos. Sus fundamentos, fórmulas y supuestos están en `docs/fundamentos-legales-venezuela.md`.
- Todos los cálculos son referenciales. Si falta un dato indispensable, el resultado es «Pendiente de información» y no se muestra ningún monto.
- El saldo operativo registrado (el que usaban las fases anteriores) se compara con el calculado por períodos causados. RR. HH. lo concilia con justificación y queda constancia.

## Base de datos (fase 3, preparada; sin ejecutar en Supabase)

- El detalle está en `supabase/README.md`. La base repite las reglas de la aplicación y no confía en el navegador: la identidad sale de la sesión de Supabase Auth y cada operación sensible valida permisos dentro de la base.
- Los cálculos de bonos y de vacaciones los registra solo el servidor (fase 5, Edge Function que reutilizará `src/dominio`); mientras tanto, la base impide montos sobre el tope, cálculos duplicados, el doble pago del bono vacacional y que alguien gestione su propio bono.
- La concurrencia real, los límites de Storage y la API con JWT reales solo pueden comprobarse en un proyecto de Supabase.

## Pendiente

- Ejecutar la base en Supabase (requiere autorización), y conectar la aplicación y la autenticación real (fases 4 y 5).
- La validación por un especialista laboral de todo lo marcado como pendiente en los fundamentos legales.
- El radar de bienestar queda fuera de estas fases.

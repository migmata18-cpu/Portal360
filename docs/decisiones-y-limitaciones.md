# Decisiones y limitaciones (fases 2D a 2F)

Documento de trabajo del proyecto Portal360. Todos los datos de la aplicación son ficticios.

## Protección de información sensible

- Las matrices de evaluación, los objetivos y los planes de bonos bloquean palabras como «médico», «reposo», «maternidad», «duelo», «vacaciones» o «ausencia protegida».
- **Limitación:** ese filtro busca palabras; no entiende el sentido del texto. Puede dejar pasar redacciones indirectas o bloquear textos legítimos.
- Por eso no es la única protección:
  - el motor de desempeño y el de bonos no reciben permisos, reposos, vacaciones ni ausencias, así que no pueden penalizarlos;
  - activar una matriz o un plan exige que una persona de RR. HH. confirme que lo revisó;
  - la variable «Puntualidad» solo usa retardos registrados por RR. HH., cada uno una vez y en un solo bono por período.

## Separación de funciones

- Nadie se evalúa, valida, calcula, revisa, aprueba ni registra el pago de su propia evaluación o bono.
- Con una sola persona activa en RR. HH. (la demostración actual), puede aprobar quien calculó, y queda registrado en el historial.
- Con dos o más personas, o si se activa «separación estricta» en Configuración, debe aprobar una persona distinta de quien calculó y revisó.

## Bonos

- Los montos los calcula siempre el motor: no existe ninguna acción que permita escribir un monto.
- Estimación (provisional) y cálculo definitivo son distintos. El definitivo exige período terminado, evaluación validada o cerrada, y todas las condiciones verificadas.
- Cada cálculo definitivo guarda una copia congelada del plan, las variables, las condiciones, la fórmula y la tasa usada.
- Corregir un cálculo exige anularlo con justificación y volver a calcularlo; el anterior se conserva.
- Objetivos, reconocimientos y retardos usados en un bono definitivo quedan reservados para ese período: no alimentan otro plan.
- Los incentivos son informativos y distintos del bono vacacional y de las demás obligaciones laborales. Nunca descuentan remuneraciones ya devengadas.

## Tasa BCV

- RR. HH. la registra a mano, con fecha de vigencia y fuente. La aplicación no la consulta ni la inventa, y los datos de demostración no incluyen ninguna.
- La conversión a bolívares no es una liquidación salarial validada legalmente. La validación legal corresponde a la fase 2C.

## Pendiente

- La conexión con Supabase y la autenticación real (fases 3 a 5).
- La validación legal de feriados, permisos protegidos, vacaciones y la LOTTT (fase 2C).
- El radar de bienestar queda fuera de estas fases.

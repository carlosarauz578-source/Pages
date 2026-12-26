# Evaluación: Supabase Edge Functions para la API de ISLARYX

Fecha de revisión: 2026-12-26

## Decisión técnica

Supabase Edge Functions es una opción técnicamente compatible para alojar la API de ISLARYX junto a la base PostgreSQL existente. No ejecuta el servidor Node.js actual directamente: las funciones alojadas usan TypeScript y el runtime Deno. Por tanto, hay que portar el contrato HTTP y las reglas de negocio, no copiar el servidor SQLite.

Documentación oficial consultada:
- https://supabase.com/docs/guides/functions
- https://supabase.com/docs/guides/functions/limits
- https://supabase.com/docs/guides/functions/secrets
- https://supabase.com/docs/guides/platform/billing-on-supabase

## Cuotas documentadas del plan Free

Según la documentación oficial consultada en esta fecha:

| Recurso | Cuota/límite Free |
|---|---:|
| Invocaciones de Edge Functions | 500.000 al mes |
| Memoria máxima por worker | 256 MB |
| Tiempo máximo de CPU | 2 segundos |
| Duración máxima (wall clock) | 150 segundos |
| Tiempo de espera sin respuesta | 150 segundos |
| Funciones por proyecto | 100 |
| Tamaño de bundle desplegado por CLI | 20 MB |

El límite de CPU de 2 segundos es especialmente relevante: el backend original utiliza scrypt para contraseñas. Antes de adoptar la arquitectura hay que medir el coste de hash/verificación dentro del runtime Edge y asegurar que las operaciones no exceden el límite. No se debe debilitar el algoritmo ni reducir sus parámetros para forzar que quepa.

La cuota de invocaciones no debe interpretarse como garantía de ausencia absoluta de cargos. La documentación de facturación explica que los excesos de cuotas variables pueden facturarse en planes que permiten overages. La política de esta implementación es estricta: mantener el proyecto en Free, no añadir método de pago, no habilitar facturación ni actualizar a un plan pago. Antes del despliegue se debe comprobar en el Dashboard que no se activa ningún mecanismo de cobro y que el proyecto sigue en Free. Si el panel exige activar facturación o aceptar cargos, detenerse.

## Arquitectura propuesta

- GitHub Pages conserva el frontend estático actual.
- Supabase Edge Function `api` recibe las rutas HTTP.
- La función usa el cliente oficial `supabase-js` desde Deno para consultar PostgreSQL.
- La clave secreta de servidor se lee del entorno de Edge Functions y nunca se envía al navegador ni se guarda en Git.
- RLS permanece habilitado en las nueve tablas. Las operaciones administrativas del backend usan credenciales de servidor únicamente dentro de la función.
- El contrato HTTP y las reglas de negocio del backend SQLite se conservan.

## Riesgos y mitigaciones

1. **Scrypt / CPU:** medir operaciones de registro y login. Si superan 2 segundos de CPU, no desplegar este diseño sin una solución segura y compatible.
2. **Transacciones:** usar funciones SQL PostgreSQL/RPC para operaciones compuestas que requieren atomicidad, por ejemplo crear clan + líder + evento y aceptar solicitudes + crear membresía + evento.
3. **Concurrencia:** las verificaciones de unicidad en la lógica de aplicación deben respaldarse con constraints e índices en PostgreSQL.
4. **IDs bigint:** convertir con cuidado entre bigint de PostgreSQL y number de JavaScript; evitar pérdida de precisión.
5. **Autenticación:** preservar tokens aleatorios, almacenar solo SHA-256 del token, verificar expiración y comparar hashes de contraseñas de forma segura.
6. **Abuso:** conservar el rate limit del login y añadir límites de tamaño y validación de entrada.
7. **Respaldo:** Supabase Free no debe tratarse como si incluyera backups automáticos suficientes. Diseñar exportación/restauración independiente y probarla antes de producción.
8. **Disponibilidad:** los proyectos Free pueden tener condiciones de pausa por inactividad. Evaluar este riesgo antes de considerar producción.

## Secuencia segura

1. Implementar la función en una carpeta nueva `islarix/supabase/functions/api/`, sin borrar ni reemplazar `server-source/server.mjs`.
2. Implementar las operaciones PostgreSQL y RPC necesarias en migraciones nuevas y no destructivas.
3. Añadir pruebas de regresión para todas las rutas y pruebas de autorización, concurrencia, sesiones expiradas, rate limiting y transacciones.
4. Medir el coste de CPU de scrypt en Edge.
5. Probar localmente o en entorno aislado con datos ficticios.
6. Revisar las cuotas y controles de facturación Free.
7. Desplegar solo cuando la cuenta no requiera tarjeta ni activación de cobros.
8. No conectar el frontend hasta superar todas las pruebas.

## Límites de esta evaluación

Esta evaluación no despliega funciones, no configura secretos, no modifica datos de producción, no cambia el frontend, DNS, GitHub Pages ni la rama `main`. La decisión es avanzar con un prototipo aislado, sujeto a las pruebas anteriores.

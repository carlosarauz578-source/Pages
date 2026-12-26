# ISLARYX — infraestructura gratuita

## Estado actual

Trabajo aislado en la rama `infra/islaryx-free-tier-foundation`. La aplicación publicada, GitHub Pages, DNS y el backend original no se han modificado.

- Proveedor de base de datos elegido: Supabase.
- Proyecto: `islaryx-production` (plan Free).
- Proyecto Supabase ref: `pfvmbtrlamafushsfiuz`.
- La migración inicial `islarix/supabase/migrations/202612260001_initial_schema.sql` fue ejecutada por el propietario.
- Verificación reportada en Supabase: nueve tablas en el esquema `public` y `rls_enabled = true` en las nueve.
- No se ha conectado todavía el backend Node.js a PostgreSQL.
- No se ha desplegado una API pública.
- No se ha modificado `islarix/index.html`, DNS ni GitHub Pages.
- No se ha fusionado este trabajo con `main`.

## Protección obligatoria

1. No borrar ni reemplazar el backend SQLite original.
2. No modificar `islarix/index.html` durante la migración del backend.
3. No cambiar otros proyectos ni flujos de GitHub Pages.
4. No ejecutar `DROP`, resets ni migraciones destructivas.
5. No publicar claves secretas. La clave `service_role` solo puede existir en el entorno privado del servidor.
6. No habilitar facturación, añadir tarjeta ni aceptar un plan de pago.
7. Mantener todos los cambios en esta rama hasta completar pruebas y revisión.

## Estado técnico del repositorio

- Frontend: sitio estático publicado mediante GitHub Pages.
- Backend actual: `islarix/server-source/server.mjs`, Node.js con `node:sqlite`.
- Pruebas existentes: `islarix/server-source/test.mjs`.
- El frontend aún no consume la API; la base de datos creada por sí sola no activa funciones en la web.
- Auditoría de compatibilidad: `islarix/server-source/POSTGRES-MIGRATION-AUDIT.md`.

## Base de datos Supabase

La migración crea nueve tablas: `users`, `sessions`, `clans`, `members`, `requests`, `evidence`, `missions`, `messages` y `events`.

- RLS está habilitado en las nueve tablas.
- Los roles `anon` y `authenticated` no tienen permisos directos sobre esas tablas.
- El backend privado será responsable de las operaciones mediante credenciales de servidor.
- No se deben introducir datos reales ni credenciales de usuarios hasta probar autenticación, autorización, respaldo y restauración.

## Requisito económico

Supabase se está utilizando en el plan Free. No subir a un plan de pago ni habilitar facturación. Antes de elegir el alojamiento de la API o activar funciones adicionales, comprobar los límites y condiciones vigentes, incluidos requisitos de tarjeta, cuotas, pausas por inactividad y posibles cargos. Si no se puede garantizar que no haya cargos, no se activa.

Supabase Free no debe tratarse como si incluyera copias de seguridad automáticas suficientes. Hay que diseñar y probar una exportación independiente y un procedimiento de restauración antes de producción.

## Migración del backend

La migración debe conservar el contrato HTTP y las reglas de negocio descritas en la auditoría. El código SQLite no puede copiarse literalmente a PostgreSQL:

- Sustituir `INSERT OR IGNORE` por operaciones PostgreSQL `ON CONFLICT`.
- Sustituir `lastInsertRowid` por `RETURNING id`.
- Adaptar parámetros y consultas al cliente PostgreSQL elegido.
- Implementar transacciones reales para operaciones compuestas; no simularlas con múltiples llamadas HTTP independientes.
- Mantener hash scrypt, sesiones con token aleatorio almacenado como SHA-256, expiración, limitación de intentos, permisos por rango, XP, eventos y respuestas HTTP.
- Mantener las pruebas existentes y añadir pruebas de concurrencia, seguridad y fallos transaccionales.

## Estado de la API Supabase

Se eligió Supabase Edge Functions como candidato de alojamiento y se creó un prototipo aislado en `islarix/supabase/prototypes/api/index.ts`. El prototipo contiene las 21 rutas del contrato HTTP original. Las operaciones compuestas usan funciones PostgreSQL definidas en `islarix/supabase/migrations/202612260002_api_rpcs.sql`.

**Esto no equivale a una migración validada ni desplegada.** La segunda migración SQL aún no ha sido ejecutada en Supabase. No se han configurado secretos ni se ha conectado el frontend. Faltan pruebas de paridad, concurrencia, transacciones, CORS y medición real de CPU para scrypt. La guía de estado está en `islarix/supabase/prototypes/api/README.md`.

## Secuencia segura

1. Completar la auditoría de equivalencia SQLite/PostgreSQL.
2. Elegir el entorno de ejecución de API sin facturación ni tarjeta.
3. Implementar el backend PostgreSQL en archivos nuevos, sin reemplazar el original.
4. Ejecutar pruebas de regresión equivalentes y pruebas adicionales de seguridad.
5. Probar en staging aislado con datos ficticios.
6. Diseñar y probar exportación/restauración.
7. Solo después evaluar conectar el frontend, mediante cambios separados y revisables.
8. Fusionar a `main` únicamente con revisión y plan de reversión.

## No hacer

No editar el frontend, no cambiar DNS, no alterar GitHub Pages, no borrar el backend original, no mover datos de producción, no exponer secretos y no habilitar pagos.


## Evaluación de alojamiento de API: Supabase Edge Functions

Se evaluó la documentación oficial el 2026-12-26. Edge Functions es técnicamente viable como entorno para la API, pero requiere portar el backend a TypeScript/Deno; no ejecuta directamente el servidor Node.js con SQLite.

Cuotas Free documentadas: 500.000 invocaciones al mes, 256 MB de memoria por worker, 2 segundos de CPU, 150 segundos de duración máxima y hasta 100 funciones por proyecto. El límite de CPU debe medirse especialmente para scrypt en registro/login.

Documentación y evaluación detallada: `islarix/supabase/EDGE-FUNCTIONS-EVALUATION.md`.

**Condición económica innegociable:** mantener el proyecto en Free, no añadir tarjeta, no habilitar facturación ni aceptar cargos. La cuota incluida no se debe interpretar como garantía absoluta contra cobros; detenerse si el panel exige activar facturación o aceptar overages.

La siguiente fase permitida es validar la migración SQL y ejecutar pruebas de integración en un entorno aislado, con datos ficticios. No desplegar, no configurar secretos de producción y no conectar el frontend hasta superar todos los criterios. No reemplazar el backend SQLite original. 

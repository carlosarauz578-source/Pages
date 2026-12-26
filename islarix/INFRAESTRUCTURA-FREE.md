# ISLARYX — plan de infraestructura gratuita

## Estado

Documento de planificación en una rama independiente. No modifica el frontend publicado, DNS, GitHub Pages ni el backend de producción. No se han creado cuentas externas, recursos cloud ni cargos.

## Situación técnica comprobada en el repositorio

- El frontend estático se publica mediante GitHub Pages.
- El backend actual está en `islarix/server-source/server.mjs`.
- El backend usa Node.js, `node:sqlite` y una base SQLite local (`islaryx.db`).
- Las pruebas automatizadas están en `islarix/server-source/test.mjs`.
- GitHub Actions ejecuta esas pruebas con Node.js 22.
- El frontend aún no consume la API; por tanto, desplegar solo el backend no activa las funciones en la web.

## Requisito económico obligatorio

- No habilitar facturación de pago por uso.
- No introducir tarjeta ni activar un plan de pago.
- No aceptar pruebas gratuitas que se conviertan automáticamente en planes pagos.
- Antes de crear cada recurso, comprobar si el proveedor exige tarjeta, cuenta de facturación o aceptación de cargos.
- Si un servicio no permite bloquear excedentes o apagar el recurso antes de cobrar, queda fuera de la arquitectura principal.
- Los límites gratuitos no son ilimitados y pueden cambiar. La gratuidad debe revisarse en la documentación oficial antes del alta.

## Arquitectura candidata principal

### Cloudflare como plataforma principal (pendiente de comprobar elegibilidad y límites vigentes)

- Workers: API HTTP.
- D1: base de datos SQL principal.
- R2: almacenamiento de archivos/evidencias si se necesita.
- Turnstile: mitigación de automatización abusiva en formularios públicos.
- GitHub Pages: frontend estático existente.
- GitHub Actions: pruebas y despliegues controlados.

**Compatibilidad importante:** el backend actual no se puede subir sin cambios a Workers. Usa `node:sqlite` y una API síncrona de SQLite; Workers necesita adaptar la capa de persistencia a D1 y su modelo de ejecución. Se debe conservar el contrato de rutas y los comportamientos de negocio, reescribiendo la capa de datos y agregando pruebas equivalentes.

## Proveedores alternativos a evaluar, no conectar en paralelo

| Proveedor | Posible función | Motivo para evaluarlo | Riesgo/condición |
|---|---|---|---|
| Firebase Spark | Identidad/Auth y servicios Firebase | Puede resolver autenticación sin mantener contraseñas propias | No usarlo como segunda base de datos si D1 es la principal; comprobar límites y requisitos de cada producto |
| Supabase Free | PostgreSQL, Auth y funciones | Alternativa integrada a Cloudflare si PostgreSQL encaja mejor | Requiere migrar SQLite a PostgreSQL; revisar pausas por inactividad, límites y requisitos de tarjeta |
| Neon Free | PostgreSQL | Alternativa de base de datos | No duplicar D1; revisar suspensión, cuotas y política de excedentes |
| Oracle Cloud Always Free | Ejecutar el backend Node.js actual en una VM | Mayor compatibilidad con Node.js y SQLite | Puede exigir verificación de identidad/tarjeta, recursos sujetos a disponibilidad y mantenimiento de servidor |
| Vercel Hobby / Deno Deploy | Hosting de funciones | Alternativas para endpoints o tareas | Comprobar límites, restricciones de uso y persistencia; no son sustitutos directos de SQLite local |
| AWS Lambda / Google Cloud Run | Backend gestionado | Escalado y ecosistemas maduros | No incluir en la ruta sin pago: facturación y riesgo de cargos pueden ser incompatibles con el requisito |
| PocketBase | Backend ligero | Mantiene SQLite y ofrece Auth/API | El software es gratuito, pero requiere un host persistente; no resuelve por sí solo el alojamiento gratuito |

## Diseño de datos y resiliencia

1. Elegir una sola base de datos primaria.
2. Mantener los archivos binarios fuera de la base de datos, en almacenamiento de objetos si hace falta.
3. Diseñar exportaciones/respaldos independientes con restauración probada.
4. No replicar escrituras entre D1, Firebase, Supabase y Neon: aumentaría el riesgo de divergencia.
5. Mantener los proveedores alternativos como opciones de migración, no como dependencias simultáneas.
6. Añadir límites de tamaño, rate limiting, validación, auditoría y protección contra abuso.
7. No almacenar secretos ni credenciales en el frontend ni en el repositorio.

## Secuencia de implementación

1. Confirmar condiciones gratuitas vigentes y requisitos de alta de Cloudflare desde documentación oficial.
2. Crear el proyecto de prueba sin vincular dominios ni tocar el sitio actual, solo si no exige facturación.
3. Portar el esquema y las operaciones de SQLite a D1.
4. Mantener todas las rutas actuales y replicar las pruebas de regresión.
5. Añadir pruebas de concurrencia, autorización, expiración de sesiones, CORS y restauración.
6. Desplegar API de staging y probarla con un frontend de prueba aislado.
7. Conectar el frontend de ISLARYX solo después de superar las pruebas.
8. Desplegar a producción mediante PR revisado, conservando rollback.

## Decisiones aún no ejecutadas

- No se ha creado cuenta ni recurso en Cloudflare, Firebase, Supabase, Neon u Oracle.
- No se ha modificado el frontend.
- No se ha cambiado DNS ni GitHub Pages.
- No se ha desplegado una API pública.
- No se ha habilitado facturación.

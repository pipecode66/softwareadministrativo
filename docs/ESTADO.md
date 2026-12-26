# Estado de continuidad

## Egress y cambio de proyecto Supabase

La actualización periódica de órdenes y clientes consulta primero `GET /api/v1/revision`. El servidor calcula una huella de las filas y solo devuelve esa cadena. El frontend vuelve a descargar los datos si la huella cambia, y conserva la actualización manual. Las bandejas suspenden sus consultas periódicas cuando la pestaña está oculta o sin conexión.

Archivos principales: `server/src/app.ts`, `src/data/AppContext.tsx`, `src/data/poll.ts` y las páginas de Operación, Instalaciones y Bandejas. La prueba en `server/tests/clients.test.ts` verifica estabilidad y cambios de la huella.

Para repetir comprobaciones: `npm run build`, `npm --prefix server run build` y `npm --prefix server test -- tests/clients.test.ts`. Pendiente medir el tráfico real y preparar la copia con acceso a origen y destino. El conector no devolvió proyectos. Antes de cambiar `DATABASE_URL`, comparar los datos de ambos proyectos, incluidas fotos, usuarios, abonos y secuencia de OT. Conservar el origen y suspender escrituras durante el corte.

Actualizado: 2026-12-22.

## Estado actual

**22/12 — Clientes y edición de OT.** Se corrigió el acceso accidental al almacenamiento local al eliminar clientes desde la API. Administración y Adminmaster retiran clientes con o sin OT del directorio y de nuevas ventas. Se conserva el vínculo histórico para editar y cobrar lo ya registrado. Pendiente aplicar manualmente `server/migrations/020_client_deletion.sql` en Supabase. No se eliminó ningún cliente real. La edición de OT ante una versión anterior incorpora los últimos datos y reintenta automáticamente hasta tres veces. Si dos personas cambian el mismo campo prevalece la última edición, con materiales y actividades tratados como listas por producto. Se informa el resultado o la causa del error. No se omiten controles de pagos ni permisos.

Archivos principales: servicios de clientes y órdenes, `src/data/{AppContext.tsx,api.ts}`, dominio, directorio, editores de OT, detalle, cartera, pruebas de clientes y `tests/api-e2e.spec.ts`. Verificados builds, 222 pruebas frontend y 183 de clientes/órdenes. El primer recorrido con Vite dev agotó el tiempo al cargar login. Con la compilación de producción en Vite preview, API y PGlite aislada pasó el recorrido de eliminación con abono, recarga del directorio, edición desde dos pestañas conservando medidas, descripción y saldo, y exclusión en nuevas OT. Para retomar: `git status --short --branch`, consultar `git log -1` y comprobar si 020 ya fue aplicada. La autorización de publicación en main sigue vigente.

**Instalaciones — entrega del 30/11.** Administración puede programar con una referencia visual, pedir montajes fotográficos y guardar o imprimir la ficha de la instalación desde Gestionar. El equipo puede responder cada solicitud con hasta seis fotos. Cada participante distinto del líder puede dejar un comentario de cierre después de marcar su salida, incluso tras el cierre del líder. El contenido del comentario queda para su autor y los perfiles de gestión. El rendimiento histórico permite día, quincena, mes, trimestre, año y rango. Distingue trabajos y visitas, suma tiempo efectivo por persona y mide puntualidad contra la programación de cada visita.

**Cambio de GPS.** Con el código anterior una lectura con precisión de hasta 250 m podía aceptarse en otra parte de la ciudad. Ahora Administración debe confirmar el punto de la dirección, incluido en trabajos anteriores que sigan abiertos. La comprobación se hace al llegar, reanudar, salir y cerrar. Radio inicial de 100 m, precisión ordinaria de 50 m o mejor, registro de distancia y excepciones con motivo. Las marcas anteriores se conservan. Pruebas con ubicaciones simuladas dentro/fuera, lecturas imprecisas, excepciones, OT históricas y horarios de Bogotá. Pendiente la comprobación física del usuario con el celular y el punto correcto del cliente.

**Activación.** Aplicar en Supabase `server/migrations/018_installation_worksite.sql` y luego `019_installation_photos.sql`. Ambas se comprobaron en pruebas locales, incluida la activación escalonada sobre el esquema anterior. La 017 de usuarios es independiente. El procedimiento de campo está en `docs/INSTALACIONES_PRODUCCION.md`. Se sigue la autorización de publicar en main; consultar el commit mediante `git log -1`. No se intervinieron datos productivos. Evaluación comercial de esta entrega: seis cambios, tres significativos (avances, cortes de productividad y comprobación del sitio). Acumulado de entregas 70/39, con aceptación en campo pendiente. El módulo y rol originales siguen separados del conteo como se acordó anteriormente.

**Verificación y continuidad.** 222 pruebas de frontend, 371 de servidor y 6 recorridos de navegador de Instalaciones aprobados con API y bases PGlite aisladas, incluida generación de un PDF real, carga de una referencia, montaje de dos fotos, comentario después del cierre y rechazo de una llegada remota. Builds de frontend y servidor aprobados. Principales archivos: migraciones 018/019, `server/src/installations/{analytics,router,schemas,service}.ts`, `src/data/{installationAnalytics,installations}.ts`, `src/components/InstallationAnalytics.tsx`, `src/pages/{Installations,InstallationProgressPhotos,InstallationPrint}.tsx`, sus estilos y pruebas. Para retomar: `git status --short --branch`, leer la guía de Instalaciones y confirmar el estado de 018/019 antes de la prueba de campo. El PDF y las capturas de prueba quedaron en `test-results/installations-release-nov30` (ignorado por git).

**Cupo de 20 usuarios activos — 20/11.** El usuario pidió ampliar el límite de 15 a 20 cuentas. Actualizados el límite del servidor al crear/reactivar, su mensaje, la validación del adaptador local y el contador/cupos disponibles en Usuarios. El máximo de integrantes de equipos/instalaciones se alinea con 20; los tipos de rol y permisos se conservan. No requiere migración SQL ni cambia usuarios existentes. La 017 sigue pendiente de confirmación para la función de eliminar cuentas; este aumento de cupo funciona sin ella. Verificación aprobada: 81/81 pruebas de acceso, typechecks/builds de ambos proyectos y 2 recorridos de navegador del adaptador local (alta/duplicados/protección propia y cupo de 20/rechazo de la 21/inactivos). La prueba de servidor también comprueba creación/reactivación concurrentes sin superar 20. Resultados en `test-results/users-capacity-20` (ignorado por git). Se publica por commit/push a main conforme a la instrucción vigente; consultar git log para hash. Ajuste menor: acumulado 64 cambios/36 significativos; no se considera una ampliación significativa adicional. No se consultaron ni crearon cuentas productivas; despliegue remoto no comprobado en este tramo.

Archivos: `server/src/{users/service.ts,installations/schemas.ts}`, `server/tests/access.test.ts`, `src/{data/AppContext.tsx,pages/Users.tsx}`, `tests/frontend.spec.ts` y continuidad. Para retomar: `git status --short --branch` y leer este apartado; no ejecutar SQL ni crear cuentas reales para verificar el cupo desde este entorno.

**Edición y eliminación de usuarios — 19/11.** Nueva petición: permitir eliminar cuentas desde Editar usuario, sólo para ADMINMASTER, y verificar edición de nombre/correo/rol. La edición de esos campos ya estaba implementada y se conserva. Se añade botón Eliminar usuario con confirmación dentro del mismo formulario, cuenta y correo identificados; cancelar no elimina y guardar una edición no ejecuta el borrado. La eliminación retira la cuenta del listado, cierra sus sesiones, bloquea login/edición/restablecimiento y libera el correo para otra cuenta con ID nuevo. Se conserva la identidad original para no perder autores de OT, pagos, historial ni asignaciones existentes. No se borran documentos, abonos, borradores, trabajos ni consecutivos, ni se reasigna trabajo automáticamente. No se puede borrar la propia cuenta ni dejar a la empresa sin Adminmaster activo.

Requiere aplicar manualmente `server/migrations/017_user_deletion.sql` en Supabase, después de016 que el usuario ya confirmó. Agrega `deleted_at`, obliga a que una cuenta borrada esté inactiva y permite reutilizar correos sin cambiar las identidades históricas. Vercel no ejecuta SQL. Antes de017 el login, listado y edición siguen funcionando; únicamente Eliminar usuario devuelve un aviso de configuración pendiente. No se ha ejecutado SQL ni eliminado ninguna cuenta real desde este entorno. Verificación aprobada: frontend215/215, servidor dirigido140/140, typechecks/builds y1 recorrido E2E API/PGlite con edición de nombre/correo/rol, confirmación/cancelación del borrado, permisos, protección propia, sesiones revocadas, autoría intacta y nuevo acceso con correo reutilizado. También se comprobó activar017 en la misma aplicación sin interrumpir el acceso anterior. Captura390px revisada en `test-results/user-deletion-api-final` (ignorado por git). Se publica en main según la instrucción vigente; consultar git log para hash. Es1 ampliación significativa nueva; la edición existente no se cuenta de nuevo. Acumulado63 cambios/36 significativos, con Instalaciones aún pendiente de aceptación como se documentó antes.

Archivos: `server/migrations/017_user_deletion.sql`, `server/src/{auth/module.ts,db/user-row.ts,users/{service,router}.ts,work/service.ts,installations/service.ts}`, `server/tests/{access,user_deletion_release,work,installations}.test.ts`, `src/{data/{api.ts,AppContext.tsx},domain/types.ts,pages/Users.tsx}`, `tests/users-api.spec.ts`, configuraciones Playwright y continuidad. Para retomar: `git status --short --branch`, leer este apartado y confirmar con el usuario si017 ya se aplicó antes de probar el borrado productivo. No repetir migraciones confirmadas ni borrar cuentas por iniciativa propia.

**Corrección del autor de pagos y abonos — 18/11.** El usuario reportó «Usuario no disponible» en Registrado por desde Administración general. La causa está en la presentación: cada pago sólo entregaba `recordedBy` y la pantalla buscaba el nombre en `data.users`, que para ADMIN_GENERAL contiene únicamente la cuenta de la sesión. No es una pérdida de autoría en la base. Se añade `recordedByName` obtenido por JOIN con usuarios en las consultas de detalle/respuestas de cambios y listado de OT; incluye cuentas inactivas y sólo se expone donde ya se permiten pagos (ADMINMASTER/ADMIN_GENERAL). La tabla y las tarjetas móviles usan ese nombre y conservan el adaptador local como respaldo. Corregir un abono mantiene su autor original; quien lo corrige sigue registrado por auditoría. No requiere SQL, no cambia pagos, importes, saldos, reportes ni permisos. También corrige pagos anteriores al volver a consultar, sin migrar datos.

Archivos: `server/src/orders/{domain,service}.ts`, `server/src/clients/service.ts`, `server/tests/{orders,clients}.test.ts`, `src/{domain/types.ts,pages/OrderDetail.tsx}`, `tests/payments-api.spec.ts` y continuidad. Se incluye la misma autoría en los pagos del historial de clientes, sin modificar su resumen financiero. Verificación aprobada: frontend215/215, servidor dirigido183/183 (órdenes121 y clientes62), ambos builds y3 recorridos E2E API/PGlite. El caso nuevo confirma Administración general con autores activos/inactivos, ausencia de descarga del directorio y denegación de /users, corrección que mantiene autor, recarga móvil y pago propio; las regresiones de eliminación/multiabono/saldos/reportes también pasaron. Captura390px en `test-results/payment-author-api` (ignorado por git). Publicación mediante commit/push a main conforme a la instrucción vigente; consultar git log para hash. Corrección del funcionamiento existente, sin incremento comercial (contador62/35 conservado). No se ha accedido a la OT de la captura ni modificado datos productivos; la comprobación funcional productiva sigue pendiente.

**Instalaciones publicado el09/11.** El usuario revocó expresamente la restricción de trabajar sólo en local y pidió subir a main para probar en producción. El módulo completo con Instalador y Administrador de Instaladores se publicó en main/origin/main mediante el commit63a576e. GitHub informa estado Vercel success para ese commit. El usuario confirmó después que ejecutó los SQL015 y016 en Supabase; no se ha inspeccionado directamente el esquema productivo ni creado perfiles desde este entorno. Guía vigente: `docs/INSTALACIONES_PRODUCCION.md`; las notas anteriores de sólo-local quedan como antecedentes.

Activación SQL confirmada por el usuario:015 y016 ejecutadas en Supabase; no solicitar repetirlas. Vercel no las ejecuta automáticamente. La compatibilidad permite que las OT existentes se sigan editando si falta el esquema, y el módulo responde que necesita configuración en lugar de consultar tablas inexistentes. Siguiente paso: el usuario crea desde Usuarios/Adminmaster las cuentas de Administrador de Instaladores e Instalador y prueba el flujo real, incluida ubicación/cámara en celular. La aceptación funcional productiva continúa pendiente.

Validación previa del módulo/rol:215 pruebas frontend,357 servidor, typechecks/builds y5 recorridos E2E aprobados. Comprobación adicional de publicación:32/32 pruebas dirigidas aprobadas, incluido el arranque sin015, la edición de OT y la activación posterior en la misma aplicación; typecheck del servidor y recorrido E2E dirigido del Administrador de Instaladores aprobados. Resultados del navegador en `test-results/installations-release-api` (ignorado por git). Publicación por commit/push a main realizada; despliegue confirmado por el estado Vercel de GitHub, sin sesión funcional productiva desde este entorno. El módulo y el nuevo rol son ampliaciones significativas pendientes de aceptación en las pruebas; el contador anterior62/35 se conserva hasta esa aceptación y no se cuentan de nuevo los cambios ya publicados de OT/pagos.

### Antecedentes anteriores a la autorización de publicación

**Administrador de Instaladores — 09/11, sólo local.** Se crea el rol `ADMIN_INSTALADORES`, mostrado como «Administrador de Instaladores». El usuario creará su cuenta desde Usuarios con su perfil superadmin; no se crea ninguna cuenta real desde este trabajo. Tiene una única pantalla operativa: Instalaciones, con programación, asignación/reasignación, equipos, corrección de datos del lugar, reprogramación/aplazamiento, excepciones GPS, evidencias, historial de cada instalación y métricas. No registra asistencia ni finaliza en nombre de un instalador. El cambio pertenece a `feature/instalaciones-local`; NO hacer push ni fusionar hacia main.

Se integró main4129769 HACIA la rama local antes de ampliar permisos, conservando bandejas agrupadas por OT, eliminación de abonos, memoria de páginas y correcciones administrativas. Main/origin/main permanecen en4129769. Las decisiones productivas59–64 y locales65–70 se conciliaron sin perder antecedentes. La nueva decisión71 documenta este perfil.

El rol está en contratos, selector de Usuarios, inicio/login y menú exclusivos. La capacidad administrativa se aplica sólo a Instalaciones mediante helper propio; `isAdmin` global continúa limitado a ADMINMASTER/ADMIN_GENERAL. El servidor deniega directorios, OT, borradores, producción, pagos, clientes, usuarios, reportes e historial general. La interfaz no descarga esos datos ni muestra «Abrir OT completa», y rechaza incluso OT con marca de visibilidad previa.

Se añade `server/migrations/016_installation_admin_role.sql` para ampliar el CHECK del rol, sin modificar015, usuarios existentes ni consecutivos. El lanzador local aplica las migraciones al reiniciarse. No ejecutar015/016 en Supabase hasta aprobar el módulo, ni cambiar cuentas productivas. Los únicos perfiles creados por las pruebas son ficticios en bases aisladas. Verificación final aprobada:215 pruebas frontend,357 servidor, ambos typechecks/builds y5 recorridos E2E API/PGlite. Incluyen alta del rol desde el formulario de Usuarios, cambio obligatorio de contraseña, inicio y menú exclusivos, programación/asignación, bloqueo de10 rutas de interfaz y endpoints administrativos, ausencia de descarga de datos generales, permisos de gestión y prohibición de suplantación. Regresiones aprobadas de equipos, flujo móvil del instalador, eliminación de abonos y bandejas agrupadas. Capturas1440/390px revisadas en `test-results/installation-manager-api` (ignorado por git).

Estado de entrega: commit LOCAL en `feature/instalaciones-local` (consultar git log), sin push. No se inició una base persistente ni se dejaron servidores de pruebas ejecutándose. Para probar: reiniciar API local para que aplique016 y, desde la cuenta Adminmaster, crear el usuario con perfil «Administrador de Instaladores». No usar ADMINMASTER como perfil de esa nueva cuenta: es la cuenta con la que el usuario administra los perfiles, no el permiso del nuevo gestor.

Archivos del rol: `server/src/{contracts.ts,installations/{router,service}.ts,orders/service.ts}`, migración016, `src/{App.tsx,components/AppShell.tsx,data/AppContext.tsx,domain/{types,utils}.ts,pages/{Login,Installations}.tsx}`, `server/tests/{access,installations}.test.ts`, `tests/{domain.test,installations-api.spec}.ts` y documentos. La integración incorpora los archivos ya entregados en main, sin volverlos a publicar. Contador productivo conservado62/35; este perfil y el módulo continúan pendientes de aceptación local, sin contar como entrega productiva.

**Instalaciones listo para pruebas manuales locales — 02/11.** Se integra main (`579d2ce`) en `feature/instalaciones-local` para conservar memoria de páginas y correcciones administrativas al retomar Instalaciones. Se guarda commit LOCAL; consultar git log para el hash. No hacer push de esta rama ni fusionarla hacia main. Las notas históricas siguientes conservan el contexto de ambos tramos. Contador comercial entregado:61 cambios/34 significativos; Instalaciones sigue pendiente de aceptación y no se cuenta como entrega productiva.

Integración del02/11: AppShell conserva `PageMemoryProvider`/`RememberedOutlet` con menú exclusivo de instalador. Los formularios de programación ya no se desmontan al reactivar la sección; el detalle conserva una versión base y detecta conflictos al volver. Las fotos abiertas regeneran sus URLs privadas al retomar. El responsable principal puede registrar salida antes del cierre. Administración corrige dirección, contacto e indicaciones con motivo auditado; ambos perfiles consultan productos, cantidades y materiales/medidas sin precios.

Correcciones de OT e instalación: agregar producción a una OT `PENDING_INSTALLATION` también la reabre a `IN_PRODUCTION`, conserva tareas ya completadas y aplaza la instalación existente. Se detienen todos los relojes activos, conservando sus minutos-persona. Retirar instalación requerida ya no bloquea Editar OT: aplaza el registro sin borrar historial; volver a marcarla permite reprogramar el mismo registro. Añadir instalación a una OT terminada cerrada reabre el cierre para que pueda programarse. Una instalación finalizada reabierta conserva su ciclo histórico y requiere nueva evidencia. Se mantiene la corrección de abonos y materiales de main.

El historial de Instalaciones muestra resultados, comprobaciones y excepciones GPS por evento y permite abrir fotos históricas privadas, incluso tras otra visita o reapertura. Las imágenes abiertas sobreviven a la navegación sin conservar URLs revocadas. Se corrigió la ruta del lanzador para que use realmente `server/.data/installations-local` tanto desde fuente como desde compilado. No se modificó la migración015 ni se ejecutó en Supabase; no se leyó ni limpió información productiva.

Verificación final: typechecks y builds de frontend/servidor aprobados; frontend204/204 y servidor340/340. Tras el último ajuste de reapertura se repitieron órdenes+instalaciones139/139. E2E API real/PGlite:11 casos aprobados en la ronda completa y un caso con selector demasiado específico corregido y aprobado al repetir (12 casos distintos,5 de Instalaciones y7 del software existente). E2E local de conservación de progreso4/4. Se actualizaron recorridos antiguos para seleccionar diseñador obligatorio y usar el nombre vigente de preparación técnica, sin relajar validaciones. Capturas y ausencia de desbordamiento comprobadas en320/390/1200/1440px; se revisaron visualmente escritorio y móvil. Resultados en `test-results/instalaciones-final-api`, `instalaciones-progreso-final` e `instalaciones-progreso-local` (ignorados por git).

Pendiente únicamente de validación local por el usuario antes de autorizar publicación: probar permisos GPS/cámara en dispositivo físico con HTTPS, confirmar criterios de trabajo con el cliente y revisar PostgreSQL/Supabase en una futura activación. Las pruebas actuales emulan coordenadas y usan PGlite, no prueban GPS físico ni despliegue remoto. No se deja un servidor persistente ejecutándose ni una cuenta nueva en producción. Para probar desde el computador: abrir las dos terminales de `docs/INSTALACIONES_LOCAL.md`; primera ejecución genera contraseña local en la terminal. Main y origin/main permanecen en579d2ce; sin push.

Archivos de este tramo: integración de main en `AppShell`, servicios de órdenes/producción y memoria de páginas; `server/src/{installations/{schemas,service},orders/service,cli/installations-local}.ts`, `src/{pages/Installations.tsx,data/installations.ts,domain/service.ts,pages/OrderForm.tsx}`, `server/tests/installations.test.ts`, `tests/{domain.test,api-e2e.spec,installations-api.spec}.ts` y documentos de continuidad. El módulo previo sigue completo en sus archivos y migración015; no se alteraron fuentes Downloads ni SQL históricos de limpieza.

### Antecedentes de Instalaciones
**PAUSA solicitada el29/10:** conservar este desarrollo exclusivamente en la rama local `feature/instalaciones-local`, sin push. El usuario pidió atender primero dos cambios de PRODUCCIÓN sobre main, separados de Instalaciones: conservar progreso al navegar entre secciones y edición administrativa integral de OT/materiales/pagos con recálculo de saldo y estadísticas. Antes de cambiar de rama se guarda un commit local de todo este módulo. No mezclar015, cuentas de instaladores ni sus pantallas en el push de esos dos cambios. La última prueba API registrada en `test-results/installations-agent-api/.last-run.json` está aprobada; quedan documentadas las validaciones exactas ya recogidas arriba. Para volver: `git switch feature/instalaciones-local`, leer esta sección y la guía local; integrar después los cambios productivos sin publicar el módulo todavía.

**Instalaciones — EN DESARROLLO LOCAL (28/10).** El usuario pidió expresamente NO subir a main ni desplegar hasta probar en local. Rama de trabajo: `feature/instalaciones-local`; `main` y `origin/main` permanecen en `712819a`. Se retomó lo iniciado el 26/10: nuevo rol INSTALADOR, endpoints/DTO privado, programación, asignación, GPS puntual, pausas, aplazamiento administrativo, foto privada, resultado/checklist, auditoría, versión e idempotencia; vistas React administración/instalador. La migración nueva `015_installations.sql` NO se ha ejecutado en Supabase y todavía se está ampliando: no copiarla aún a producción. Las fuentes Downloads siguen intactas.

Confirmado por el usuario: debe admitir uno o varios instaladores y equipos reutilizables. Backend/UI/pruebas ya incluyen miembros y responsable principal, registros individuales de llegada/pausa/salida y cierre coordinado. Cada instalador dispone de pestañas por su propio estado, independiente del avance de los compañeros. El usuario confirmó expresamente que **Administración puede autorizar excepción de ubicación con motivo obligatorio guardado en el historial**; no es una propuesta pendiente. Un fallo GPS puede ser permiso denegado, GPS apagado, falta de señal o timeout. No hay rastreo continuo ni supuesto funcionamiento offline. GPS de navegador es evidencia operativa, no prueba antimanipulación.

Integración raíz realizada: permisos cerrados en órdenes/producción para INSTALADOR, carga de sesión sin descargar clientes/órdenes comerciales, navegación/ruta exclusiva, CTA administrativo hacia Instalaciones y bloqueo total del cierre legado `install`. El editor de OT conserva correcciones, impide desmarcar instalación si ya existe una vinculada y reconcilia reapertura de producción con un nuevo ciclo sin borrar evidencia previa. Pendiente revisar todo con la ampliación de equipos. Archivos: `src/{App.tsx,components/AppShell.tsx,data/{api,AppContext}.tsx,domain/*,pages/{Login,Users,OrderDetail,Queues,Operation}.tsx}`, `server/src/{app,contracts,orders/service,work/service}.ts`, archivos nuevos de instalaciones y pruebas. Consultar `docs/INSTALACIONES_CONTRATO.md` para contrato en evolución.

Entorno de pruebas separado en preparación: `npm run api:installations` usa exclusivamente PGlite en `server/.data/installations-local`, sin leer `server/.env` ni abrir PostgreSQL; crea un Adminmaster local únicamente si la base está vacía y muestra su contraseña inicial una sola vez. `npm run dev:installations` abre puerto5175, fuerza API real contra127.0.0.1:3002 y no apunta al despliegue. No copia OT/clientes/usuarios productivos. Archivos: `server/src/cli/installations-local.ts`, `vite.installations.config.ts`, scripts npm y tsconfig. No iniciar este entorno persistente hasta estabilizar015 (checksum de migraciones); los tests usan bases efímeras.

Comprobaciones del29/10 hasta este punto: suite completa servidor312/312 y frontend196/196; después se añadieron prueba del entorno local y regresión de filtros personales, pendientes de nueva suite completa final. Backend dirigido19/19 y helpers22/22; builds frontend/servidor y typechecks aprobados antes de los últimos ajustes de evidencia. E2E API anterior3/3 aprobado39,2s; se prepara repetición final con filtros personales, excepción GPS y capturas1440/1200/390/320. Revisadas capturas: se corrigió botón Gestionar partido en escritorio y el ancho intermedio. No afirmar push ni despliegue. Mantener contador comercial previo59/32 mientras el nuevo módulo sigue sin entrega aceptada; es una ampliación funcional significativa independiente.

Los SQL históricos de reinicio quedan intactos. Se adaptó únicamente su prueba para comprobar que el de entrega03/10 aborta ante nuevas FK y hace rollback sin borrar datos ni reiniciar la numeración; no se amplía automáticamente una autorización de limpieza antigua. Guía de pruebas manuales, entorno y límites: `docs/INSTALACIONES_LOCAL.md`. No se han creado cuentas/OT en producción ni ejecutado limpiezas. Al terminar la verificación se puede hacer commit LOCAL de esta rama, nunca push por la instrucción vigente.
### Antecedentes productivos del04/11 y06/11

**Eliminar abono desde Corregir — 06/11.** ADMINMASTER y ADMIN_GENERAL disponen de una casilla «Eliminar abono» dentro de Corregir pago. Marcarla muestra el importe original, fecha, medio y saldo posterior; sólo confirmar con el botón elimina el registro. Oculta los campos de corrección, impide doble envío y conserva mensajes de error. El saldo y estado de pago, cartera y reportes se recalculan desde los pagos restantes; se conserva el estado productivo y el cierre administrativo de la OT. La trazabilidad se refresca inmediatamente con su nueva versión.

DELETE `/orders/:id/payments/:paymentId` valida sesión, rol, CSRF, pertenencia y versión. Deja auditoría con actor, fecha/hora y datos originales marcados sensibles. El reenvío del mismo borrado por su actor confirma el estado sin duplicar eventos; la solicitud original de un abono individual eliminado queda bloqueada para que no se recree. Si pertenece a multiabono, sólo se elimina esa asignación, sin redistribuir otros pagos. Un lote sin asignaciones conserva su referencia/request_key histórica para evitar recreación; su campo amount positivo se mantiene por la restricción histórica, pero no alimenta cartera/reportes y el replay devuelve suma vigente cero. Los lotes con pagos vigentes se concilian normalmente. No requiere SQL ni migración nueva; no se han borrado datos productivos desde este entorno.

Archivos: `src/components/PaymentCorrection.tsx`, `src/data/{api.ts,AppContext.tsx}`, `src/domain/service.ts`, `src/pages/OrderDetail.tsx`, `server/src/orders/{domain,router,service}.ts`, pruebas `tests/{domain.test,progress.spec,payments-api.spec}.ts`, `server/tests/orders.test.ts`, configuración E2E y documentos. Verificación aprobada:182 pruebas frontend,323 servidor, ambos builds/typechecks;4 recorridos API/PGlite (eliminación con confirmación, cartera/reportes/historial/cierre, multiabono vacío/reenvíos y regresiones de corrección/reportes) y2 locales (corrección y eliminación desde modal). Captura móvil320px revisada; resultados ignorados por git en `test-results/payment-deletion-{api,local}`.

Se entrega únicamente este cambio por commit/push a main (consultar git log); el despliegue posterior no se ha verificado. Instalaciones permanece sólo local en `feature/instalaciones-local` (`332e20d`) y015 fuera de producción. Se considera1 cambio significativo nuevo por habilitar eliminación financiera con auditoría y conciliación: acumulado62 cambios/35 significativos; Instalaciones sigue excluido mientras no se acepte como entrega.

**Corrección de bandejas por OT — 04/11.** El usuario reportó dos tarjetas OT#0110 con productos distintos y confirmó agruparlos bajo una sola tarjeta. El diagnóstico de código mostró una venta principal única y una tarjeta por actividad; no se consultó ni limpió el registro productivo de esa OT. Se prepara exclusivamente esta corrección en main, manteniendo Instalaciones sólo local en `feature/instalaciones-local` (`332e20d`), sin fusionar esa rama ni la migración015.

Nuevo GET `/work/queue` devuelve grupos de OT con todos los productos autorizados del área. Primero pagina identidades de OT y luego recupera sus actividades completas, sin dividir una orden con muchos productos entre páginas. Total y paginación cuentan OT únicas. El estado general del área es Terminada únicamente cuando todas sus actividades están completas; el progreso parcial se muestra En proceso. Diseño continúa viendo sólo sus trabajos asignados; el estado resumido del área no expone descripciones de otros diseñadores. Se conserva `/work/activities` para sus consumidores actuales.

Diseño, Impresión y Taller muestran una tarjeta por OT, secciones por producto con responsable/materiales/estado y controles individuales, más un único enlace Ver OT. No se alteran productos almacenados, ventas, pagos, recorridos, numeración ni reglas de finalización. No requiere migración SQL. Archivos: `server/src/work/{schemas,router,service}.ts`, `server/tests/work.test.ts`, `src/{data/api.ts,domain/types.ts,pages/{Queues.tsx,operations.css}}`, `tests/queues-api.spec.ts` y configuración E2E.

Verificación aprobada: frontend173/173 y servidor313/313, ambos builds/typechecks; cuatro recorridos E2E API/PGlite (agrupación con controles de las tres áreas, OT con13 productos y paginación real, correcciones administrativas y reportes financieros). Se comprobó estado parcial y final, materiales/recepción en Taller, observaciones, permisos sin importes y un único enlace a la OT completa. Sin desbordamiento en320/390/768/1440px; capturas de escritorio/móvil revisadas en `test-results/ot-queue-grouping` (ignorado por git). Publicación por commit/push exclusivo a main; consultar git log. No se afirma despliegue posterior de Vercel comprobado.

Esta corrección de representación/paginación no se cuenta como ampliación comercial ni cambio significativo adicional. Se conserva el contador de entregas61/34; Instalaciones sigue pendiente de aceptación local. Al retomar ese módulo, integrar este main HACIA su rama local y conciliar las decisiones del documento; nunca publicar Instalaciones como parte de este arreglo.

**Entrega de producción del29/10 — implementada y verificada.** El usuario pidió pausar Instalaciones y publicar por separado dos cambios: conservar progreso de cada sección al navegar y edición administrativa integral (materiales, productos, abonos) sin bloqueos por etapas, con recálculo de saldo/estadísticas y auditoría. Instalaciones se conserva sólo local en `feature/instalaciones-local`, commit `ffe9a06`; NO fusionar esa rama ni su migración015 en este push. Esta rama main parte de `712819a`, igual a origin/main al comenzar. El usuario confirmó **impedir pagos por encima del total**: se conserva esa validación y no se borran/compensan otros pagos automáticamente. No requiere SQL ni migración nueva.

Implementación: `PageMemoryProvider`/`RememberedOutlet` usa Activity de React para conservar formularios, ventanas, filtros y contexto de URL por sección durante la sesión. Suspende efectos ocultos y separa memoria por cuenta/rol. No persiste estos formularios en disco ni sobrevive a recarga; los borradores de OT continúan con su guardado propio. Guardar una OT, cancelar una edición o eliminar un borrador descarta su copia de pantalla. Se evitan nuevas cargas de productos/borradores que sobrescriban los campos al volver. El menú también conserva página/filtros del historial, sustituyendo la regla anterior de entrada limpia.

Administración corrige productos, áreas, diseñador, tipo de impresión, precios, retenciones y materiales/medidas sin bloqueos por producción/consumo/instalación/cierre. La reconciliación conserva IDs y avance de las actividades retenidas, permite agregar/retirar productos y áreas, y reabre producción/cierre si se agrega trabajo a una OT finalizada. El material consumido conserva la fecha original y sustituye su contribución al reporte (Panaflex8→0 y V.Impresión0→8, no16). Corte Láser finalizado admite corregir minutos desde Editar OT, recompone el cargo y preserva su actividad. Las validaciones de datos y permisos siguen vigentes. No se habilita eliminar/renumerar OT.

El nuevo PATCH `/orders/:id/payments/:paymentId` y botón Corregir en pagos permiten ajustar fecha, importe y medio de un abono existente, incluso en una OT cerrada. Saldo/reportes se recalculan; se concilia el total de su lote multiabono sin redistribuirlo. Se mantiene el creador original y la auditoría de quien corrige, con antes/después financiero filtrado por rol. Se impiden sobrepagos, versiones obsoletas y pagos de otra OT; reenvío idéntico no duplica correcciones. La versión de los editores se captura al abrir para no sobreescribir cambios concurrentes.

Archivos: `src/components/{PageMemory,PaymentCorrection,AppShell}.tsx`, `src/pages/{NewOrderEditor,OrderForm,OrderDetail,Orders}.tsx`, `src/data/{api.ts,AppContext.tsx}`, `src/domain/service.ts`, `server/src/{orders/{domain,router,service},work/{schemas,service}}.ts`, pruebas `tests/{progress,frontend,api-e2e}.spec.ts`, `server/tests/{orders,work}.test.ts`, configuración E2E y documentos. Guía para retomar el módulo pausado: `docs/CONTINUIDAD_INSTALACIONES_LOCAL.md`.

Verificación final: typecheck y builds frontend/servidor aprobados; frontend173/173 y suite servidor309/309 aprobadas. E2E API real/PGlite2/2 (correcciones en OT cerrada y finanzas); E2E local33 casos aprobados en el recorrido completo, dos pruebas con selectores antiguos corregidas y aprobadas al repetir, y nuevo caso de borrador eliminado aprobado (36 casos distintos). Incluye320/390/768/1024/1440px y seguridad de roles. No hay SQL que aplicar. Se entrega por commit/push exclusivo de estos cambios a main; verificar hash en git log. No se ha accedido a datos productivos ni ejecutado limpiezas, y no se afirma despliegue posterior de Vercel comprobado.

Confirmación final del 21/10: **Total FACT se muestra neto (base + IVA − retenciones) y Ventas totales es exactamente Total REM + Total FACT**, sin otra resta. La vista local calcula `factNet` a partir de las FACT del período y suma las dos partes; la remota deriva `factNet` en céntimos de los campos existentes `factGross − retentions`, conservando `salesNet` canónico del servidor. El descuento no depende de abonos ni certificados recibidos. El cuadro de retenciones pendientes queda independiente. Se mantienen período, filtros, carteras, Total IVA, pagos y ausencia de descripciones. No cambia SQL, contrato API ni cobros almacenados; no requiere migración. Sustituye únicamente la presentación bruta de FACT de los tramos anteriores. Archivos: `src/pages/Reports.tsx`, pruebas financieras/E2E y documentos. Sigue el contador 59/32: aclaración de las métricas ya entregadas.

Última confirmación del 21/10: **Total REM ya muestra ventas REM completas del período sin restar abonos**, incluidas las pagadas, y no saldo pendiente. El cuadro usa `remBase` en el adaptador local o la diferencia en céntimos `totals.base − totals.factBase` en API, sin cambiar consultas/contrato del servidor. Se retiró de ese cuadro el desplegable de deuda y se conservó la ausencia de descripción inferior. Las carteras REM siguen mostrando deuda acumulada tras pagos. Se revisó además Ventas totales: su fórmula sigue siendo `Total REM + Total FACT − retenciones del período`; no debe igualarse al bruto REM + FACT ni a saldos de cartera. Se añadió conciliación explícita con céntimos y un ejemplo sintético que reproduce la diferencia reportada sin afirmar acceso a datos productivos. Archivos: `src/pages/Reports.tsx`, `tests/{analytics.test,finance.spec,api-e2e.spec}.ts`, `server/tests/reports_finance.test.ts` y documentación. No requiere SQL. Cierra la aclaración pendiente, sin incrementar el contador comercial (59 cambios, 32 significativos).

Tramo anterior del 21/10: Ventas totales reemplaza Ventas · valor base y muestra `salesNet = base + IVA − retenciones` del período, conforme al mensaje más reciente del usuario. Pagos recibidos exige que creación de OT y fecha de pago pertenezcan ambas al período (también en categorías/serie temporal); los pagos de OT anteriores siguen almacenados y descontando cartera. Se restauran Cartera al corte con IVA (`balanceWithIva + pendingRetentions`) y sin IVA (`balanceWithoutIva + pendingRetentions`), ambas acumuladas y con desglose coincidente por OT. La columna de cartera por categoría usa la versión con IVA. Se quitaron las descripciones inferiores de todos los cuadros de Reportes salvo el conteo de órdenes de ventas. Total FACT continúa bruto por período, sin retenciones. No se cambian cobros históricos, OT ni pagos; no requiere SQL. La aclaración sobre Total REM, pendiente en ese momento, ya quedó resuelta en el tramo más reciente descrito arriba. Archivos: `src/pages/{Reports.tsx,analytics.css}`, `src/domain/receivables.ts`, `src/data/api.ts`, `server/src/reports/{schemas,service}.ts`, pruebas financieras/E2E y documentación.

Corrección más reciente del 21/10: **TOTAL FACT respeta inicio y fin del período seleccionado**, no acumula meses anteriores. Se usa el agregado existente `factGross` del servidor y el equivalente local filtrado por período. El texto del cuadro muestra ambas fechas; el mes inicial sigue siendo el mes actual. Conserva base + IVA, incluye pagadas e ignora abonos/retenciones. Se añadió regresión local/servidor/navegador con FACT antes, dentro y después del período y cambios de mes/rango. `factGrossAtCutoff` se mantiene en el contrato API solo por compatibilidad, pero ya no se calcula en el adaptador local ni se consume en la vista. No se modificaron cartera, REM, OT ni pagos. No requiere SQL; es corrección propia y no incrementa el contador comercial (55 cambios, 32 significativos).

Último ajuste del 21/10: **Cartera al corte** es ahora un solo cuadro en Reportes y sustituye los cuadros con IVA y sin IVA. Su importe es `balanceWithoutIva + pendingRetentions`: saldo sin IVA después de abonos más RETEFUENTE/RETE IVA/ICA pendientes de certificado. Se usa una contribución canónica `portfolioAtCutoff` por OT en servidor y adaptador local, también para el desplegable paginado y la tabla por categoría. Incluye OT pagadas que todavía tengan certificados pendientes; recibir uno reduce este indicador sin modificar pagos. Se conservan componentes y reglas NEW/LEGACY, importes fiscales de OT, Total IVA, Total FACT y pantalla Cartera. El cambio es solo de Reportes, no elimina IVA de las facturas ni convierte certificados en efectivo. No requiere SQL. Archivos: `src/pages/{Reports.tsx,analytics.css}`, `src/domain/receivables.ts`, `src/data/api.ts`, `server/src/reports/{schemas,service}.ts`, pruebas financieras/E2E y documentos de continuidad.

Histórico del 21/10, sustituido en su criterio de fechas por la corrección anterior: **TOTAL FACT en Reportes** sumaba el valor completo con IVA de todas las OT FACT hasta el corte, incluidas las pagadas, sin afectar el importe con abonos ni retenciones. Se añadió `totals.factGrossAtCutoff` en el servidor y su equivalente local, manteniendo separados el bruto del período y la cartera real. Se retiró únicamente de este cuadro el desplegable de deuda, porque ya no representa un saldo pendiente. TOTAL IVA mantiene su criterio del período. No se modificaron la pantalla Cartera, las OT, pagos ni retenciones guardados; no requiere SQL. Archivos: `src/pages/Reports.tsx`, `src/data/api.ts`, `server/src/reports/service.ts`, pruebas financieras locales/API/E2E y documentos de continuidad.

El 21/10/2026 se reorganizó Reportes en ocho cuadros principales con los nombres solicitados. TOTAL IVA muestra el IVA original de las FACT del período, independiente de abonos/retenciones; el reemplazo de IVA pendiente muestra la suma actual de retenciones pendientes de certificado. Las dos carteras se presentan juntas. Cada cuadro de cobro (cinco principales y tres individuales de retenciones) despliega sus OT positivas por número descendente, con cliente, descripción, importe, paginación y enlace. Se añadió consulta de detalle protegida y se unificaron filtros de categoría/documento con certificados; marcar un certificado actualiza también el total superior. El gráfico remoto usa agregados del servidor y los cuadros evitan sustituir la carga/error remoto por totales parciales locales. No se modificaron reglas de cobro, datos productivos ni la pantalla Cartera; no requiere SQL.

Archivos de este tramo: `src/pages/Reports.tsx`, `src/components/ReceivableKpi.tsx`, `src/components/ui.tsx`, `src/domain/receivables.ts`, `src/data/api.ts`, `src/pages/analytics.css`, `server/src/reports/{router,schemas,service}.ts`, `server/tests/reports_finance.test.ts`, `tests/{analytics.test,finance.spec,api-e2e.spec}.ts` y documentación de continuidad.

El 20/10/2026 se añadieron los cuadros **Total cartera REM** y **Total cartera FACT** en Reportes y Cartera para ADMINMASTER y ADMIN_GENERAL. Se usa el saldo pendiente al corte, descontando los abonos y conservando IVA/retenciones de FACT; se respetan filtros y órdenes de períodos anteriores. El servidor calcula los totales sin depender de la página consultada. No requiere SQL ni migraciones. Archivos de este tramo: `src/pages/Reports.tsx`, `src/pages/Portfolio.tsx`, `src/data/api.ts`, `server/src/reports/service.ts`, `tests/analytics.test.ts`, `tests/finance.spec.ts` y `server/tests/reports_finance.test.ts`.

El tramo de Corte Láser y borradores quedó publicado anteriormente en `main` mediante el commit `97472bf`. El usuario confirmó que `server/migrations/008_laser_drafts.sql` fue ejecutada en Supabase. El commit `d31d776` contiene la búsqueda por descripción y los controles de sesión.

El tramo del selector desplegable de clientes y la restauración del historial quedó implementado, verificado, versionado y enviado a `origin/main` el 30/09/2026.

El 01/10/2026 quedó implementada, verificada, versionada y enviada a `origin/main` la identificación del creador de la OT para Impresión y Taller. La lista operativa del servidor entrega exclusivamente el nombre y el rol del creador, sin abrir acceso al directorio de usuarios, correos ni datos administrativos. El detalle conserva esa identificación después de actualizar o avanzar una orden. No requiere SQL ni migración. El despliegue productivo posterior al `push` no se ha comprobado desde este entorno.

El 03/10/2026 el usuario confirmó que `server/migrations/009_printing_handoff.sql` fue ejecutada en Supabase. El registro obligatorio de quién recibe en Taller al finalizar Impresión quedó implementado, verificado, versionado en `eea5e25` y enviado a `origin/main`. Cubre actividades por producto, Corte Láser y OT heredadas. El despliegue productivo posterior al `push` no se ha comprobado desde este entorno.

El 03/10/2026 se preparó `server/maintenance/borrar_todos_los_datos_para_entrega_2026-10-03.sql` para dejar en cero todos los datos comerciales y operativos antes del inicio real. La consulta elimina clientes, OT, pagos, multiabonos, productos, materiales, actividades, eventos y borradores; conserva usuarios, sesiones, bloqueos e historial de migraciones, y deja la siguiente OT en 1. Es una utilidad manual, no una migración, y no se ejecutó desde este entorno.

El usuario ejecutó la limpieza total en Supabase y mostró los nueve contadores comerciales en cero, con 7 usuarios y 3 sesiones conservadas. El 05/10/2026 se corrigió la edición FACT → REM: el formulario y el adaptador API envían las tres retenciones en cero, y el servidor limpia también los certificados relacionados. La corrección quedó verificada localmente y enviada a `origin/main`; no requiere migración SQL.

El 05/10/2026 se estableció que toda OT con Impresión normal debe incluir al menos un material desde su creación o edición, incluso cuando también tenga actividad de Diseño. La interfaz informa la obligación y bloquea el guardado; el servidor aplica la misma regla ante llamadas directas. Corte Láser continúa sin materiales. El cambio quedó verificado y enviado a `origin/main`; no requiere migración SQL.

El 11/10/2026 quedó implementada la edición manual de retenciones en la interfaz de creación, pero esta regla fue reemplazada el 14/10/2026 por instrucción del usuario: toda FACT nueva calcula retenciones automáticamente, y solo Administración las puede cambiar después mediante Editar OT. No requiere migración.

El 14/10/2026 se retiró la captura manual de retenciones al crear y se impuso el cálculo automático en servidor y adaptador local, incluso si una solicitud de creación incluye importes. Los borradores ya no restauran el tipo de documento; se reabren como REM con aviso para confirmar o seleccionar FACT. La edición de OT permanece reservada a ADMINMASTER y ADMIN_GENERAL, con controles de ruta, interfaz y servidor. Sin migración SQL. Verificación: `npm run typecheck`, `npm --prefix server run typecheck`, `npm test` (154 pruebas), `npm --prefix server test` (274 pruebas), `npm run build`, `npm --prefix server run build`, dos pruebas e2e dirigidas y `git diff --check`, todo aprobado. Las pruebas Playwright usaron el Chromium 1217 ya disponible localmente.

El 14/10/2026 se amplió a ADMINMASTER y ADMIN_GENERAL la edición de OT `COMPLETED` e `INSTALLED` sin cierre administrativo. Se preserva el trabajo terminado; las áreas omitidas agregadas reabren la OT en producción, y continúan bloqueadas la retirada de áreas, la alteración de responsables/tipos ya ejecutados, los materiales consumidos y las OT con cierre administrativo. Sin migración SQL. Verificado localmente.

El 14/10/2026 se implementó un indicador FACTURADO en la lista administrativa, con X para FACT sin facturar y chulo interactivo que revela la referencia, además del campo FACTURADO en Editar OT FACT tanto en el editor compuesto como en el editor legado. La migración es `013_facturation_reference.sql`. No se puede ingresar al crear ni aparece para REM. Verificado: 158 pruebas frontend, 275 pruebas servidor, ambos typecheck/builds, E2E del flujo compuesto y legado, y `git diff --check`. Sin evidencia de ejecución en Supabase: aplicar la migración manualmente antes de desplegar el backend.

El 14/10/2026, ante el reporte de que Administración no veía Editar OT #003, se centralizó la autorización de edición para que ADMINMASTER y ADMIN_GENERAL utilicen la misma regla de rol, estado y cierre administrativo tanto en el detalle como al abrir el editor. Prueba E2E con ADMIN_GENERAL: OT #003 muestra el botón y abre la edición; también se conserva la cobertura de OT terminadas, instaladas y cerradas. `npm run typecheck`, `npm test` (158), E2E dirigido (1/1) y `git diff --check` aprobados. La validación usa el adaptador local; no confirma estado de la cuenta ni despliegue productivo.

El 14/10/2026, por instrucción expresa del usuario, se amplió Editar OT a todos los estados, incluidos actividades en producción e instalación y órdenes cerradas administrativamente. Las ediciones conservan el estado y las actividades existentes; los materiales se pueden corregir mientras la actividad de Impresión siga pendiente y no se hayan consumido, y quedan bloqueados cuando Impresión inicia o se consume material. No se pueden quitar actividades/productos ni cambiar responsables o tipo de impresión ya existentes. Se conserva la reapertura de OT terminadas no cerradas al agregar áreas faltantes; una OT cerrada admite correcciones, pero no reabrir su recorrido. Verificación: `npm test` (158), `npm --prefix server test` (276), typechecks y builds de frontend/servidor, E2E de Administración editando durante producción y una OT cerrada (1/1), y `git diff --check`, todo aprobado. No requiere migración SQL.

El 14/10/2026 se corrigió la ruta de edición de OT compuestas en `IN_PRODUCTION`: se usa la actualización que conserva actividades y materiales en vez de intentar reemplazar productos, lo que causaba el error “No se pueden cambiar los productos cuando una etapa posterior a Diseño ya comenzó o se consumió material”. Administración puede corregir los datos de productos existentes; no puede agregar/eliminar productos o actividades nuevas tras iniciar producción ni alterar materiales una vez iniciada Impresión o consumidos. Verificación: `server/tests/work.test.ts` (13/13), `npm --prefix server test` (277), typecheck, build y `git diff --check` aprobados. Sin migración SQL.

El 15/10/2026 se habilitó a ADMINMASTER y ADMIN_GENERAL para eliminar clientes sin órdenes, tanto desde el directorio como desde la ficha. El servidor impide eliminar fichas con historial para conservar cartera, reportes y trazabilidad; Diseño no recibe permiso de eliminación. La edición administrativa ya existía y se conserva. No requiere migración SQL.

El reporte de la OT #0036 se reprodujo y corrigió: la preparación técnica de Diseño intentaba inferir la necesidad de materiales buscando la actividad posterior de Impresión en una respuesta operativa, por lo que podía ocultar el editor. El servidor ahora entrega un indicador explícito `requiresPrintMaterials` y el diseñador asignado puede abrir “Completar información técnica” desde su bandeja o desde el detalle de la OT antes de finalizar Diseño. Verificación completa: frontend 158/158, servidor 277/277, ambos typecheck y builds, además de `git diff --check`. No requiere migración SQL.

El 17/10/2026 se implementó el rol `APOYO_COMERCIAL` (“Apoyo Comercial”). Su única pantalla funcional es Nueva OT: puede consultar el selector de clientes, registrar clientes dentro del formulario, obtener nombres de diseñadores activos, asignarlos, guardar un borrador y crear la orden. El servidor rechaza consulta/edición de OT, fichas e historial de clientes, pagos, acciones productivas y módulos administrativos. La migración pendiente `014_commercial_support_role.sql` amplía el control de roles de `users`; debe ejecutarse en Supabase antes de publicar el código. Verificación local: frontend 162/162, servidor 281/281, ambos typecheck y builds aprobados.

## Funcionalidades terminadas en este tramo

- Total REM es el valor completo de REM del período; Total FACT ya incluye IVA menos retenciones del período. Su suma directa coincide con Ventas totales, sin descontar abonos ni volver a restar retenciones. La deuda pendiente permanece en cartera.
- Reportes muestra Ventas totales con IVA menos retenciones, Pagos recibidos de OT y pagos del período y dos carteras acumuladas con/sin IVA, ambas con retenciones pendientes y desglose por OT. Solo ventas conserva descripción inferior.
- Total FACT en Reportes muestra base + IVA − retenciones de las FACT del período seleccionado, respetando ambas fechas y sin descontar abonos; los saldos de cartera y las reglas de cobro permanecen intactos.
- Reportes resume sus cuadros principales; Total IVA conserva únicamente el IVA original de las FACT seleccionadas y Retenciones totales pendientes por cobrar suma los certificados pendientes de RETEFUENTE, RETE IVA e ICA.
- Los cuadros de cobro despliegan sus OT por número descendente con importe y enlace; se incluyen únicamente las que aportan saldo a ese concepto, incluso FACT pagadas con retenciones pendientes de certificado.
- Categoría/documento/corte coinciden entre cuadros, listas y certificados. El registro de certificados refresca los totales sin alterar el IVA facturado ni el saldo en efectivo.
- Total cartera REM y Total cartera FACT disponibles en Cartera para ambos perfiles administrativos; en Reportes Total REM y Total FACT muestran ventas completas del período, no deuda.
- Adminmaster puede crear cuentas con el nuevo perfil Apoyo Comercial.
- Apoyo Comercial entra directamente a Nueva OT y no recibe otros módulos ni buscador global de órdenes.
- Puede buscar clientes existentes y crear clientes nuevos dentro del formulario, sin abrir el directorio o sus fichas.
- Puede seleccionar y asignar un diseñador activo, sin consultar métricas de carga del área.
- Puede crear OT y mantener su único borrador, pero no consultar, editar ni operar la orden una vez guardada.
- ADMINMASTER y ADMIN_GENERAL pueden editar clientes y eliminar los que no tengan órdenes registradas.
- Si el cliente tiene al menos una OT, su eliminación se rechaza para preservar toda la información relacionada.
- Diseño puede completar descripción y materiales de Impresión normal desde su bandeja o al abrir el detalle de la OT asignada.
- La obligación de materiales se detecta mediante un indicador explícito del servidor, corrigiendo el bloqueo reportado en la OT #0036.
- Al crear una FACT, el formulario no permite ingresar retenciones; siempre se calculan automáticamente, también ante una solicitud directa al servidor.
- Solo ADMINMASTER y ADMIN_GENERAL pueden acceder a Editar OT; el servidor también rechaza modificaciones realizadas desde Diseño.
- Ambos perfiles administrativos pueden abrir y corregir OT en cualquier estado, incluso durante producción, instaladas y cerradas administrativamente.
- La edición conserva etapas existentes; el recorrido de una OT cerrada no se reabre. Administración puede corregir datos de los productos existentes durante producción, sin agregar/eliminar productos o nuevas actividades tras iniciar el recorrido ni modificar materiales de Impresión iniciada o consumidos.
- Las OT FACT incluyen en la lista administrativa el estado FACTURADO; el chulo permite revelar la referencia escrita y una X indica que falta.
- La referencia (por ejemplo `FE#2394`) se gestiona desde Editar OT FACT. La casilla no aparece durante creación, para REM ni para perfiles ajenos a Administración.
- Para FACT especiales, Administración ajusta las retenciones después de crear la OT desde Editar OT en cualquier estado.
- Al recuperar un borrador de Nueva OT, el tipo vuelve a REM para evitar que un FACT antiguo se seleccione silenciosamente; la pantalla solicita confirmar o escoger el documento correcto.
- Impresión debe escribir quién recibe el trabajo en Taller antes de finalizar su actividad.
- Un intento vacío o compuesto solo por espacios se rechaza con `Por favor, digitar quien recibe en taller.`.
- El servidor exige el dato incluso ante llamadas directas y lo normaliza eliminando espacios al inicio y al final.
- El nombre queda guardado en la actividad correspondiente y se puede consultar después desde el detalle y desde Taller.
- El flujo también cubre OT antiguas que todavía utilizan la etapa general de Impresión.
- Al abrir una OT, los perfiles de Impresión y Taller ven quién la registró y el rol de esa persona.
- La identidad operativa se limita a nombre y rol; no se exponen correo, estado de cuenta, teléfono, NIT ni datos financieros.
- La referencia al creador se conserva en pantalla después de editar, registrar una acción o cambiar la etapa de la OT.
- El historial de órdenes busca por número de OT, cliente y descripción del trabajo.
- La búsqueda por descripción no distingue mayúsculas ni tildes; una consulta como `TALONARIOS` devuelve todas las OT visibles que contengan ese texto.
- La primera carga después de iniciar o restaurar una sesión se utiliza como línea base silenciosa: las OT históricas ya existentes no generan avisos repetidos.
- Los avisos de llegada continúan funcionando después de la línea base cuando una OT nueva o un cambio real de etapa llega a Administración, Impresión o Taller.
- El enlace textual de cambio de contraseña fue reemplazado por un botón naranja con icono de llave y borde oscuro.
- El botón de cerrar sesión quedó junto al de contraseña, con el mismo tratamiento visual.
- La pantalla de cambio permite mostrar u ocultar únicamente la contraseña actual que el usuario está escribiendo. La contraseña almacenada nunca se recupera ni se muestra porque el servidor conserva solo su hash Argon2id.
- Se conservó el flujo seguro existente: contraseña actual obligatoria, nueva contraseña de 12 a 128 caracteres, confirmación, rotación de sesión y revocación de las sesiones anteriores.
- En Nueva OT, el campo de cliente ahora es un buscador desplegable único: filtra en vivo por nombre, identificación o celular y permite seleccionar una coincidencia con clic o teclado.
- Al comenzar una búsqueda nueva se elimina la selección anterior para impedir que una OT se guarde accidentalmente con otro cliente.
- `Consultar clientes` y `Nuevo cliente` son botones diferenciados y ordenados; el desplegable se mantiene contenido en pantallas móviles.
- La página y todos los filtros del historial se representan en la URL. Al abrir una OT y usar Atrás del navegador se recupera la misma página y contexto.
- Entrar de nuevo a Órdenes desde el menú utiliza `/orders` sin parámetros y comienza limpiamente en la página 1.

## Archivos principales

- `src/pages/Orders.tsx`
- `src/pages/OrderDetail.tsx`
- `src/domain/utils.ts` (autorización compartida para editar OT)
- `src/pages/OrderForm.tsx`
- `src/pages/Orders.tsx`
- `src/pages/Queues.tsx`
- `src/pages/Clients.tsx`
- `src/data/AppContext.tsx`
- `src/data/api.ts`
- `src/data/orderDraft.ts`
- `src/data/api.ts`
- `src/domain/types.ts`
- `src/domain/service.ts`
- `src/data/orderNotifications.ts`
- `src/components/AppShell.tsx`
- `src/pages/ChangePassword.tsx`
- `src/pages/NewOrderEditor.tsx`
- `src/pages/orders.css`
- `server/migrations/013_facturation_reference.sql`
- `server/migrations/014_commercial_support_role.sql`
- `server/src/clients/service.ts`
- `server/src/work/service.ts`
- `src/styles.css`
- `tests/order-notifications.test.ts`
- `tests/domain.test.ts`
- `tests/frontend.spec.ts` (incluye ADMIN_GENERAL editando la OT #003, cerradas/terminadas/instaladas, creación FACT y FACTURADO en ambos editores)
- `tests/api-e2e.spec.ts`
- `server/src/orders/domain.ts`
- `server/src/orders/service.ts`
- `server/src/work/router.ts`
- `server/src/work/schemas.ts`
- `server/src/work/service.ts`
- `server/migrations/009_printing_handoff.sql`
- `server/migrations/010_audit_history.sql`
- `server/migrations/011_order_deletion_workshop_notes.sql`
- `server/migrations/012_disable_order_deletion.sql`
- `server/src/history/router.ts`
- `server/src/history/service.ts`
- `server/maintenance/borrar_todos_los_datos_para_entrega_2026-10-03.sql`
- `server/tests/cleanup-test-data.test.ts`
- `server/tests/orders.test.ts`
- `server/tests/work.test.ts`
- `server/tests/laser_drafts.test.ts`
- `server/tests/history.test.ts`

## Verificación local

- Confirmación de FACT neto del 21/10: frontend 173/173, pruebas financieras dirigidas del servidor 16/16, build frontend con TypeScript y `git diff --check` aprobados. Total FACT descuenta retenciones almacenadas una sola vez; la suma directa REM + FACT neto coincide con `salesNet`, incluyendo cifras grandes y céntimos. No se modifica código SQL ni contratos.
- FACT neto: E2E local 8/8 y API real/PGlite 1/1 aprobados (tras adaptar el selector de certificado a su confirmación asíncrona). Cubren perfiles administrativos, mes/rangos/filtros, móvil 320 px y recepción de certificado más abono posterior sin modificar FACT neto ni ventas; cartera y pagos se actualizan independientemente. Sin acceso a producción ni comprobación del despliegue posterior.
- Total REM del período y revisión de conciliación del 21/10: frontend 173/173, pruebas financieras dirigidas del servidor 16/16, build frontend con TypeScript y `git diff --check` aprobados. Se prueban REM pagadas/parciales, meses anteriores y posteriores, límites inclusivos de Bogotá, filtros, independencia de abonos y diferencia respecto a cartera. Se verifica `REM + FACT − retenciones del período = salesNet`, también con cifras de millones y céntimos en un ejemplo sintético.
- Total REM: E2E local 8/8 y API real/PGlite 1/1 (repetida 1/1 tras añadir identidad de conciliación) aprobados. La API usa agregados canónicos aun con caché local vacía; no hay desplegable de deuda ni meta en REM, y las carteras se mantienen tras cambiar de período. Captura móvil revisada. No se consultó producción ni se confirmó despliegue posterior.
- Últimas reglas de ventas/pagos/carteras del 21/10: frontend 171/171, backend 292/292 (15 financieras dirigidas), typecheck y builds frontend/servidor y `git diff --check` aprobados. Comprobadas ventas netas NEW/LEGACY sin efecto de abonos/certificados, pagos con doble condición de período, conservación de cartera histórica y conciliación de ambos desgloses.
- E2E de últimas reglas: local 7/7 tras acotar un selector de prueba a su cuadro, API real/PGlite 1/1. Se verifican metadatos solo en ventas, filtros, ambas carteras, certificados, pago actual de OT de mes anterior excluido de Pagos recibidos pero aplicado a deuda y móvil 320 px sin desbordamiento. Sin consultas a producción ni confirmación del despliegue posterior.
- Corrección del período de TOTAL FACT del 21/10: frontend 170/170, pruebas financieras del servidor 14/14, ambos builds TypeScript y `git diff --check` aprobados. El servidor ya ofrecía el bruto por período correcto; se corrigió qué agregado consume el cuadro, sin alterar consultas ni datos del servidor.
- Corrección del período de TOTAL FACT: E2E local 7/7 y E2E API real/PGlite 1/1 aprobados. Se prueban mes actual predeterminado, FACT anteriores/dentro/posteriores, meses previo/siguiente, rango de fechas y meses, límites inclusivos de Bogotá, pagadas/retenciones, filtros y coincidencia con IVA/desglose/serie temporal. Sin acceso a producción ni confirmación del despliegue posterior al push.
- Unificación de Cartera al corte del 21/10: frontend 170/170, backend 290/290 (13 pruebas financieras dirigidas), builds frontend/servidor con TypeScript y `git diff --check` aprobados. Se verifican fórmula uniforme NEW/LEGACY, redondeo, corte/filtros, IVA residual excluido, OT pagadas con certificados pendientes, categorías y suma exacta del desglose.
- Unificación de Cartera al corte: E2E local 6/6 tras acotar un selector de prueba ambiguo y E2E API real/PGlite 1/1; ambos administradores, cuadro único, importe $178.000 y reducción a $172.000 al recibir certificado, filtro REM/FACT, enlaces por número descendente, datos remotos sin depender de caché local y móvil 320 px aprobados. Capturas desktop/móvil revisadas. No se accedió a PostgreSQL productivo ni se comprobó despliegue posterior.
- Ajuste posterior de Total FACT del 21/10: frontend 169/169, backend completo 289/289 y pruebas financieras dirigidas del servidor 12/12; ambos builds (con TypeScript) y `git diff --check` aprobados. Los casos comprueban FACT históricas/pagadas, independencia de abonos y retenciones, separación del bruto del período, filtros y corte.
- Ajuste posterior de Total FACT: E2E financiero local 6/6 y E2E con API real/PGlite aislado 1/1. Ambos perfiles administrativos ven el bruto completo en Reportes, mientras Cartera conserva la deuda real. Se comprueban ceros al filtrar REM, ausencia de desplegable de deuda en Total FACT, certificados sin efecto en IVA/cartera y móvil 320 px; captura revisada. No se accedió a producción.
- Tramo 21/10: frontend 168/168 y backend 288/288; pruebas financieras dirigidas 11/11. Ambos typecheck y builds aprobados. Se verifican IVA de 2 FACT × $150.000 = $57.000, conciliación de cada detalle con su cuadro, certificados parciales/recibidos, reglas NEW/LEGACY, corte, filtros y 53 OT paginadas por número descendente.
- Tramo 21/10: seis casos E2E financieros locales aprobados (cuatro en el recorrido inicial y dos repetidos tras colisión de archivos de traza entre runners concurrentes). Se verificaron Administración/Adminmaster, ausencia de desplegables en ventas/pagos/IVA, actualización de retenciones sin alterar cobros, filtros, cuadro vacío, carteras juntas y móvil 320 px. Capturas locales revisadas.
- Tramo 21/10: prueba E2E dirigida API real 1/1 con PGlite efímero: aun con la caché de órdenes vacía, los cinco cuadros principales de cobro y sus desgloses concuerdan con respuestas del servidor; se comprueban importes, enlaces, orden y filtros. Sin consultas a producción ni evidencia del despliegue posterior al push.
- Tramo 20/10: `npm test -- --run tests/analytics.test.ts` 17/17 y `npm --prefix server test -- tests/reports_finance.test.ts` 6/6. Confirman REM/FACT, IVA, retenciones, pagos al corte, órdenes históricas, filtros, ceros y permisos de ambos administradores; los otros roles reciben 403.
- Tramo 20/10: E2E de importes y filtro REM/FACT en Reportes/Cartera para ADMINMASTER y ADMIN_GENERAL, y regresión móvil 320 px: 3/3. `npm run typecheck`, `npm --prefix server run typecheck`, ambos builds y `git diff --check` aprobados. Sin consulta ni modificación de datos productivos; despliegue posterior al push no comprobado.
- `npm run typecheck`: aprobado.
- `npm test`: 157/157 en 3 archivos.
- `npm test`: 158/158 en 3 archivos (incluye persistencia de referencia FACT en adaptador local).
- `npm run build`: aprobado.
- `npm --prefix server run typecheck`: aprobado.
- `npm --prefix server test`: 274/274 en 9 archivos.
- `npm --prefix server test`: 275/275 en 9 archivos (incluye persistencia, consulta y limpieza de referencia de facturación).
- La regresión del dominio permite editar como ambos administradores una OT COMPLETED o INSTALLED no cerrada (137/137 pruebas de dominio).
- La regresión vigente de `server/tests/work.test.ts` confirma edición ADMIN_GENERAL de OT terminadas, instaladas, activas y cerradas; conserva estado y actividades, y rechaza alteraciones a materiales de Impresión durante la etapa productiva.
- La prueba Playwright de ADMIN_GENERAL en OT terminadas/instaladas y cierre bloqueado aprobó (1/1) con Chromium 1217 local.
- `npm --prefix server run build`: aprobado.
- La corrección de retenciones del 14/10 pasó pruebas dirigidas de creación FACT y restauración de borrador REM (2/2) con Chromium 1217 local.
- La prueba de limpieza total confirma las nueve tablas comerciales vacías, usuarios/sesiones/configuración conservados y la siguiente OT en 1.
- La regresión FACT → REM confirma documento REM, IVA y retenciones en cero, certificados desmarcados y saldo recalculado.
- Las pruebas confirman que Impresión normal sin materiales se rechaza tanto con Diseño como sin Diseño, mientras Corte Láser sigue admitiendo cero materiales.
- Nueva OT exige un diseñador específico cuando Administración selecciona Diseño; si la OT la crea Diseño, el servidor conserva la autoasignación al creador.
- Se retiró la acción `Tomar tarea` de la interfaz y del servidor, por lo que ninguna actividad nueva de Diseño puede quedar libre para ser reclamada.
- Administración puede corregir materiales de Impresión mientras Diseño está en proceso. La corrección conserva el identificador, responsable y estado de la actividad de Diseño; productos, valores, áreas y responsables siguen protegidos, y cualquier avance posterior mantiene el bloqueo completo.
- La regresión de edición confirma que esa corrección conserva la actividad `IN_PROGRESS`, mientras un cambio tardío en la descripción comercial continúa rechazándose.
- Cada detalle de OT incorpora un historial visible para sus perfiles autorizados con responsable, rol, fecha, hora, acción y cambios operativos; los datos financieros se eliminan de la respuesta para Diseño, Impresión y Taller.
- Se añadió el módulo administrativo `Historial`, con todos los eventos, expansión del cambio y enlace directo a la OT. La migración `010_audit_history.sql` agrega el detalle JSON estructurado a `order_events` sin alterar registros previos.
- Se retiró por decisión del cliente la eliminación de OT: no existe botón, contrato frontend ni endpoint de servidor para borrar órdenes. La migración compensatoria `012_disable_order_deletion.sql` devuelve el consecutivo a `GENERATED ALWAYS`.
- Taller puede guardar observaciones opcionales al finalizar, tanto en actividades por producto como en el flujo heredado; el dato permanece visible en la OT terminada.
- ADMINMASTER y ADMIN_GENERAL pueden editar OT en cualquier estado, incluidas las etapas activas y el cierre administrativo. Se conservan las actividades ya ejecutadas y el estado; los cambios de recorrido/productos que puedan borrar trazabilidad continúan restringidos.
- Administración puede enviar Diseño → Impresión normal sin definir todavía materiales. El diseñador asignado los completa desde su edición técnica y el servidor bloquea la finalización de Diseño mientras no exista al menos uno; Impresión sin Diseño y las OT creadas por Diseño mantienen la obligación desde el registro inicial.
- Pruebas dirigidas de órdenes, actividades y Corte Láser: 120/120.
- Pruebas E2E locales de Impresión, Taller y materiales: 3/3.
- Prueba E2E dirigida para Impresión y Taller: 2/2; ambos perfiles visualizan al creador en el detalle.
- `npm run test:e2e`: los 32 casos funcionales aprobaron, incluidos el desplegable abierto en móvil y la restauración de la página 4. Dos recorridos completos cerraron 31/32 por incidencias transitorias del entorno de Playwright (un artefacto de traza y una espera de carga antes del login); ambos casos restantes aprobaron 1/1 al repetirlos aisladamente.
- `npm run test:e2e:api`: 5/5 con API y PGlite reales.
- Las dos pruebas E2E dirigidas confirman retenciones automáticas al crear FACT, ausencia de captura manual durante creación y borrador recuperado como REM; además comprueban que la edición manual se ofrece solo en edición administrativa.
- E2E de FACTURADO: 1/1; edición registra `FE#2394`, la lista muestra y revela la referencia al pulsar el chulo, FACT sin referencia muestra X y REM no muestra el indicador ni el control al editar.
- El E2E de FACTURADO también verifica el editor legado en una FACT existente, incluyendo persistencia de la referencia.
- La migración 013 se aplica automáticamente en PGlite durante las pruebas. No se ha ejecutado en Supabase.
- Las pruebas para edición de OT terminadas/instaladas pasaron: dominio 137/137, servidor `work.test.ts` 11/11 y E2E de ADMIN_GENERAL 1/1; se verifican actividades conservadas y el bloqueo de cierre administrativo.
- Tras el cambio de edición de OT terminadas/instaladas, `npm test` aprobó 157/157, `npm --prefix server test` 274/274, ambos typecheck y ambos builds finalizaron correctamente.
- La prueba del servidor confirma varias coincidencias por descripción con `TALONARIOS`.
- La prueba de sesión confirma que la carga inicial es silenciosa y que los avisos posteriores continúan activos.
- La prueba de navegación confirma página 4 → detalle de OT → Atrás → página 4, y luego menú Órdenes → página 1 sin filtros heredados.
- Las pruebas local y API seleccionan clientes mediante búsqueda y clic; la regresión móvil conserva el desplegable sin desbordamiento horizontal.
- `git diff --check`: sin errores al cierre.

Las pruebas usan PGlite aislado o el adaptador local; no escriben en PostgreSQL productivo.

## Contador comercial de cambios

Se cuentan solicitudes funcionales agrupando como un solo cambio cada petición del cliente, aunque internamente afecte varios archivos. La clasificación significativa evita cobrar aparte correcciones visuales, textos, validaciones menores y ajustes responsive.

| Entrega | Cambios totales | Significativos |
|---|---:|---:|
| Cierre funcional del 20/09 | 17 | 10 |
| Corte Láser, borradores y ajustes productivos del 22/09 | 11 | 4 |
| Búsqueda, avisos y controles de cuenta del 27/09 | 3 | 1 |
| Selector de clientes y contexto del historial del 30/09 | 3 | 2 |
| Identidad del creador para producción del 01/10 | 1 | 0 |
| Entrega de Impresión a Taller del 02/10 | 1 | 1 |
| Material obligatorio al crear Impresión normal del 05/10 | 1 | 1 |
| Diseñador obligatorio al seleccionar Diseño del 05/10 | 1 | 1 |
| Historial detallado y auditoría de OT del 05/10 | 1 | 1 |
| Borrado administrativo con renumeración del 06/10 | 1 | 1 |
| Observaciones al finalizar Taller del 06/10 | 1 | 1 |
| Retiro del borrado de OT del 07/10 | 1 | 1 |
| Reapertura correctiva exclusiva de ADMINMASTER del 07/10 | 1 | 1 |
| Materiales diferidos de Administración a Diseño del 07/10 | 1 | 1 |
| Edición manual optativa de retenciones FACT del 11/10 | 1 | 1 |
| Corrección de retenciones FACT automáticas y edición exclusiva posterior de Administración del 14/10 | 1 | 1 |
| Edición administrativa de OT instaladas y terminadas del 14/10 | 1 | 1 |
| Gestión administrativa de clientes del 15/10 | 1 | 1 |
| Corrección de preparación técnica para Diseño del 15/10 | 1 | 0 |
| Rol Apoyo Comercial del 17/10 | 1 | 1 |
| Desglose de cartera REM y FACT del 20/10 | 1 | 0 |
| Resumen y nombres de cuadros de Reportes del 21/10 | 1 | 0 |
| Desplegables de OT por concepto de cobro del 21/10 | 1 | 1 |
| Ajuste de Total FACT bruto independiente de pagos y retenciones del 21/10 | 1 | 0 |
| Unificación de Cartera al corte sin IVA más retenciones pendientes del 21/10 | 1 | 0 |
| Ventas totales con IVA y descuento de retenciones del 21/10 | 1 | 0 |
| Retiro de descripciones de cuadros salvo ventas del 21/10 | 1 | 0 |
| Pagos del período restringidos a OT del mismo período del 21/10 | 1 | 0 |
| Restauración de carteras acumuladas con y sin IVA del 21/10 | 1 | 0 |
| Conservación de progreso entre secciones del29/10 | 1 | 1 |
| Corrección administrativa integral de OT, consumo y abonos del29/10 | 1 | 1 |
| Eliminación administrativa de abonos con auditoría y recálculo del06/11 | 1 | 1 |
| **Acumulado** | **62** | **35** |

Para la entrega del 30/09, los dos cambios significativos son el selector desplegable de clientes y la conservación de página/filtros del historial. Convertir los enlaces de clientes en botones se cuenta como un ajuste visual independiente, pero no significativo.

Eliminar abonos se considera significativo porque incorpora una operación financiera nueva protegida, auditoría, reversión del importe recibido y conciliación de multiabonos, con protección para no recrear pagos eliminados al reintentar. Se cuenta como una solicitud completa, sin separar la casilla, servidor y recálculos en varios cambios.

La identificación del creador solicitada el 01/10 se cuenta como un cambio menor de visibilidad operativa, no como un cambio significativo.

El registro obligatorio de entrega solicitado el 02/10 se considera significativo porque cambia la regla de finalización productiva, persiste un dato nuevo y requiere migración de base de datos.

La obligación de registrar materiales desde la creación se considera significativa porque cambia la responsabilidad dentro del flujo productivo y bloquea la creación o edición de la OT si falta la información técnica.

La asignación obligatoria de Diseño se considera significativa porque elimina las tareas libres, bloquea la creación o edición sin responsable y modifica la distribución del trabajo entre diseñadores.

El historial se considera significativo porque incorpora persistencia estructurada de auditoría, una ruta protegida, un módulo administrativo y trazabilidad dentro de cada OT con filtrado por perfil.

El borrado se considera significativo porque elimina de forma transaccional toda la información de una OT, renumera los registros posteriores y reajusta el consecutivo automático sin duplicados.

El retiro del borrado se considera significativo porque revierte por completo ese flujo, elimina su endpoint y devuelve la protección del consecutivo en la base de datos.

La reapertura correctiva se considera significativa porque modifica las reglas de edición y el ciclo productivo de una OT terminada, preservando trabajo histórico y generando únicamente las actividades faltantes.

Los materiales diferidos se consideran significativos porque trasladan la responsabilidad técnica de Administración al diseñador asignado y cambian las validaciones de creación y finalización del flujo Diseño → Impresión.

Las observaciones de Taller se consideran significativas porque añaden persistencia nueva al cierre productivo, modifican el contrato del servidor y requieren migración de base de datos.

La gestión de clientes se considera significativa porque añade eliminación protegida por rol y reglas de integridad; la corrección de la OT #0036 no se considera significativa porque restablece el flujo de materiales diferidos ya entregado.

El rol Apoyo Comercial se considera significativo porque incorpora un perfil persistente nuevo, permisos propios en servidor, navegación exclusiva, creación de clientes/OT y una migración de base de datos.

Los cuadros de cartera REM y FACT se consideran un cambio menor: desglosan un saldo ya existente sin modificar reglas de cobro, permisos ni flujo productivo.

El resumen de cuadros del 21/10 es un cambio menor de presentación y agregación existente. El detalle de OT por concepto sí se considera significativo porque añade una consulta financiera paginada y protegida, filtros compartidos, seguimiento por OT y acceso directo desde cada cuadro. Las correcciones de coherencia y actualización de certificados forman parte de esa entrega y no se cuentan aparte.

La aclaración posterior de Total FACT bruto se cuenta como un ajuste menor de la métrica: no cambia datos comerciales, cobros ni responsabilidades del flujo productivo.

La unificación posterior de Cartera al corte es un ajuste menor del resumen administrativo: reutiliza saldos y certificados existentes y conserva las reglas de cobro y los valores de las OT.

La corrección del filtro de Total FACT no se cuenta como cambio adicional: subsana el uso erróneo de fechas del indicador entregado. No es cobrable ni incrementa significativos.

Las cuatro solicitudes posteriores sobre ventas netas, descripciones, pagos del mismo período y restauración de carteras se cuentan como ajustes menores de agregación/presentación: no crean persistencia nueva ni cambian el flujo productivo o las reglas de cobro de OT. La última aclaración sobre descontar retenciones forma parte de la misma solicitud de ventas, no es otro cambio.

La respuesta sobre Total REM completa la aclaración pendiente de esas mismas métricas; no se añade un cargo ni un cambio comercial por separado. La revisión posterior de Ventas totales comprueba la conciliación sin modificar su regla.

La confirmación de Total FACT neto consolida la misma presentación: el descuento ya presente en ventas se refleja también en FACT, evitando descontarlo otra vez al sumar los dos cuadros. No incrementa contador comercial ni significativos.

## Pendiente para producción

1. Ejecutar manualmente `server/migrations/012_disable_order_deletion.sql` en Supabase antes de publicar este código.
2. Ejecutar manualmente `server/migrations/013_facturation_reference.sql` en Supabase antes de desplegar el backend con el nuevo campo FACTURADO.
3. Confirmar en producción que ninguna OT presenta una acción de eliminación.
4. Comprobar en producción una finalización de Taller con observaciones y otra sin observaciones.
5. Verificar en la instalación productiva la edición manual de retenciones y la referencia FACTURADO; el despliegue no se comprobó desde aquí.
6. Ejecutar manualmente `server/migrations/014_commercial_support_role.sql` en Supabase antes de publicar el código del rol Apoyo Comercial.

## Comando para retomar

```powershell
git status --short --branch
git log -3 --oneline
npm run typecheck
npm test
npm --prefix server run typecheck
npm --prefix server test
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = Join-Path $env:LOCALAPPDATA 'ms-playwright\chromium-1217\chrome-win64\chrome.exe'
npx playwright test --config playwright.api.config.ts tests/installations-api.spec.ts --output=test-results/instalaciones-api
# Prueba manual aislada: terminal1 API, terminal2 frontend
npm run api:installations
npm run dev:installations
```

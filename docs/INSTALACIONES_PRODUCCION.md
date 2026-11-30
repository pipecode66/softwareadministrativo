# Instalaciones en producción

El usuario autorizó publicar el módulo completo y el rol Administrador de Instaladores en main para probar directamente en producción. Esta instrucción sustituye la restricción anterior de trabajar únicamente en local. El código fue validado con bases PGlite aisladas; no se ha ejecutado SQL ni creado cuentas en la base productiva desde este entorno.

## Migraciones requeridas

Vercel no ejecuta las migraciones al recibir un push. En el editor SQL de Supabase aplica las que estén pendientes, en este orden:

1. `server/migrations/015_installations.sql`: tablas de instalaciones, integrantes, equipos, eventos, solicitudes y evidencias privadas; rol Instalador y RLS habilitado.
2. `server/migrations/016_installation_admin_role.sql`: agrega Administrador de Instaladores a los roles permitidos.
3. `server/migrations/018_installation_worksite.sql` permite guardar las coordenadas del punto de trabajo. Las instalaciones existentes conservan su historial.
4. `server/migrations/019_installation_photos.sql` habilita la imagen de referencia y los montajes de avances con fotografías privadas.

015 y 016 ya fueron confirmadas. Para la entrega del 30/11 corresponde aplicar 018 y después 019. La migración 017 pertenece a Usuarios y es independiente de estos cambios.

No modifican clientes, OT, pagos, usuarios existentes ni consecutivos. Si ya se aplicó una, no la vuelvas a ejecutar. El módulo responde que requiere configuración mientras falten sus tablas; la edición de OT existentes continúa funcionando durante ese intervalo. El nuevo rol no puede guardarse en Usuarios hasta aplicar016.

La siguiente consulta de lectura permite revisar la instalación del esquema:

```sql
SELECT
  to_regclass('public.installations') IS NOT NULL AS instalaciones,
  to_regclass('public.installation_members') IS NOT NULL AS integrantes,
  to_regclass('public.installation_events') IS NOT NULL AS eventos,
  to_regclass('public.installation_evidence') IS NOT NULL AS evidencias,
  to_regclass('public.installation_requests') IS NOT NULL AS solicitudes,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
    AND table_name='installations' AND column_name='site_latitude') AS punto_de_trabajo,
  to_regclass('public.installation_photos') IS NOT NULL AS fotos_de_instalacion,
  to_regclass('public.installation_teams') IS NOT NULL AS equipos,
  to_regclass('public.installation_team_members') IS NOT NULL AS integrantes_equipos,
  to_regclass('public.installation_team_events') IS NOT NULL AS eventos_equipos,
  to_regclass('public.installation_team_requests') IS NOT NULL AS solicitudes_equipos,
  EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass
      AND conname = 'users_role_check'
      AND pg_get_constraintdef(oid) LIKE '%ADMIN_INSTALADORES%'
  ) AS rol_administrador_instaladores;
```

Todos los valores deben ser true. Las tablas habilitan RLS sin políticas de acceso directo para anon/authenticated; se consultan por el servidor con sesión y permisos.

## Cuentas y recorrido

Desde la cuenta Adminmaster, entra en Usuarios y crea la cuenta con perfil **Administrador de Instaladores**. Crea también las cuentas personales con perfil **Instalador** que necesites. El usuario se encargará de estas altas; no se generan perfiles de demostración ni se copian datos locales al desplegar.

El nuevo administrador entra directamente a Instalaciones y únicamente gestiona ese módulo. Puede programar, asignar personas/equipos, reasignar, aplazar, reprogramar, corregir datos del lugar, autorizar excepciones GPS y consultar evidencia, historial y rendimiento. No recibe OT completas, clientes, finanzas, producción ni gestión de usuarios.

Las OT que requieren instalación aparecen disponibles cuando terminan todas sus áreas productivas. Cada instalador registra su propia llegada, pausas y salida; el principal guarda fotografía y resultado para finalizar. Al terminar, la OT queda Instalada. Las OT ya instaladas por el flujo anterior conservan su estado y no generan instalaciones duplicadas.

La prueba física en el celular debe verificar permisos de ubicación/cámara, captura de llegada/salida, descanso/almuerzo y evidencia. El despliegue debe utilizar HTTPS para geolocalización. Ante un fallo de ubicación, un perfil gestor autoriza la excepción con motivo; la acción la registra personalmente el instalador.

## Operación de campo desde el 30/11

- En **Nueva instalación**, escribe la dirección completa, abre **Buscar la dirección en Maps**, comprueba la entrada correcta y copia las coordenadas del punto. **Verificar el punto en Maps** permite revisar el lugar antes de guardar. Puedes adjuntar una foto de cómo debe quedar el montaje.
- En una instalación pendiente programada anteriormente, entra en **Gestionar → Corregir datos de instalación** para confirmar el punto. Administración también puede corregirlo cuando cambie la dirección. La autorización GPS anterior se cancela cuando se cambia el sitio.
- Al registrar llegada, reanudar, salir o cerrar, el celular busca una lectura reciente y el servidor verifica la distancia. El radio inicial es de 100 m. Para una marcación ordinaria se pide precisión de 50 m o mejor y la distancia más el margen de error debe caber dentro del radio. Una lectura claramente fuera se rechaza. Una excepción autorizada queda identificada con su motivo. La ubicación sólo se consulta mientras se registra la acción.
- En **Gestionar → Avances**, Administración puede indicar qué necesita revisar. Después de marcar su llegada, un integrante puede responder con una a seis fotografías. El montaje queda junto a la solicitud, con los nombres y las horas. La foto de cierre continúa en su propio apartado.
- En **Gestionar → Imprimir / Guardar PDF**, elige tu impresora o **Guardar como PDF**. La ficha incluye OT, cliente, dirección, trabajos, equipo, horarios, referencia, avances y resultado según lo que se haya registrado.
- Después de marcar su salida, cada integrante distinto del líder puede dejar una observación, sugerencia, queja o reclamo, incluso si el líder ya cerró la instalación. El contenido se consulta en el historial de la instalación por el autor y los perfiles de gestión.
- En **Rendimiento de instaladores** se elige día, quincena, mes, trimestre, año o fechas personalizadas en hora de Colombia. El total distingue OT únicas de visitas finalizadas. Los minutos se suman por trabajador según el tiempo que coincide con el corte y excluyen pausas. La puntualidad compara cada visita con el horario programado que tenía al cerrar. Cada instalador ve sus propias cifras en **Mi rendimiento**.

Los scripts `npm run api:installations` y `npm run dev:installations` continúan siendo exclusivamente locales. No se usan para ejecutar la aplicación de producción ni importan su base.

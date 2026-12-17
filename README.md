# Encuesta en vivo · Simposio de Leucemias Agudas y Crónicas

Plataforma de encuestas en vivo **multiproyecto**: cada proyecto (una presentación) tiene sus propias
diapositivas, imágenes, sesiones y resultados, así que para una encuesta nueva se crea otro proyecto sin borrar
nada. El enlace y el QR del público son siempre los mismos y muestran el proyecto que esté en vivo (uno a la vez).

### Proyectos (/admin)

- **Nuevo proyecto**: en blanco o desde la plantilla del simposio
  ([client/src/simposio.js](client/src/simposio.js)). **Duplicar** copia diapositivas e imágenes (no las sesiones).
- **Presentar** abre el panel del proyecto (`/admin/p/{id}`): iniciar sesión, controlarla en vivo y ver sus
  sesiones y CSV. **Poner en la proyección** muestra su portada antes de iniciar.
- Iniciar una sesión en un proyecto finaliza la que estuviera en vivo en otro (se pide confirmación).
- **Eliminar** borra solo las diapositivas: los resultados de sus sesiones se conservan (cada sesión guarda una
  copia de las diapositivas). El proyecto en vivo no se puede eliminar.
- Migración automática: la primera vez que un admin entra, la presentación que había
  (`simposio_leucemias_2026/presentacion`) se convierte en el proyecto «Presentación principal» (id `principal`),
  con todas las sesiones anteriores. El documento original no se borra.

### Usuarios y roles

- **Superadministrador**: ve y edita todos los proyectos, los crea, duplica, renombra y elimina, y en `/admin`
  («Accesos») elige qué proyectos ve cada administrador de proyecto.
- **Administrador de proyecto**: solo ve, edita y presenta sus proyectos (y sus sesiones y CSV). No puede
  iniciar una sesión mientras otro proyecto al que no tiene acceso está en vivo.
- Cuentas (Firebase Auth, correo y contraseña):

```bash
node scripts/usuarios.mjs crear correo@x.com 'clave' --super
node scripts/usuarios.mjs crear correo@x.com 'clave' --proyectos premios-geniality,otro
node scripts/usuarios.mjs listar
```

### Editor (/admin/p/{id}/editor)

- **Edición directa sobre el lienzo** (vista «Proyección»): clic en cualquier texto para escribir ahí mismo; la
  barra flotante tiene negrita, cursiva, resaltado, **color y tamaño de ese cuadro** (título, texto, pregunta u
  opciones) y ↺ para volver al diseño. Clic en la imagen: posición, tamaño, cambiar o quitar. Atajos: Ctrl+B / Ctrl+I,
  Esc para salir.
- **Foto por opción**: 🖼 en la barra de la opción o en su fila del formulario. Las opciones con foto se proyectan como
  tarjetas, salen en los botones del celular y junto a cada barra de resultados. Una opción puede ser solo foto.
- Textos: título superior, caso/texto, pregunta. Opciones: 2 a 10, agregar, quitar, reordenar.
- Formato: **negrita**, *cursiva* y ==resaltado== (botones B / I / Resaltar sobre el texto seleccionado; se guardan
  con esas marcas) y alineación izquierda, centrado, derecha o justificado por diapositiva.
- Diapositivas: agregar (encuesta o contenido), duplicar, eliminar, reordenar.
- Diseño: fondo (plantillas 1.jpg / 2.jpg, subir imagen, sin imagen), colores, tamaño del texto,
  espacio superior, oscurecer; «Aplicar este diseño a todas».
- Imagen dentro de la diapositiva (derecha, izquierda, arriba, abajo; tamaño).
- Gráfico de resultados: barras horizontales, barras verticales, circular o dona.
- Vista previa de proyección, celular y resultados de ejemplo. En proyección el contenido se ajusta solo
  para que siempre quepa. Al guardar, celulares y proyección se actualizan en vivo.
- Las imágenes se suben a Firebase Storage (`simposio_leucemias_2026/imagenes/`). Cada sesión guarda una copia
  de las diapositivas: editar después no cambia los resultados guardados.

Publicada en **https://simposio-leucemias.web.app** (admin: **/admin**, proyección: **/proyeccion**).

Corre sobre **Firebase**, proyecto `lenovo-experiences`, y todo vive en una sola colección:
**`simposio_leucemias_2026`**.

## Cómo funciona

- **QR → `/`** (el proyecto en vivo): el asistente se registra **una sola vez** (nombre, cédula, correo, autorización de datos). Queda
  ligado al celular (usuario anónimo de Firebase): si sale y vuelve, entra directo.
- **Sincronización**: el celular escucha un único documento, `simposio_leucemias_2026/evento`, que dice qué
  diapositiva se está proyectando. Al cambiar de diapositiva, el celular cambia de inmediato y la pregunta
  anterior se cierra (las reglas rechazan votos de preguntas que ya no están en pantalla).
- **Proyección (`/proyeccion`)**: muestra el proyecto en vivo; se controla con flechas, AvPág/RePág o un **puntero de presentación**. El panel
  del proyecto (`/admin/p/{id}`) muestra el recuento en vivo, el QR y los botones de mostrar/ocultar resultados.
- **Resultados**: un voto por persona y pregunta; la revotación es una pregunta independiente. Cada **sesión**
  («Ensayo», «Día 1», …) guarda sus votos por separado; los asistentes registrados se conservan entre sesiones.
  Exportación CSV desde el panel.
- Mientras los resultados estén visibles, el panel o la proyección publican el recuento para los celulares
  (los celulares no pueden leer votos ajenos): mantén abierta al menos una de esas dos pantallas.

## Datos (Firestore)

```
simposio_leucemias_2026/
  admins                        { uids: [...], editores: { uid: { email, proyectos } } }   quién administra qué
  presentacion                  presentación única anterior a los proyectos (se conserva; ya no se usa)
  evento                        estado en vivo: proyectoId, sessionId, slideId, qrMode, resultsVisible, results
  evento/proyectos/{id}         { nombre, slides, optionIds, imagenes }   un proyecto (diapositivas editables)
  evento/asistentes/{cédula}    nombre, correo, uid     (solo admins)
  evento/dispositivos/{uid}     { cedula, nombre }      (registro de cada celular)
  evento/sesiones/{sessionId}   proyectoId, label, status, fechas, slides (copia al iniciar)
  evento/sesiones/{sessionId}/votos/{slideId}__{cédula}   { opcion }   pollInstanceId = sessionId:slideId
```

## Reglas de Firestore (proyecto compartido)

Las reglas de `lenovo-experiences` **no se modificaron**: hoy son abiertas para todo el proyecto
(`allow read, write: if true`), incluida esta colección. Por eso la app hace sus propias comprobaciones
(votar solo la pregunta proyectada, una vez, con una opción válida) dentro de transacciones. Eso protege frente a
usuarios normales, no frente a alguien que manipule Firestore a propósito, y los datos personales son legibles
por cualquiera que conozca el proyecto.

[firestore.simposio-protegido.rules](firestore.simposio-protegido.rules) es una versión lista para aplicar que deja
el resto del proyecto exactamente igual y protege solo `simposio_leucemias_2026` (probada en `npm test`).
No se despliega automáticamente: `firebase.json` no incluye Firestore.

## Netlify (alternativa)

[netlify.toml](netlify.toml) ya está listo: en Netlify conecta el repo y define las variables `VITE_FIREBASE_*`
(ver [client/.env.example](client/.env.example)). Firestore y Auth siguen siendo los de Firebase.

## Desarrollo y pruebas

```bash
npm install
npm run dev     # emuladores + Vite: http://localhost:5173 (público) y /admin (admin@example.com / admin123)
npm test        # 21 pruebas: flujo con reglas abiertas (como producción) y con las reglas protegidas
```

## Despliegue

Configuración web del proyecto en `client/.env.production.local` (plantilla: [client/.env.example](client/.env.example)).

```bash
npx firebase login
npm run deploy  # build + hosting:simposio (sitio simposio-leucemias; no toca el sitio ni las reglas de Lenovo)
```

Admins: usuario de Firebase Auth (correo/contraseña) cuyo UID esté en `simposio_leucemias_2026/admins.uids`
(superadministradores) o en `admins.editores.{uid}.proyectos` (administradores de proyecto). Ver «Usuarios y roles».

## Durante el evento

1. `/admin` → **Presentar** en el proyecto → nombre de la sesión (p. ej. «Día 1») → **Iniciar**. El QR aparece en la proyección.
2. **Abrir proyección** → llevarla al proyector (doble clic = pantalla completa).
3. Avanzar con el puntero; **Mostrar resultados** cuando corresponda.
4. **Finalizar sesión** y descargar los CSV.

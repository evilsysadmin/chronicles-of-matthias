# AGENTS.md — Chronicles of Matthias

> Guía operativa **viva** para asistentes/agentes que trabajen en este repositorio.
> Aplica a todo el árbol. Actualizarla cuando una decisión repetible cambie el
> trabajo futuro; no convertirla en un changelog de cada PR. El código y las
> pruebas del repositorio prevalecen si alguna indicación se queda obsoleta.

## Cuenta GitHub para ShadowOps

- **Obligatorio:** al operar sobre repositorios `evilsysadmin/*`, usar explícitamente la cuenta/conexión de GitHub **ShadowOps** (perfil `evilsysadmin`) para lecturas, escrituras, PR, checks, merges y workflows. Si la herramienta ofrece `link_id`, seleccionar el **identificador vigente** asociado a `link_name: ShadowOps` en el esquema de esa sesión; nunca omitirlo cuando existan varias cuentas.
- **Nullforge** (perfil `nullforgeops`) es una conexión independiente: no utilizarla para ShadowOps ni como alternativa automática. Si ShadowOps falla o no está disponible, detener la operación, diagnosticar la selección de cuenta y comunicar el bloqueo; no dar por desconectada la cuenta sin haber probado su `link_id` explícito.
- Verificar propietario y repositorio antes de operar; no almacenar `link_id`, tokens, claves o credenciales en Git: los identificadores de conexión pueden cambiar al reconectar.

## 1. Propiedad, arquitectura y fuentes de verdad

- **Este repositorio es la fuente de verdad de Chronicles of Matthias** (juego
  y API), independiente de Chess Studio. No implementar cambios de Chronicles
  en Chess Studio ni introducir dependencias nuevas de su código.
- `frontend/`: React 18, Vite 6, Three.js, reglas y experiencia MM3;
  `frontend/src/components/ChroniclesOfMatthias.jsx` es el orquestador
  principal de la vista en primera persona.
- `frontend/src/chroniclesOfMatthias.js`: reglas de juego/reductor.
  `frontend/src/chroniclesOfMatthiasThree.js`: renderizado 3D.
  `frontend/src/chronicles/`: funciones puras, equipamiento, mundo,
  presentación, audio, pruebas y adaptadores específicos.
- `api/`: API Go, autenticación, saves y generadores `cmd/terragen` y
  `cmd/spritegen`. No sustituir la API real por mocks en el runtime.
- Los mapas se versionan en dos lugares: `frontend/src/chronicles/maps` y
  `api/internal/chronicles/content/maps`. Se generan/espejan con
  `cd api && go run ./cmd/terragen`. **No editar una sola copia**.
  Verificar con `go run ./cmd/terragen -check`.
- La infraestructura, Cloudflare Pages, OCI y los releases son responsabilidad
  de `evilsysadmin/shadowops-infra`, **no de este repositorio**. No modificar
  infraestructura o producción por comodidad ni publicar manualmente fuera
  del workflow propietario.
- Consultar `README.md`, `docs/` y los tests específicos antes de tocar
  contratos sensibles. Preferir el comportamiento real a una suposición
  heredada de conversaciones antiguas.

## 2. Disciplina de trabajo y GitHub

1. Trabajar **PR a PR**, una mejora vertical pequeña y comprobable por PR.
   Evitar mezclar UX, reglas, assets, persistencia e infraestructura en cambios
   grandes. Antes de editar, consultar `main` y PR abiertas para evitar pisar
   cambios de otra iteración.
2. Inspeccionar solo los archivos/rangos necesarios. Al usar el conector
   GitHub, preferir llamadas dirigidas de metadata, SHA, archivos pequeños,
   checks y PR; evitar diffs completos, búsquedas masivas y lecturas de
   archivos grandes salvo necesidad real.
3. Añadir/modificar pruebas útiles para la regresión detectada. No manipular
   expectativas de tests para ocultar defectos de producción. Si un test
   contradice las reglas actuales, verificar primero el contrato real.
4. Crear la PR, revisar resultados de CI **para el SHA concreto**, corregir
   errores y volver a verificar. No confundir PR abierta, automerge habilitado,
   CI verde y PR **realmente fusionada**. Habilitar automerge cuando proceda;
   si la PR ya es fusionable y GitHub rechaza habilitarlo por estado `clean`,
   fusionar de forma controlada tras confirmar los checks requeridos.
5. Confirmar explícitamente que `merged=true`. Si aplica despliegue,
   comprobar además la CI del **commit definitivo en `main`**, que puede
   diferir del SHA de la rama por squash/merge.
6. Actualizar la issue/épica correspondiente con PR y estado **verificados**,
   no marcar aceptaciones completas a partir de una mejora parcial.
   La épica MM3 principal es
   [#134](https://github.com/evilsysadmin/chronicles-of-matthias/issues/134).
7. Mantener al usuario informado durante ejecuciones largas: qué se ha
   comprobado, qué falta y qué bloquea. No pedir confirmación entre PRs cuando
   la tarea y dirección ya están autorizadas. No entregar ZIP salvo petición
   explícita.

## 3. Pruebas y calidad

- Pruebas de contrato: `npm test` en la raíz (`node --test tests/*.test.mjs`).
- Juego: `cd frontend && npm ci && npm test && npm run build`.
- El workflow `.github/workflows/react-frontend.yml` incluye Vitest,
  build real y Chromium smoke de montaje de Chronicles/Tactics.
- API: `cd api && go vet ./cmd/... && go test ./internal/chronicles/... ./internal/gamesapi/... ./cmd/...`
  y `go run ./cmd/terragen -check`. El workflow `api.yml` además ejerce
  registro, nueva campaña, save y recuperación con Go + MongoDB real.
- Workflows obligatorios: **Chronicles CI**, **Chronicles frontend** y
  **Chronicles API**. Exigir resultados de éxito y distinguir `pull_request`
  de `push` sobre `main`. El pipeline de API publica imagen multi-arquitectura
  en `main`, lo que puede tardar más que los tests.
- Para UX, probar teclado, ratón y tacto; validar vistas de 360/390/430 px,
  scroll, overlays, foco, etiquetas accesibles y rendimiento. Capturas y
  Chromium cuando sea posible. **CI de build no equivale a validación visual**.
- No introducir assets grandes ni imágenes externas en runtime por un efecto
  pequeño; preferir geometría reutilizable/materiales compartidos y
  liberación correcta de recursos Three.js.

## 4. Contratos de experiencia MM3

- Inspiración Might & Magic III / Terra: primera persona, grupo con
  progresión real, salvas colectivas antes de contacto y combate por turnos
  al entrar en contacto. No romper el modo Tactics al mejorar MM3.
- **Aislamiento de modos**: Tactics y la exploración MM3 usan expediciones
  **independientes**, con runId y checkpoint propios. Tactics no debe
  leer/escribir el puntero canónico de primera persona
  (`CHRONICLES_RUN_STORAGE_KEY`) ni migrar automáticamente el antiguo
  puntero Tactics v2, que puede referirse a una partida MM3 compartida.
  Conservar el modo y las posiciones del jugador al alternar vistas;
  ningún movimiento táctico puede modificar el estado guardado de MM3.
- **Controles de teclado vigentes**: en exploración, flechas ↑/↓
  avanzan/retroceden, ←/→ giran y **Q/E** hacen strafe lateral sin girar.
  Durante iniciativa MM3, **no se puede girar ni reorientar la cámara**:
  ←/→ están bloqueadas sin coste incluso en el turno propio. El héroe activo
  puede avanzar, retroceder o desplazarse lateralmente (Q/E) una casilla
  gastando su acción completa, acercándose también a tiradores traseros
  sin girarse. Nunca moverse durante turno enemigo ni tras gastar la acción.
  Un choque contra pared/enemigo se rechaza sin coste; no se activan
  interacciones ni transiciones de mapa en combate. Al entrar en iniciativa
  por contacto cuerpo a cuerpo, la orientación canónica se encara una vez al
  agresor realmente adyacente (incluso desde atrás); no hay giros posteriores.
  Un enemigo comprometido adyacente detrás sigue siendo atacable con A. Al
  vencer, guardar y restaurar mediante F5, se conserva la dirección canónica
  adoptada en el contacto, sin nuevas rotaciones.
  **Disparos a distancia MM3 durante exploración:** enemigos con tiro legal
  responden por acción exploratoria consumida, usando el motor real. Los
  arqueros no abren por sí solos la iniciativa automática ni bloquean caminar
  o contraatacar con S. El contacto cuerpo a cuerpo sí puede abrir iniciativa.
  en el menú de aventura **Q** abre la confirmación de salida sin guardar;
  **A** ataca cuerpo a cuerpo **solo durante iniciativa de combate** (en
  exploración es inerte); **S** dispara con el grupo fuera del combate y
  con el héroe activo en iniciativa. **R** inicia el descanso de campo
  directamente en exploración: consume una ración por héroe vivo, permite
  descansar con PV/PH completos, cierra visualmente los ojos de los retratos
  y funde a negro el viewport. Sin encuentro avanza 480 minutos y muestra
  «8 hours passed - the party rested». Una patrulla real, viva y próxima
  puede iniciar una emboscada reproducible por runSeed/estado; solo avanza
  entre 1 y 7 horas, nunca cura gratis y algunos héroes dormidos pierden
  su primera acción. El marcador de sueño de iniciativa persiste en saves;
  el botón de descanso en el menú se conserva para tacto. No respawn de
  enemigos durante descansos. **Espacio NO ataca**
  ni tiene alias de ataque automático en primera persona; no recuperarlo.
  El botón táctil de ataque automático permanece disponible por separado.
  `C` abre magia. `I` abre información del calendario sin gasto de turno,
  `O` abre consumibles; en la ficha Equipo, `I` conserva Inspeccionar.
  Hora y calendario no se muestran permanentemente sobre la escena: se
  consultan desde el folio Información o el menú táctil.
  El sol y cielo de los exteriores deben derivarse del mismo worldMinutes
  persistido (sin Date.now, sin refresco continuo ni clima ficticio), con
  iluminación nocturna jugable; mazmorras y Tactics no cambian su luz.
  Amanecer, atardecer y la fase del folio I comparten el mismo fotoperíodo
  estacional suave: 12 horas de luz en equinoccios de primavera/otoño,
  14,5 en pleno verano y 9,5 en pleno invierno, sin modificar la hora del reloj.
  El alumbrado urbano del exterior canónico reutiliza vidrio/linternas
  instanciados y reacciona solo al minuto del reloj, sin nuevas luces
  puntuales por casa, colisionadores ni cambios en la cuadrícula.
  La meteorología regional se deriva de mapId, bioma, estación y minuto
  persistido en tramos de 90 minutos de Terra (45 reales estando quieto):
  cada tramo permite un cambio, pero no lo fuerza. Tablas por bioma y estación,
  sin nieve estival, con precipitación continua acotada a dos tramos y sin
  Date.now, timers ni RNG en runtime.
  Informar del clima actual solo en I; mazmorras no tienen clima exterior.
  La primera pasada atmosférica modifica cielo, luz y alcance de niebla
  existente. Lluvia y nieve se animan exclusivamente en exteriores con una
  capa CSS dentro del viewport 3D, presupuestos menores en móvil y reducción
  de movimiento. No despertar el renderizador WebGL para hacer caer partículas;
  ocultar el efecto en pestañas invisibles y liberarlo al salir del mapa.
  Los cambios de nubosidad/niebla, lluvia y nieve se suavizan los primeros
  40 minutos de cada bloque meteorológico (sin modificar el estado oficial
  de 90 minutos mostrado en I). El viento regional deriva del mismo
  mapId/bioma/estación/período y sus componentes este/sur se mezclan
  gradualmente. La lluvia y nieve se desvían en pantalla según ese vector
  y el rumbo real de cámara: girar 180° invierte la deriva sin recrear
  partículas, sumar tiempo ni despertar WebGL. En bosques y tierras de
  ceniza salvajes se pueden componer pocas hojas/motas secas desplazadas
  por ese viento (4–5 móvil / 8–10 escritorio), solo con despejado/nublado,
  sin lluvia, nieve ni niebla. No usar ese efecto en ciudades/mazmorras;
  suspender al ocultar la pestaña, respetar movimiento reducido y no añadir
  timers, luces, colisiones ni nuevos campos al guardado.
  Al entrar, salir o restaurar una partida,
  todos los efectos deben derivarse del worldMinutes persistido, sin timers
  propios de precipitación, sin duplicar partículas ni aumentar el presupuesto móvil.
  Además, en **exploración MM3 exterior visible y sin overlays**, Terra
  avanza **10 minutos por cada 5 minutos reales** de tiempo activo, aunque
  el grupo esté quieto. Un contador de tiempo real persiste entre movimientos:
  3 min quieto + un paso (+10 min Terra) + 3 min quieto = otros +10 min Terra,
  quedando **1 minuto real acumulado** para el siguiente umbral. El contador
  no se reinicia por movimiento, menús ni cambios de mapa; se pausa en
  interiores, combates, diálogos y pestañas ocultas, sin recuperar tiempo
  en segundo plano. No genera turnos ni persecuciones, y no renderiza/tiquea
  cada segundo: una alarma por umbral de 5 minutos. Solo los bloques
  completos actualizan worldMinutes para guardados y clima.
  Los adoquines de Swordhaven responden a la lluvia sin afectar al grid:
  humedecen durante 30 min, se secan durante las tres horas siguientes al
  último bloque lluvioso aunque eso abarque varias celdas meteorológicas;
  material original/restauración reversible y una
  única malla instanciada de charcos puramente decorativos (12 móvil / 22 PC).
  Mantener código, ayuda, botones y pruebas sincronizados.
- En MM3 **no existe el atributo «Alcance»** de equipo. Melee, incluidas lanza y bastón, ataca adyacente; **durante iniciativa con cámara fija**, cada héroe puede alcanzar a un enemigo vivo y comprometido en cualquiera de las cuatro casillas cardinales adyacentes (no a través de paredes). Fuera del combate se conserva el ataque frontal. Arco, ballesta, honda y conjuros ofensivos/paralizantes actúan sobre enemigos visibles en línea recta sin atravesar paredes. El recorrido está limitado por el propio mapa. El HUD y las tiendas no deben anunciar diferencias de casillas ficticias. Mantener intacta la geometría de combate del modo Tactics y los identificadores/metadatos históricos de los objetos para guardados existentes.
- Recogidas y botín MM3: dar un aviso breve no modal tras ganar realmente objetos, mostrando el nombre/cantidad del inventario tras la acción, tanto de objetos del suelo como de enemigos derrotados. Nunca anunciar recompensas por intentos fallidos, compras o restauración de saves.
- Tiempo de exploración MM3: toda acción que **consume turno** (caminar, girar, disparar, conjurar) avanza detección y persecución una sola vez, incluso si el grupo no cambia de casilla. **El reloj de Terra es independiente de esos turnos**: girar sobre la misma casilla NO consume minutos ni cambia día/noche, aunque el contador de turnos y la persecución sigan su contrato anterior. Las acciones rechazadas y transiciones de mapa no hacen avanzar criaturas. El contacto abre iniciativa; no introducir ataques gratis ni atravesar muros. Las criaturas orgánicas como arañas persiguen a razón de **una casilla cardinal caminable por acción**, sin saltos de caballo de ajedrez aunque algún dato antiguo indique `knight-chase`; los enemigos especiales explícitamente ajedrecísticos mantienen sus propias reglas.
- Cada tiro visual corresponde a un héroe vivo que lleva **arma de proyectiles
  válida para su clase**: arco, ballesta u honda. Puede haber animación/sonido
  de proyectiles disparados al aire, pero **no inventar impactos, daño, XP,
  loot ni reacciones de enemigo** sin un objetivo real. Mantener coste de
  turno y guardados conforme al reductor.
- Curaciones MM3: se pueden lanzar sobre un personaje al 100 % de PV, y la curación grupal sin heridos sigue gastando PH y turno sin aumentar PV. Personajes a 0 PV siguen necesitando resurrección; no inventar un efecto ni cancelar automáticamente el lanzamiento.
- Para **impactos reales** (cuerpo a cuerpo y proyectiles), usar la gota de
  sangre con **número de daño** compartida:
  `chroniclesHitImpacts` / `ChroniclesHitSplat`. No duplicar feedback
  con banners u overlays competidores.
- **Pistas de región de la Crónica:** autorar las fases en
  `frontend/src/chronicles/campaign/quest-region-hints.json` con un
  `mapId` canónico, `clue` y, si procede, requisitos declarativos
  `when` o `objectiveIncludes`. El motor
  `chroniclesQuestRegionHint` resuelve por orden y nunca inventa
  coordenadas o lugares de encargos desconocidos. Mantener las condiciones
  acordes a los efectos reales `start-quest`/`advance-quest`; no añadir
  `switch` específicos de misiones ni duplicar pistas en el estado guardado.
- **Historia de cada encargo:** la Crónica solo presenta acontecimientos
  que existen de verdad en el registro de la expedición. Mantener los vínculos
  entre misión y recibos `journal.id` en
  `frontend/src/chronicles/campaign/quest-event-links.json`, sin inventar
  hitos a partir del estado `completed` ni generar comentarios ficticios
  de Matthias. El orden es el de `state.journal`, no el del catálogo.
- La banda naranja/narrador se reserva para **sucesos narrativos relevantes**;
  no mostrarla por acciones rutinarias, disparos al aire, cada impacto o
  mensajes mecánicos repetidos. La Crónica puede conservar contexto útil.
- El arte 3D de disparos vive en
  `frontend/src/chronicles/chroniclesVolleyProjectileArt.js` y su
  trayectoria en `frontend/src/chroniclesOfMatthiasThree.js`.
  Objetivo visual: **retro-premium**, lectura clara y elegante para arco,
  virote y piedra; estela discreta, vuelo natural y gasto GPU moderado.
  Preferir una mejora visual pequeña y validable a efectos exagerados.
- **Movimiento MM3 durante iniciativa:** **prohibidos todos los giros manuales y rotaciones automáticas de cámara**. Bloquear `turn-left`/`turn-right` sin coste en teclado, táctil y reductor, incluso con acción disponible. El héroe activo solo puede desplazar al grupo **una casilla** mediante ↑/↓/Q/E gastando su acción, manteniendo la orientación; retroceder permite aproximarse a un tirador trasero y atacarlo con A cuando quede adyacente. Los disparos y conjuros exigen línea frontal y paredes reales. Rechazar movimiento en turno enemigo, sueño o acción gastada; respetar paredes, enemigos y mapa sin interacciones, botín ni transiciones. Un choque no consume acción. Victoria, F5 y save conservan el rumbo canónico. No alterar Tactics.
- Defensa MM3: durante iniciativa **B** es BLOCK del héroe activo (+4 CA, consume una acción completa y expira cuando el héroe vuelve a tener turno). No se acumula; sin combate o durante turno enemigo es inerte. El HUD debe ofrecerlo también en táctil.
- Inventario MM3, solo en Equipo: **E** equipa la pieza seleccionada, **U** desequipa la pieza puesta, **T** inicia entrega con destinatario 1–4/retrato, **I** inspecciona atributos, **D** pide confirmación explícita para desechar una unidad suelta. Nunca borrar oro ni objetos marcados de misión, ni consumir letras desde formularios, otras pestañas o durante la confirmación.
- Equipo MM3: arma de mano **A**, proyectiles **S**, armadura y escudo;
  seguir clases, ranuras, stock, bonificaciones *reales* y reglas de manos.
  Arma a una mano, proyectiles (arco, ballesta u honda) y escudo pueden
  equiparse simultáneamente: el disparo no anula la CA ni los bonus del
  escudo. Solo un arma **cuerpo a cuerpo** a dos manos ocupa la mano del escudo.
  Una vista previa no debe mutar inventario, campaña ni persistencia.
  Objetos de misión/desconocidos no deben desaparecer al filtrar.
- Persistencia: el servidor/saves y los checkpoints de área/manual son
  contratos reales. No introducir autosave por cada movimiento, disparo
  o diálogo; preservar recuperación de sesión y propiedad de los datos.

## 5. Dirección visual y próximos cortes

- La escena 3D marca el estándar. Las pantallas de **CAST (C)** y
  **menú de aventura** deben elevarse a ese nivel: composición consistente,
  jerarquía clara, controles legibles, foco/tacto y estilo diegético, sin
  convertirlas en paneles administrativos recargados.
- **Separar** mejoras visuales en PRs independientes: (1) proyectiles S,
  (2) CAST/hechizos, (3) menú de aventura. Mantener reglas y guardados
  intactos en PRs puramente visuales; tests y capturas por pantalla.
  Esta sección es una **dirección de trabajo**, no una afirmación de que
  esos cortes estén completados. Revisar PRs/issue antes de iterar.
- **Tiendas MM3:** interiores de comercio a pantalla completa, catálogo seleccionable y
  ficha de compra/venta con datos reales; no mostrar la escena del juego detrás.
  La Forja de Brunna usa el mock canónico optimizado en
  `frontend/src/assets/chronicles/ui/shops/brunna-forge.webp` (WebP 1672×941),
  con tendera visible entre los paneles. No reintroducir el antiguo sprite
  pixelado como fondo principal ni añadir decoraciones que escondan la cara.
  Presentación, filtros y ordenación jamás deben mutar el inventario, el oro,
  las reglas de equipabilidad ni las operaciones `shop-buy` / `shop-sell`.
  La venta solo ofrece existencias sin equipar; la compra no equipa.
- Evitar alertas, bandas y carteles persistentes para feedback de combate.
  Respetar UX móvil y preferencias de movimiento reducido sin dejar
  desaparecida toda señal de una acción válida.

## 6. Staging y publicación: no confundir código con despliegue

- Frontend de staging:
  `https://staging.chronicles.shadowops.dpdns.org/`.
  API dedicada: `https://chronicles-api-staging.shadowops.dpdns.org/`.
- Cloudflare Pages se publica **desde** el workflow propietario
  `evilsysadmin/shadowops-infra/.github/workflows/chronicles-pages-release.yml`.
  El workflow de Infra puede evolucionar (manual, programado o disparado
  desde el repo fuente): **inspeccionar su estado actual** antes de solicitar
  un release; no asumir que cada merge en Chronicles ya está desplegado.
- Antes de declarar un cambio disponible, verificar: CI requerida del SHA
  exacto de `main`, job efectivo de publicación, SHA fuente usado en
  `VITE_BUILD_SHA` / comprobante y marker
  `CHRONICLES_PAGES_STAGING_HTTPS_OK`.
- Una publicación HTTPS correcta **no certifica** una animación concreta
  en el navegador del usuario: distinguir deploy verificado, smoke de
  montaje y prueba visual interactiva. Producción necesita su propia
  promoción explícita y controles.

## 7. Mantenimiento de esta guía

- Agregar decisiones **duraderas y accionables** aquí después de validarlas.
  El contexto efímero de una PR va en su descripción o en la issue, no aquí.
- Si aparece una instrucción más específica para un subárbol, colocarla
  en otro `AGENTS.md` allí y mantener este archivo como contrato general.
- Corregir contradicciones en código, pruebas y documentación juntos.
  Evitar prometer trabajo asíncrono o despliegues que no estén programados
  o no hayan sido realmente ejecutados y comprobados.

## Player-facing release notes
- Add a new stable newest-first ID in `frontend/src/player-release-journal.json` for visible changes. Use concise Spanish copy, never raw commits or private data. Keep at most 12 entries; never reuse an ID for different copy.
- For a source change with no player-visible effect, write `Player notes: none - <concrete reason>` in the PR body. Existing frontend CI checks this choice.

# Arquitectura

Un solo proceso de Node: Next.js sirve las páginas y la API, y SQLite guarda los datos en un archivo. Por dentro está dividido en módulos que no se mezclan.

```
data/                Catálogo: perfumes propios, de Scento, de las marcas y árabes con fuente, notas, fotos, dupes, videos, canales
src/core/            Cálculo puro: acordes, parecido, texto. Sin base de datos ni red
src/server/          Catálogo, dupes, comunidad, cuentas
src/server/videos/   Fuentes de videos cortos, canales, importador y orden
src/server/vision/   Búsqueda por foto: modelo local, lectura de etiquetas, respaldo de OpenRouter y conexión para otros modelos
src/app/             Páginas, acciones de formularios y API
src/components/      Interfaz
```

Las dependencias van hacia abajo: `app` usa `server`, y `server` usa `core`. `core` no importa nada de los demás.

## Por qué así

- **Un proceso y no microservicios.** El catálogo se lee mucho y se escribe poco. Separarlo añadiría red y despliegues sin resolver ningún problema actual.
- **SQLite con `node:sqlite`.** Viene con Node, incluye búsqueda de texto (FTS5) y la copia de seguridad es un archivo. El límite es que solo sirve a una máquina.
- **Next.js con render en servidor.** Las fichas y comparaciones llegan como HTML completo, que es lo que necesitan los buscadores.
- **Videos y visión como conectores.** Cada uno tiene un contrato de una función. Cambiar de proveedor no toca las páginas.

## Cómo sale el porcentaje

1. Cada nota aporta acordes (`data/notes.ts`), y las de fondo pesan más que las de salida.
2. **Composición (40 %)**: media entre el parecido de notas y el de acordes. Una nota rara compartida cuenta más que una común.
3. **Consenso (60 %)**: fuentes públicas que citan el par. Una fuente vale 75, dos 84, tres o más 90. Juntas pesan como 5 votos y se promedian con los votos de los usuarios.
4. Si ninguna fuente cita el par, la composición se multiplica por 0,7, así que nunca pasa de 70 %, y se marca «Sin confirmar». Los votos lo mueven desde ahí, con el mismo peso de 5.
5. Por debajo de 35 % no se muestra.

Es una estimación, no una medición de laboratorio. Los pesos están en `src/core/similarity.ts`.

## Búsqueda

FTS5 busca cada palabra por su comienzo en nombres, casas y notas. Una palabra que nadie en el catálogo empieza igual se cambia por las más parecidas en letras o en sonido («oddysey» → «odyssey», «kamra» → «khamrah»); la página dice qué buscó. Las palabras que solo unen («khamrah de lattafa», «perfume de vainilla») no tienen que estar en la ficha, los espacios de más o de menos no importan («lemale») y las casas se encuentran por sus iniciales («ysl»). El vocabulario sale del propio catálogo, así que un perfume nuevo se corrige solo. El autocompletado usa la misma búsqueda (`/api/search`) y responde en menos de 0,1 s.

## Búsqueda por foto

Está en [VISION.md](VISION.md): cómo decide, cuánto acierta, cuándo entra el respaldo y cómo cambiar de modelo.

## Arranque

`src/instrumentation.ts` llama a `src/server/startup.ts` al encender el servidor: pasa a la base los cambios de `data/` (en producción, solo la primera vez que arranca cada compilación) y descarga el modelo de fotos si falta. Mientras se despliega hay dos versiones sobre la misma base: se esperan una a otra y la vieja nunca pone su catálogo encima del nuevo. Si algo de esto falla, la app sigue con lo que tenía y lo repite a los 10 minutos. No depende de `npm start` porque Hostinger enciende directamente el `server.js` que genera Next.js. Lo que ese servidor necesita y Next.js no detecta está en `next.config.ts`; `npm run probar:despliegue` avisa si falta algo. Ver [DESPLIEGUE.md](DESPLIEGUE.md).

## Videos cortos

Al abrir una ficha se consulta a los proveedores que tengan clave, se descartan los títulos que no mencionan el perfume y se guarda el resultado 7 días. Si un proveedor falla, se reintenta una hora después y la ficha muestra lo que ya tenía. Hay un tope diario por proveedor (90 en YouTube, 8 en SerpApi) para no agotar la cuota. Lo que no se renueva en 30 días se borra en la siguiente visita o revisión de canales.

**Canales.** `src/instrumentation.ts` arranca un reloj con el servidor. Cada hora mira qué canales de `data/channels.ts` llevan 3 horas sin revisar y pide sus últimas subidas. Solo pregunta los detalles de las que son nuevas y mencionan un perfume. La fuente es la API de YouTube si hay clave (1 unidad de cuota por canal y revisión, 1 o 2 por los detalles) y si no el listado público. Cada fuente implementa `ChannelSource`. Lo guardado se comprueba otra vez a los 20 días. Los nombres que también son palabras corrientes («Salvo», «9pm») solo cuentan si el título nombra la casa (`NEEDS_HOUSE`), y los que se distinguen por una palabra de otro perfume («Eau Sauvage») solo con el nombre completo (`WHOLE_NAME`).

**Sugerencias y listas.** De YouTube se consulta el oEmbed oficial: que el video exista, que sea vertical y su título. TikTok, Instagram y Facebook no dan esos datos sin una cuenta de desarrollador, así que el título lo escribe quien trae el enlace y no se comprueba que el video siga publicado. Una sugerencia nunca cambia el título de un video que ya estaba, va al final de la ficha y no sale en la portada.

Las sugerencias esperan en `video_suggestions` hasta que alguien las publica (ver «Moderación»).

**Orden.** Primero en español; dentro de eso, lo del último año de más nuevo a más viejo, luego lo que no dice su fecha y al final lo antiguo, alternando redes. La fecha de TikTok e Instagram sale del propio enlace. El idioma es el que declara la red; el título lo decide si no hay ninguno, y lo corrige si es claramente español (`language.ts`).

**Reproductor.** Cada red usa su reproductor oficial en un marco. Las que no dan miniatura muestran el título como portada.

Para sumar otra fuente, implementa `VideoProvider` (`src/server/videos/types.ts`) y añádela en `configuredProviders`.

## Moderación

Lo que escribe la gente está «en espera», «publicada» o «rechazada» (`src/server/moderation.ts`), y las páginas públicas solo muestran lo publicado. Modera quien esté en `MODERATORS`; la página `/moderacion` y cada una de sus acciones lo comprueban en el servidor.

- **Reseñas.** Cambiar el texto la devuelve a la espera. Mientras no se publica, su puntuación tampoco entra en el promedio. Una puntuación sin texto no se revisa.
- **Videos.** Cada propuesta vive en `video_suggestions`, y la ficha muestra las publicadas con el título que se leyó. La rechazada queda apuntada, para que no vuelva a la cola si la envían igual.
- **Cambios a mitad de la lectura.** Cada decisión lleva la fecha y el estado de lo que se leyó. Si su autor lo cambió o alguien más lo revisó después, no se aplica y hay que leerlo de nuevo.
- **Versiones anteriores.** Publicaban las sugerencias al instante, en `perfume_videos` y como «comunidad». Durante un despliegue aún pueden hacerlo: ninguna consulta las muestra y pasan a la espera la próxima vez que se carga el catálogo. Un disparador de la base devuelve a la espera la reseña publicada cuyo texto cambien.

Para quitar un video que trajo un canal o la búsqueda está `HIDDEN` en `data/videos.ts`: vale para todas las fichas.

## Perfumes agregados desde el panel

`/moderacion/perfumes` guarda lo que se escribió en `added_perfumes` y con eso arma la ficha, igual que con una línea de `data/` (`src/server/added.ts` y `added-store.ts`).

- **Sobreviven a cada versión.** Cargar el catálogo deja solo las fotos y las fuentes de `data/`; después `restoreAdded` vuelve a poner las del panel. Si un perfume está en los dos sitios, manda el panel.
- **Notas.** Se escriben libres, en español o en inglés, y `typed-notes.ts` las convierte en las de `data/notes.ts`. Si no entiende algo, no guarda nada y propone la más parecida. Otras formas de llamarlas van en `ALSO_CALLED`.
- **Casas.** Si una casa ya tiene perfumes en `data/`, de ahí sale si es árabe. De una nueva lo dice quien la escribe, y si lo corrige cambia para todos sus perfumes.
- **Repetidos.** No deja agregar uno que ya está («9 PM» y «9pm» son el mismo) y pregunta si otro de la casa se llama casi igual.
- **Dupes.** Solo une un árabe con un original, y pide la página que lo dice.
- **Videos.** Al agregarlo recibe los que ya estaban en la ficha de otro y también lo nombran, los haya traído un canal, una lista o `data/videos.ts`. Como nadie revisó si su nombre se confunde con otra cosa, los títulos deben decir también la casa.
- **Foto.** Se enlaza, no se guarda. La app la descarga una vez para calcular su huella y que la búsqueda por foto lo reconozca. Si no puede, lo intenta en el siguiente arranque.
- **Borrar** quita también sus reseñas, sus videos y su lugar en las colecciones. Si el perfume ya viene también en `data/`, solo quita lo del panel y queda esa ficha con todo lo demás. Para eso vuelve a cargar `data/`, y lo hace una función que deja lista el arranque: las páginas compiladas no pueden abrir esos archivos. Cambiarle el nombre conserva todo eso, pero cambia su dirección, y la anterior deja de existir.

## Límites conocidos

- **Una sola máquina.** Para varias instancias hay que pasar a Postgres y llevar `rate-limit.ts` a un almacén compartido. El SQL está concentrado en `src/server/`.
- **El parecido se calcula en cada visita** recorriendo el catálogo. El directorio de dupes tarda medio segundo la primera vez y luego se recuerda hasta que cambia la base. Con varios miles de perfumes convendrá guardar los pares ya calculados.
- **La búsqueda por foto usa el procesador del servidor**: 1 o 2 segundos por foto, hasta 6 si la etiqueta no se lee. Con muchas personas a la vez habrá cola.
- **Límites por conexión.** Toman la última dirección de `X-Forwarded-For`, la que pone el proxy. Con más de un proxy delante, indica cuántos en `PROXY_HOPS`. Sin ningún proxy, quien entra puede falsificarla.
- **Sin correo confirmado no se recupera la contraseña**: el correo es opcional, y no hay otra forma de comprobar de quién es la cuenta.
- **Nadie avisa a quien modera** de que hay algo en espera: el número sale en el menú al entrar.
- **Los canales se revisan mientras el servidor está encendido.** Si se apaga, al volver recupera lo pendiente: con la API, las últimas 200 subidas de cada canal si pasaron más de 10 días.
- **Muchos originales siguen sin dupe confirmado**: 89 de 255 tienen alguna fuente. En los demás el porcentaje sale solo de las notas, no pasa de 70 % y se marca «Sin confirmar». Para confirmarlos hay que agregar el par y su fuente a `data/dupes.ts`.
- **La mayoría de los pares descansa en una sola fuente**: 135 de 175, y en 126 es la hoja comunitaria de clones, que es una opinión de aficionados. Por eso un par con una fuente no pasa de 85 % aunque sus notas sean idénticas.
- **Amouage y Widian** son casas árabes, pero cuentan como originales: hacen perfumes que otros imitan.

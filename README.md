# PerfuApp

Buscador de perfumes en español. Eliges un perfume original y un porcentaje, y te muestra los perfumes árabes que se le parecen al menos eso. Cada ficha trae la foto del frasco, notas y reseñas, y videos cortos cuando los hay. El buscador completa mientras escribes y entiende erratas («oddysey»). También reconoce un frasco por una foto.

## Arrancar

Necesitas Node 24 o posterior. No hace falta Docker ni un servidor de base de datos.

```powershell
npm install
```

```powershell
npm run dev
```

Abre http://localhost:3100. La primera vez se crea `var/perfuapp.db` con el catálogo inicial.

También descarga una vez el modelo de la búsqueda por foto (24 MB). Funciona en tu computadora, sin claves ni costo por foto. Con una clave de OpenRouter hay además un respaldo para las cajas y las fotos dudosas. Detalles en [docs/VISION.md](docs/VISION.md).

## Publicar

Cada `git push` a `main` publica en Hostinger. Los pasos para conectarlo, las claves y dónde quedan los datos están en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

En otro servidor: `npm run build` y después `npm start`.

## Claves opcionales

Copia `.env.example` como `.env.local`. Sin claves la app funciona con los videos elegidos a mano, los que importes y los que sugiera la gente.

| Variable | Para qué |
| --- | --- |
| `SERPAPI_KEY` | Trae el carrusel «Videos cortos» de Google: YouTube, TikTok, Instagram y Facebook |
| `YOUTUBE_API_KEY` | Sigue los canales y busca Shorts con la API oficial de YouTube. Es gratuita |
| `OPENROUTER_API_KEY` | Respaldo de la búsqueda por foto: lee el frasco o la caja cuando el modelo local falla o duda. Se paga por foto |
| `VISION_PROVIDER`, `VISION_ENDPOINT`, `VISION_TOKEN` | Cambian el modelo de la búsqueda por foto, o la apagan. Ver [docs/VISION.md](docs/VISION.md) |
| `SITE_URL` | Dirección pública, para el sitemap y los enlaces de los correos |
| `MODERATORS` | Cuentas que publican las reseñas y los videos que envía la gente. Ver [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md#moderar-lo-que-envía-la-gente) |
| `SMTP_PASSWORD`, `CONTACT_COPY` | Formulario de contacto y recuperación de contraseñas. Ver [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md#enviar-correos) |
| `PERFUAPP_DB` | Otra ruta para la base de datos |

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas |
| `npm run typecheck` | Tipos |
| `npm run videos:canales` | Revisa ahora todos los canales de YouTube que se siguen |
| `npm run videos:importar -- lista.txt` | Importa los videos de una lista de enlaces |
| `npm run probar:despliegue` | Enciende la versión compilada como lo hace Hostinger y la prueba |
| `npm run fotos:preparar` | Mira las fotos de los perfumes nuevos y apunta sus huellas en `data/photo-fingerprints.json` |
| `npm run perfumes:marcas` | Vuelve a leer los catálogos públicos de las marcas árabes y reescribe `data/brand-perfumes.json` |
| `npm run perfumes:fotos` | Busca en Scento la foto de los perfumes que no la tienen y la apunta en `data/photos.json` |
| `npm run db:seed` | Aplica cambios de `data/` sin tocar cuentas, reseñas ni votos |
| `npm run db:reset` | Borra la base entera, cuentas incluidas, y la crea de nuevo |

## Videos nuevos

### Canales de YouTube

Se siguen solos. Con la clave gratuita de YouTube es fiable y llega más atrás. Sin ella se usa el listado público de cada canal, que falla a ratos: el 2026-12-24 dio error en todos durante horas y luego volvió a responder.

Mientras la app está encendida revisa cada 3 horas los canales de `data/channels.ts`. Los videos verticales de hasta 3 minutos que mencionan un perfume del catálogo aparecen en su ficha y en la portada. Para seguir otro canal, agrega una línea con su id (en la página del canal, «más» → «Compartir canal» → «Copiar ID del canal») y reinicia la app, o súbela a GitHub si ya está publicada.

Para sacar la clave:

1. Entra a https://console.cloud.google.com y crea un proyecto.
2. En «APIs y servicios» → «Biblioteca», activa **YouTube Data API v3**.
3. En «Credenciales» → «Crear credenciales» → «Clave de API», copia la clave.
4. Ponla en `.env.local` como `YOUTUBE_API_KEY=…` y reinicia la app.

### TikTok, Instagram y Facebook

No ofrecen una forma pública y gratuita de seguir cuentas ajenas. Hay tres caminos:

- **Automático**: con `SERPAPI_KEY`, cada ficha trae lo que Google muestra en «Videos cortos» de las cuatro redes.
- **Por lista**: guarda en un archivo los enlaces que saques con una extensión como Link Grabber e impórtalos.
- **Uno por uno**: el formulario de cada ficha. Lo que envía quien modera se publica al instante; lo demás espera a que lo revisen.

### Quitar un video que no debía salir

Pon su enlace en la lista `HIDDEN` de `data/videos.ts` y ejecuta `npm run db:seed`. No volverá aunque lo traiga un canal.

### Importar una lista de enlaces

```powershell
npm run videos:importar -- enlaces.txt
```

El archivo puede tener cualquier texto: se toman los enlaces de videos y se ignora el resto. YouTube dice el título de los suyos. Los de las otras redes necesitan que lo escribas tú, con el canal si quieres:

```
https://www.tiktok.com/@canal/video/7519704935043288325 | Reseña de Khamrah | Nombre del canal
```

Los que lleguen sin título se guardan en `enlaces.sin-titulo.txt` para completarlos. Si todos son del mismo perfume, agrega `--perfume=lattafa-khamrah` (lo que sale en la dirección de su ficha) y no hace falta el título.

## De dónde salen los perfumes

Son 1641, de 82 casas, más los que se agreguen desde el panel.

- **1255 fichas de los catálogos públicos de ocho marcas árabes** (Armaf, Lattafa, Afnan, Maison Alhambra, Rasasi, Zimaya, Paris Corner y Khadlaj), en `data/brand-perfumes.json`. Cada ficha enlaza a la página de la marca. En 124 la marca no dice las notas: la ficha lo avisa y no calcula parecidos.
- **82 fichas propias**, en `data/perfumes.ts`. Las que tienen notas poco documentadas lo avisan.
- **222 fichas del catálogo abierto de Scento**, en `data/scento-perfume-notes.csv`. Trae 244 perfumes; los 22 que ya estaban en las fichas propias no se importan.
- **82 árabes que alguna fuente llama dupe de un original**, en `data/arab-perfumes.ts`. Sus notas vienen de la página que cita cada ficha: 79 de [Fragplace](https://fragplace.com), una del sitio de Armaf y dos de tiendas. Esas tres avisan de que sus notas son aproximadas, porque hay pocas o no coinciden entre sitios. Ninguna trae concentración ni temporada.

Las notas de Fragplace no son un catálogo abierto como el de Scento. Antes de publicar la app, lee sus [condiciones de uso](https://fragplace.com/en/terms-of-services) o pídeles permiso.

El catálogo de Scento se usa con licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es): **Scento Team, scento.com** ([datos en data.gouv.fr](https://www.data.gouv.fr/datasets/scento-perfume-notes-dataset-244-designer-and-niche-perfumes-with-notes-scent-families-and-seasons), versión del 13 de noviembre de 2026). Cambios: notas traducidas y agrupadas, nombres limpios, y para quién es cada perfume, que lo pone PerfuApp. Cada ficha importada muestra el crédito; no lo quites.

Para actualizarlo, reemplaza el CSV por la versión nueva y ejecuta `npm run db:seed`. Si trae notas que la app no conoce, se detiene y las enumera: agrégalas a `data/notes.ts`, o a `data/scento.ts` si son otra forma de llamar a una que ya existe. Si un nombre nuevo es también una palabra corriente («Libre», «Primo»), ponlo en `NEEDS_HOUSE` de `data/aliases.ts` para que no se le cuelen videos ajenos.

## Las fotos

La app no guarda ninguna: enlaza a la que publica cada marca o, para los demás perfumes, a la que muestra Scento. La ficha dice de quién es. 69 perfumes no tienen; en su lugar se ve la tira de colores de sus acordes.

**Las fotos son de las marcas y tiendas.** Antes de publicar la app pide permiso o cámbialas por fotos propias: enlazarlas en una prueba privada es una cosa y mostrarlas en un sitio abierto es otra.

Desde el 24 de diciembre de 2026 varias tiendas de marcas piden comprobar que quien entra es una persona. `npm run perfumes:marcas` no se salta esa comprobación: si una tienda no responde se detiene y no cambia nada. Los datos ya leídos siguen valiendo.

## Agregar perfumes, dupes o videos

**Desde el sitio.** Quien modera tiene en **Moderación → Agregar perfumes** un formulario para sumar un perfume, con sus notas, su foto y su dupe, sin tocar el código. Sale al instante y ahí mismo se corrige o se borra. Los pasos están en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

**Desde los archivos.** Sirve para cargar muchos a la vez y para corregir los que ya vienen en `data/`. Edita `data/perfumes.ts`, `data/arab-perfumes.ts`, `data/dupes.ts` o `data/videos.ts` y ejecuta `npm run db:seed`. Si agregas perfumes con foto, ejecuta también `npm run fotos:preparar`. En el sitio publicado el cambio entra con el siguiente `git push`. Cada par de dupes necesita al menos una fuente pública que presente al árabe como dupe, clon, inspirado en ese original o alternativa a él. No cuenta si solo le ve un estilo parecido o aclara que no es un clon suyo. Tras agregar un perfume, `npm run videos:canales` busca videos suyos entre lo ya publicado. Quitar una línea de `VIDEOS` quita ese video, salvo que también lo haya traído un canal: para eso está `HIDDEN`. Quitar un par, o una de sus fuentes, quita la cita. Quitar un perfume no borra el que ya está en la base.

La arquitectura y el cálculo del porcentaje están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

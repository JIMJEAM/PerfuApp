# Publicar en Hostinger desde GitHub

Cada `git push` a la rama `main` publica una versión nueva. Si la compilación falla, sigue en línea la anterior. Hace falta un plan con aplicaciones de Node.js (Business o Cloud).

## La primera vez

1. En hPanel entra en **Sitios web → Añadir sitio web → Tengo un sitio → Desplegar desde Git**.
2. Elige tu dominio o **Continuar con dominio temporal**, que es gratis.
3. **Conéctate con GitHub**, autoriza el acceso y elige el repositorio `PerfuApp`, rama `main`. Sirve aunque el repositorio sea privado. En GitHub puedes dar acceso solo a ese repositorio.
4. Hostinger detecta Next.js, Node **24** y estas dos variables. Escribe sus valores y pulsa **Continuar**:

   | Variable | Valor |
   | --- | --- |
   | `SITE_URL` | La dirección del sitio, con `https://` |
   | `OPENROUTER_API_KEY` | Tu clave de [OpenRouter](https://openrouter.ai/settings/keys) |

   `YOUTUBE_API_KEY` y `SERPAPI_KEY` son opcionales; el [README](../README.md) dice para qué sirven.
5. **Implementar**. Tarda menos de un minuto.

La clave se escribe solo ahí. No la pongas en ningún archivo del proyecto: lo que se sube a GitHub queda en su historial. Al crearla en OpenRouter, ponle un límite de gasto («Credit limit»).

Desactiva las vistas previas de *pull requests* si no las usas: cada una es otra copia de la app.

## Moderar lo que envía la gente

Las reseñas con texto y los videos sugeridos no se ven hasta que alguien los publica. Para poder hacerlo:

1. **Primero** crea tu cuenta en el sitio, en **Entrar**, y comprueba que entras con ella.
2. En hPanel, **Variables de entorno**, añade `MODERATORS` con tu nombre de usuario. Si son varias personas, sepáralas con comas.
3. **Aplicar cambios**, que publica otra vez el sitio para que la app la lea.

Al entrar verás **Moderación** en el menú, con el número de reseñas y videos en espera. Ahí publicas o rechazas. En **Ya revisado** puedes cambiar de opinión o quitar algo que ya estaba publicado. Lo que envías tú se publica al instante.

El orden importa: la app no deja crear una cuenta con un nombre que ya está en `MODERATORS`, para que nadie lo tome antes que tú. Y si pones uno que registró otra persona, esa persona modera.

Si algún día vuelves a una versión anterior a la moderación (24 de diciembre de 2026), ten en cuenta que esa muestra todo, también lo rechazado, hasta que publiques otra vez una nueva.

## Agregar un perfume

En **Moderación**, abre **Agregar perfumes**. Desde el celular también se puede.

1. **Casa.** Elige una de la lista. Si es nueva, di si es árabe o de originales.
2. **Nombre**, sin la casa ni los mililitros. Si sabes para quién es, la concentración o el año, ponlos.
3. **Página del perfume**, en la marca o en una tienda. La ficha la cita como fuente.
4. **Notas.** Pégalas en español o en inglés, separadas por comas. Si la app no conoce alguna, te dice cuál.
5. **Foto.** Mantén presionada la foto en la tienda, elige «Copiar dirección de la imagen» y pégala. Debajo ves cómo queda.
6. **Dupe**, si tiene. Elige el otro perfume y pega la página o el video que lo llama dupe, clon o inspirado en el original.

Sale en el sitio al instante. Para arreglar algo, usa **Corregir esta ficha** en su página o la lista al final del formulario. Los que ya venían con el sitio se corrigen en los archivos de `data/`.

## Enviar correos

Del buzón de contacto salen los mensajes del formulario y los enlaces para recuperar la contraseña. Mientras falte la contraseña del buzón, `/contacto` solo muestra el correo y nadie puede recuperar su cuenta. Para activarlo:

1. En hPanel, **Emails**, crea el buzón `contacto@perfuapp.com.mx`. Para usar otro, cámbialo en `src/core/contact.ts`.
2. En **Variables de entorno**, añade `SMTP_PASSWORD` con la contraseña de ese buzón. Se escribe solo ahí.
3. Si quieres una copia de los mensajes de contacto en otro correo, añádelo en `CONTACT_COPY`. Es una copia oculta y esa dirección no sale en el sitio.
4. **Aplicar cambios**, que publica otra vez el sitio. Después envía un mensaje de prueba.

Responde desde el buzón de contacto: si respondes desde la copia, la otra persona verá tu dirección. Si cambias la contraseña del buzón, cámbiala también en la variable. El buzón de prueba admite 100 correos al día: la app envía como mucho 20 mensajes de contacto, 20 enlaces para confirmar un correo y 20 para recuperar la contraseña. Aparte van la copia de cada mensaje y un aviso por cada correo que una cuenta deja de usar. El conteo empieza de cero cuando la app se reinicia.

Los enlaces que reciben las cuentas llevan la dirección de `SITE_URL`: si no es la del sitio, no abren.

Con un correo que no sea de Hostinger, indica también `SMTP_HOST`, `SMTP_PORT` (465 si no se indica) y `SMTP_USER`.

## Usar tu propio dominio

En un dominio temporal Hostinger le prohíbe la entrada a Google (cambia `robots.txt`), así que el sitio no sale en las búsquedas. Para que salga:

1. Descarga una copia de `perfuapp-datos` (abajo dice cómo): esa carpeta está dentro de la del dominio.
2. En el panel del sitio, **Dominio → Conecta**.
3. En **Variables de entorno**, cambia `SITE_URL` por la dirección nueva.
4. **Aplicar cambios**, que publica otra vez el sitio para que la app la lea.
5. Entra con una cuenta que ya existía. Si no la reconoce, la app empezó con una base vacía: detenla y pon tu copia en lugar de la carpeta `perfuapp-datos` del dominio nuevo.

La dirección con `www` lleva sola a la misma sin `www`. Por eso `SITE_URL` va sin `www`.

## Dónde quedan los datos

Hostinger estrena una carpeta en cada despliegue y borra las viejas. Por eso la base de datos va aparte, en `~/domains/tu-dominio/perfuapp-datos/`, con el modelo de fotos (24 MB, se descarga solo la primera vez que arranca). Ahí están las cuentas, reseñas, votos y videos: **es la carpeta que hay que copiar para tener un respaldo**. Descárgala desde el administrador de archivos con la app detenida o copia los tres archivos `perfuapp.db*` juntos.

Al arrancar una versión nueva, la app pasa a la base los cambios de `data/` sin tocar lo que escribieron las personas.

## Si algo falla

- **El sitio no abre.** Mira **Registros de tiempo de ejecución** en el panel del sitio. Al encenderse por primera vez escribe «Catálogo listo: 1641 perfumes». Si dice «[catalogo] no se pudo poner al día», sigue con el catálogo anterior y lo intenta otra vez a los 10 minutos; si no tenía ninguno, se apaga para que Hostinger la vuelva a encender.
- **No aparece «Moderación» en el menú.** Al arrancar, el registro dice si falta `MODERATORS` o si no hay ninguna cuenta con ese nombre («[moderacion]»).
- **La búsqueda por foto falla o el proceso se queda sin memoria.** El modelo local usa el procesador y unos 400 MB de memoria del plan. Con `VISION_PROVIDER=openrouter` se apaga y todas las fotos van a OpenRouter.
- **Una variable de la foto está mal escrita.** El registro lo dice al arrancar («[vision] mal configurada») y la app sigue con lo que sí funciona.
- **OpenRouter no responde.** El registro dice por qué: 401, la clave no vale; 402, no hay saldo; «límite de 200 fotos al día», súbelo con `OPENROUTER_DAILY_LIMIT`.
- **«Demasiadas fotos seguidas» o «Demasiados intentos» a personas distintas.** Hay más de un proxy delante y la app las ve como una sola. Reinicia la app, envía tú la primera foto y busca la línea «[red]» que aparece en el registro. Si la dirección que usa no empieza como la tuya, repite la prueba y, si sale el mismo número, pon en `PROXY_HOPS` el que dice que «trae». No pongas uno mayor: permitiría falsificar la dirección.
- **No salen correos.** El registro dice por qué, en las líneas «[contacto]» y «[correo]»: 535 es que la contraseña del buzón no vale.
- **A alguien no le llega el enlace para recuperar su contraseña.** Solo se envía a un correo confirmado en **Mi cuenta**; la página no dice si lo está, para no revelar quién tiene cuenta.
- **Los canales de YouTube no se actualizan.** Hostinger apaga la app cuando nadie entra. Al despertar revisa lo pendiente.

## Comprobaciones

En cada `push`, GitHub ejecuta en Linux los tipos, las pruebas y la compilación, y enciende el resultado en una carpeta aislada (`.github/workflows/comprobar.yml`). Hostinger no espera a que termine: si quieres revisar antes de publicar, trabaja en otra rama y únela a `main` cuando esté en verde.

Lo mismo en tu computadora:

```powershell
$env:NEXT_OUTPUT = "standalone"; npm run build; npm run probar:despliegue; Remove-Item Env:NEXT_OUTPUT
```

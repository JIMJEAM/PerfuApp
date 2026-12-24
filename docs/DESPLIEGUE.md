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

## Usar tu propio dominio

En un dominio temporal Hostinger le prohíbe la entrada a Google (cambia `robots.txt`), así que el sitio no sale en las búsquedas. Para que salga:

1. Descarga una copia de `perfuapp-datos` (abajo dice cómo): esa carpeta está dentro de la del dominio.
2. En el panel del sitio, **Dominio → Conecta**.
3. En **Variables de entorno**, cambia `SITE_URL` por la dirección nueva.
4. **Redistribuir**, para que la app la lea.
5. Entra con una cuenta que ya existía. Si no la reconoce, la app empezó con una base vacía: detenla y pon tu copia en lugar de la carpeta `perfuapp-datos` del dominio nuevo.

## Dónde quedan los datos

Hostinger estrena una carpeta en cada despliegue y borra las viejas. Por eso la base de datos va aparte, en `~/domains/tu-dominio/perfuapp-datos/`, con el modelo de fotos (24 MB, se descarga solo la primera vez que arranca). Ahí están las cuentas, reseñas, votos y videos: **es la carpeta que hay que copiar para tener un respaldo**. Descárgala desde el administrador de archivos con la app detenida o copia los tres archivos `perfuapp.db*` juntos.

Al arrancar una versión nueva, la app pasa a la base los cambios de `data/` sin tocar lo que escribieron las personas.

## Si algo falla

- **El sitio no abre.** Mira **Registros de tiempo de ejecución** en el panel del sitio. Al encenderse por primera vez escribe «Catálogo listo: 1641 perfumes». Si dice «[catalogo] no se pudo poner al día», sigue con el catálogo anterior y lo intenta otra vez a los 10 minutos; si no tenía ninguno, se apaga para que Hostinger la vuelva a encender.
- **La búsqueda por foto falla o el proceso se queda sin memoria.** El modelo local usa el procesador y unos 400 MB de memoria del plan. Con `VISION_PROVIDER=openrouter` se apaga y todas las fotos van a OpenRouter.
- **Una variable de la foto está mal escrita.** El registro lo dice al arrancar («[vision] mal configurada») y la app sigue con lo que sí funciona.
- **OpenRouter no responde.** El registro dice por qué: 401, la clave no vale; 402, no hay saldo; «límite de 200 fotos al día», súbelo con `OPENROUTER_DAILY_LIMIT`.
- **«Demasiadas fotos seguidas» o «Demasiados intentos» a personas distintas.** Hay más de un proxy delante y la app las ve como una sola. Reinicia la app, envía tú la primera foto y busca la línea «[red]» que aparece en el registro. Si la dirección que usa no empieza como la tuya, repite la prueba y, si sale el mismo número, pon en `PROXY_HOPS` el que dice que «trae». No pongas uno mayor: permitiría falsificar la dirección.
- **Los canales de YouTube no se actualizan.** Hostinger apaga la app cuando nadie entra. Al despertar revisa lo pendiente.

## Comprobaciones

En cada `push`, GitHub ejecuta en Linux los tipos, las pruebas y la compilación, y enciende el resultado en una carpeta aislada (`.github/workflows/comprobar.yml`). Hostinger no espera a que termine: si quieres revisar antes de publicar, trabaja en otra rama y únela a `main` cuando esté en verde.

Lo mismo en tu computadora:

```powershell
$env:NEXT_OUTPUT = "standalone"; npm run build; npm run probar:despliegue; Remove-Item Env:NEXT_OUTPUT
```

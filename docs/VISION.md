# Búsqueda por foto

En `/foto`, o con la cámara del buscador, se toma o se elige una foto del frasco o de su caja y la app lleva a su ficha. Primero la mira un modelo en el propio servidor. Solo si ese falla o duda, y si pusiste la clave, la foto va a OpenRouter. La app nunca la guarda.

## Encenderla

No hay que hacer nada: al arrancar, la app descarga el modelo (24 MB) y carga las huellas de las fotos del catálogo, que vienen en `data/photo-fingerprints.json`. Mientras baja, responde el respaldo; si no hay clave, `/foto` dice que la función no está activada.

Al agregar perfumes con foto:

```powershell
npm run fotos:preparar
```

Mira solo las fotos nuevas y las suma a ese archivo. Si se corta, continúa donde iba.

## Cómo decide

1. El navegador reduce la foto a 1600 px. La ruta `POST /api/vision/identify` acepta JPG, PNG o WebP de hasta 6 MB y 25 megapíxeles, 15 fotos cada 10 minutos por IP, y mira los primeros bytes del archivo, no lo que diga ser. Analiza dos a la vez; hasta seis esperan su turno y a las demás se les pide volver a intentar, sin contarles el intento. Mientras una espera la respuesta de OpenRouter, pasa la siguiente.
2. **Forma.** El modelo DINOv2-small (Apache 2.0) resume la foto en 384 números y se comparan con los de cada foto del catálogo.
3. **Color.** Distingue frascos iguales de una misma línea, como los Odyssey.
4. **Etiqueta.** Tesseract lee el texto. Si no entiende nada, lo intenta con letras más grandes y con la foto girada, para las cajas con el nombre en vertical. Si en 8 segundos no termina, sigue sin la etiqueta.
5. Las pistas se suman en `src/server/vision/match.ts`. Si la foto y la etiqueta señalan el mismo perfume, sube por encima de cualquiera de las dos.

Dice «Es este» solo si se cumple todo esto:

- Tiene 70 puntos o más, y 10 de ventaja sobre el segundo o el nombre idéntico.
- Lo leído no nombra nada que la ficha no tenga: «Asad Bourbon» no es «Asad», ni «Phantom Parfum» es «Phantom». Lo que dice cualquier empaque no cuenta, como «New York», «Private Blend» o «Made in UAE».
- A lo leído no le falta nada del nombre: «Scandal» no es «Scandal Pour Homme». Si solo se leyó la etiqueta, puede faltar una parte cuando el frasco también se parece.
- La casa, si se leyó, es la misma. Valen las iniciales, como «YSL».

Si no, enseña «Lo más parecido», con hasta cinco frascos. Nunca muestra un perfume que no esté en el catálogo.

## El respaldo: OpenRouter

Con `OPENROUTER_API_KEY`, un modelo de visión más grande lee el frasco o la caja en tres casos: el modelo local falla, tarda más de 20 segundos o no llega a «Es este». Sus pistas se suman a las del local y se decide con las mismas reglas.

- **Modelos.** `qwen/qwen3-vl-235b-a22b-instruct` y, si no responde, `qwen/qwen3-vl-30b-a3b-instruct`. Qwen VL Plus ya no está en OpenRouter (comprobado el 24 de diciembre de 2026). Para usar otros, ponlos en `OPENROUTER_MODEL` separados por comas; tienen que aceptar imágenes y respuestas con esquema (*structured outputs*).
- **Cuánto se le cree.** Hasta 90 % si el nombre está en el texto que leyó en el empaque. Si no, hasta 60 %, que no basta para decir «Es este»: puede ser una suposición.
- **Lo que no está en el catálogo.** Si leyó un nombre que la app no tiene, lo dice: «En la foto parece leerse «Vibrant Leather, de Zara», que todavía no está en el catálogo». No lo afirma: a veces el modelo cree leer un nombre que no se ve.
- **Privacidad.** La foto se envía reducida a 1280 px y sin datos ocultos, como el lugar donde se tomó, y solo a proveedores que no la guardan ni entrenan con ella. La página `/foto` avisa del envío.
- **Gasto.** Unos 0,0005 dólares por foto según las tarifas publicadas. Hay un tope de 200 fotos al día entre todos (`OPENROUTER_DAILY_LIMIT`) y de 40 por conexión. Pon además un límite de gasto a la clave en OpenRouter.

Medido en el sitio publicado el 24 de diciembre de 2026, con las 24 fotos de la prueba de abajo en las que el modelo local no pone primero el perfume correcto (comprimidas al 95 %): con el respaldo acierta 21 a la primera y dice «Es este» en 14, todas bien. Casi todas tardaron entre 2 y 7 segundos; dos, 12 y 15. Las demás fotos no se repitieron con el respaldo.

## Cuánto acierta el modelo local

Medido el 24 de diciembre de 2026 con 76 fotos que usuarios subieron a [Open Beauty Facts](https://world.openbeautyfacts.org), ninguna del catálogo:

| | |
| --- | --- |
| Acierta a la primera | 56 de 76 |
| Está entre los cinco que enseña | 58 de 76 |
| Dice «Es este» | 25 veces, todas bien |

Con 24 fotos de champús, jabones y cremas nunca dijo «Es este»; en 15 respondió que no se parece a nada.

Comprimidas como las manda el navegador: 54, 59 y 25, también sin ningún error.

Los umbrales se ajustaron con esas mismas fotos, así que con otras puede ir algo peor. Falla sobre todo con cajas solas, porque el catálogo tiene fotos de frascos y ahí depende de leer la etiqueta: para eso está el respaldo. También con los 69 perfumes sin foto. SigLIP 2, cuatro veces más grande, acertó 50 en la misma prueba.

## Otro modelo

`VISION_PROVIDER` elige quién mira la foto:

| Valor | Qué hace |
| --- | --- |
| sin definir | El modelo local cuando ya se descargó |
| `local` | Lo mismo |
| `openrouter` | Solo OpenRouter: para servidores con poca memoria |
| `http` | Un servicio propio o ajeno |
| `no` | Apagada, también el respaldo |

`OPENROUTER_API_KEY` añade el respaldo a cualquiera de los tres primeros y a `http`.

### Un servicio HTTP

En `.env.local`:

```
VISION_PROVIDER=http
VISION_ENDPOINT=http://localhost:8080/identificar
VISION_TOKEN=opcional
```

La app envía la imagen como cuerpo, en PNG de hasta 1600 px y sin datos ocultos, con su `Content-Type` y `Authorization: Bearer …` si hay token, y espera hasta 20 segundos. El servicio responde:

```json
{ "guesses": [{ "house": "Lattafa", "name": "Asad", "confidence": 0.9 }] }
```

Todos los campos son opcionales. Si el modelo solo lee la etiqueta, basta con `{ "guesses": [{ "text": "LATTAFA ASAD EAU DE PARFUM" }] }`. Admite hasta 10 conjeturas.

Servicio mínimo para probar la conexión (`node servicio.mjs`). Contesta siempre lo mismo; ahí va la llamada a tu modelo:

```js
import { createServer } from "node:http";

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const image = Buffer.concat(chunks); // los bytes de la foto
  console.log(request.headers["content-type"], image.length);
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({ guesses: [{ text: "LATTAFA ASAD EAU DE PARFUM" }] }));
}).listen(8080);
```

Si el servicio está en otra máquina, `/foto` avisa de que la foto se envía a esa dirección.

### Dentro de la app

Implementa `VisionProvider` (`src/server/vision/types.ts`) y agrega su caso en `firstProvider()`, en `src/server/vision/index.ts`:

```ts
export interface VisionProvider {
  id: string;
  /** A quién se envía la foto, si sale de este servidor: la página lo avisa. */
  sendsTo?: string;
  identify(image: VisionImage, signal: AbortSignal): Promise<VisionGuess[]>;
}
```

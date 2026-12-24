import { channelSource, scanChannels } from "../src/server/videos/channels.ts";

const source = channelSource();
console.log(
  source.id === "api"
    ? "Revisando los canales con la API de YouTube…"
    : "Revisando los canales con el listado público. Con YOUTUBE_API_KEY es más fiable y llega más atrás.",
);
const { checked, failed, added } = await scanChannels({ source, full: true });
console.log(`Canales revisados: ${checked}. Con error: ${failed}. Videos nuevos: ${added}.`);
if (checked === 0) process.exitCode = 1;

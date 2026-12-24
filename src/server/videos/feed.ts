import { youtubeShort } from "./oembed.ts";
import type { ChannelSource, ShortVideo } from "./types.ts";
import { parseDate } from "./youtube.ts";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec?: string, hex?: string, name?: string) =>
    name ? (ENTITIES[name] ?? whole) : String.fromCodePoint(dec ? Number(dec) : Number.parseInt(hex!, 16)));

/** El listado público de un canal: sus 15 últimas subidas. No pide clave, pero YouTube lo deja caído a ratos. */
export const feedChannels: ChannelSource = {
  id: "feed",
  async uploads(channelId, _deep, signal) {
    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { signal });
    if (!response.ok) throw new Error(`el listado público de YouTube respondió ${response.status}`);
    const xml = await response.text();
    return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, entry]) => {
      const tag = (name: string) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(entry!)?.[1];
      const externalId = tag("yt:videoId");
      const title = tag("title");
      return externalId && title ? [{ externalId, title: decode(title), publishedAt: parseDate(tag("published")) }] : [];
    });
  },
  async details(ids, signal) {
    const shorts: ShortVideo[] = [];
    for (const id of ids) {
      const video = await youtubeShort(id, signal);
      if (!("error" in video)) shorts.push(video);
    }
    return shorts;
  },
};

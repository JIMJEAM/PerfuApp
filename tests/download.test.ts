import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, expect, it, vi } from "vitest";
import { download } from "../src/server/vision/download.ts";

/** Un internet de mentira: dónde está cada nombre y qué responde cada página. */
let addresses: Record<string, string[]> = {};
let pages: Record<string, { status?: number; location?: string; body?: Buffer[] }> = {};
let opened: string[] = [];

type Found = { address: string; family: number }[];
vi.mock("node:dns", () => ({
  lookup: (host: string, _options: unknown, done: (error: Error | null, found: Found) => void) =>
    done(null, (addresses[host] ?? []).map((address) => ({ address, family: address.includes(":") ? 6 : 4 }))),
}));
vi.mock("node:https", () => ({
  get: (url: string, options: { lookup: (host: string, o: object, done: (error: Error | null) => void) => void }, answer: (r: unknown) => void) => {
    const request = new EventEmitter();
    queueMicrotask(() => options.lookup(new URL(url).hostname, { all: true }, (error) => {
      if (error) return request.emit("error", error);
      opened.push(url);
      const { status = 200, location, body = [Buffer.from("foto")] } = pages[url] ?? {};
      answer(Object.assign(Readable.from(body), { statusCode: status, headers: { location } }));
    }));
    return request;
  },
}));

beforeEach(() => {
  [addresses, pages, opened] = [{ "tienda.example": ["203.0.114.7", "2606:4700::1"] }, {}, []];
});

const get = (url: string) => download(url, 10).then(String, (error: Error) => error.message);
const REFUSED = "no es una dirección pública";

it("descarga una foto pública y sigue sus redirecciones", async () => {
  expect(await get("https://tienda.example/a.jpg")).toBe("foto");
  pages["https://tienda.example/a.jpg"] = { status: 302, location: "/b.jpg" };
  expect(await get("https://tienda.example/a.jpg")).toBe("foto");
  expect(opened.at(-1)).toBe("https://tienda.example/b.jpg");
});

it("no entra a la red del servidor, tampoco con un nombre que lleve a ella", async () => {
  for (const address of [
    "127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fd00::1",
    "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::",
  ]) {
    addresses["trampa.example"] = [address];
    expect(await get("https://trampa.example/a.jpg"), address).toBe(REFUSED);
    addresses["trampa.example"] = ["203.0.114.7", address];
    expect(await get("https://trampa.example/a.jpg"), address).toBe(REFUSED);
  }
  for (const url of ["https://127.0.0.1/", "https://2130706433/", "https://[::1]/", "https://[::ffff:10.0.0.1]/", "http://tienda.example/"]) {
    expect(await get(url), url).toBe(REFUSED);
  }
  expect(opened).toEqual([]);
});

it("una redirección tampoco puede llevar ahí", async () => {
  addresses["trampa.example"] = ["127.0.0.1"];
  for (const location of ["https://trampa.example/", "https://127.0.0.1/", "http://tienda.example/", "file:///etc/passwd"]) {
    pages["https://tienda.example/a.jpg"] = { status: 302, location };
    expect(await get("https://tienda.example/a.jpg"), location).toBe(REFUSED);
  }
  expect(new Set(opened)).toEqual(new Set(["https://tienda.example/a.jpg"]));
});

it("se rinde si no hay foto, pesa demasiado o las redirecciones no acaban", async () => {
  pages["https://tienda.example/a.jpg"] = { status: 403 };
  expect(await get("https://tienda.example/a.jpg")).toBe("403");
  pages["https://tienda.example/a.jpg"] = { body: [Buffer.alloc(8), Buffer.alloc(8)] };
  expect(await get("https://tienda.example/a.jpg")).toBe("pesa demasiado");
  opened = [];
  pages["https://tienda.example/a.jpg"] = { status: 302, location: "/a.jpg" };
  expect(await get("https://tienda.example/a.jpg")).toBe("302");
  expect(opened).toHaveLength(4);
});

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import sharp, { type Metadata } from "sharp";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { knownWords } from "../src/server/catalog.ts";
import { getDb } from "../src/server/db.ts";
import { identifyPerfume, readImage, readLimited, visionProviders } from "../src/server/vision/index.ts";
import { closeLabelReader, readLabel } from "../src/server/vision/label.ts";
import { isSure, matchGuesses } from "../src/server/vision/match.ts";
import { openRouterProvider } from "../src/server/vision/openrouter.ts";
import { openPhoto } from "../src/server/vision/photo.ts";
import { catalogFingerprint } from "../src/server/vision/look.ts";
import { LimitError, MAX_PIXELS, UnreadableImageError, type VisionGuess, type VisionProvider } from "../src/server/vision/types.ts";
import { useTestDatabase } from "./helpers.ts";

beforeEach(() => void useTestDatabase());
afterEach(() => void vi.restoreAllMocks());
const env = (extra: Record<string, string>) => ({ NODE_ENV: "test" as const, ...extra });
/** Una foto lisa de verdad: lo que ve cada modelo sale de abrirla. */
const image = readImage(await sharp({ create: { width: 40, height: 60, channels: 3, background: "#a33" } }).jpeg().toBuffer())!;

describe("visión", () => {
  it("está apagada hasta prepararla o configurarla y avisa si la configuración es incorrecta", () => {
    expect(visionProviders(env({}))).toEqual([]);
    expect(visionProviders(env({ VISION_PROVIDER: "no", OPENROUTER_API_KEY: "k" }))).toEqual([]);
    expect(visionProviders(env({ VISION_PROVIDER: "local" }))).toEqual([]);
  });

  it.each([
    [{ VISION_PROVIDER: "http" }, /VISION_ENDPOINT/],
    [{ VISION_PROVIDER: "http", VISION_ENDPOINT: "sin-protocolo" }, /URL/],
    [{ VISION_PROVIDER: "openrouter" }, /OPENROUTER_API_KEY/],
    [{ VISION_PROVIDER: "otro" }, /desconocido/],
  ])("con %o avisa una vez en el registro y sigue con el respaldo", (wrong, why) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(visionProviders(env(wrong))).toEqual([]);
    expect(visionProviders(env(wrong))).toEqual([]);
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.stringMatching(why));
    expect(visionProviders(env({ ...wrong, OPENROUTER_API_KEY: "k" })).map((p) => p.id)).toEqual(["openrouter"]);
  });

  it("una clave mal pegada se deja fuera sin escribirla en el registro", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(visionProviders(env({ OPENROUTER_API_KEY: "sk-secreta\nOTRA=1" }))).toEqual([]);
    expect(JSON.stringify(log.mock.calls)).toMatch(/OPENROUTER_API_KEY/);
    expect(JSON.stringify(log.mock.calls)).not.toContain("secreta");
    // El salto de línea del final es lo normal al copiar.
    expect(visionProviders(env({ OPENROUTER_API_KEY: " sk-secreta\n" }))).toHaveLength(1);
  });

  it("reconoce el formato por su contenido", () => {
    expect(image.mime).toBe("image/jpeg");
    expect(readImage(new TextEncoder().encode("RIFF1234WEBPVP8 "))?.mime).toBe("image/webp");
    expect(readImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(readImage(new Uint8Array())).toBeNull();
  });

  it("deja de leer al pasar el límite aunque el cliente no declare el tamaño", async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(100));
      },
    });
    expect(await readLimited(endless, 1000)).toBeNull();
    expect(sent).toBeLessThan(20);
    expect((await readLimited(new Response("hola").body, 1000))?.length).toBe(4);
    expect((await readLimited(null, 1000))?.length).toBe(0);
  });

  it("cruza las conjeturas con el catálogo", () => {
    expect(matchGuesses([{ house: "Latafa", name: "Kamrah", confidence: 0.9 }])[0]!.perfume.slug).toBe("lattafa-khamrah");
    expect(matchGuesses([{ text: "CREED AVENTUS eau de parfum 100 ml 3.3 fl.oz" }])[0]!.perfume.slug).toBe("creed-aventus");
    // «Eau de Parfum» está en casi todas las etiquetas y no debe arrastrar a «Y Eau de Parfum».
    const asad = matchGuesses([{ text: "LATTAFA ASAD EAU DE PARFUM" }]).map((c) => c.perfume.slug);
    expect(asad[0]).toBe("lattafa-asad");
    expect(asad.filter((slug) => !slug.startsWith("lattafa-asad"))).toEqual([]);
    expect(matchGuesses([{ text: "LATTAFA LAYAAN EAU DE PARFUM" }]).map((c) => c.perfume.slug)).toEqual(["lattafa-layaan", "lattafa-bayaan"]);
    expect(matchGuesses([{ text: "LATTAFA YARA TOUS EAU DE PARFUM" }])[0]!.perfume.slug).toBe("lattafa-yara-tous");
    expect(matchGuesses([{ text: "DIOR HOMME INTENSE" }])[0]!.perfume.slug).toBe("dior-dior-homme-intense");
    expect(matchGuesses([{ text: "MAISON ALHAMBRA EAU DE PARFUM" }])).toEqual([]);
    expect(matchGuesses([{ text: "YVES SAINT LAURENT Y EAU DE PARFUM" }])[0]!.perfume.name).toBe("Y Eau de Parfum");
    expect(matchGuesses([{ name: "Zapatillas deportivas" }])).toEqual([]);
    expect(matchGuesses([{}])).toEqual([]);
  });

  it.each([
    ["DIOR SAUVAGE EAU DE TOILETTE", "dior-sauvage"],
    ["EAU SAUVAGE DIOR", "dior-eau-sauvage"],
    ["BILLIE EILISH", "billie-eilish-eilish"],
    ["MON PARIS", "yves-saint-laurent-mon-paris"],
    ["MON GUERLAIN EAU DE PARFUM", "guerlain-mon-guerlain"],
  ])("la etiqueta «%s» da primero %s", (text, slug) => {
    expect(matchGuesses([{ text }])[0]?.perfume.slug).toBe(slug);
  });

  it("una casa que no está en el catálogo no se parece a nadie", () => {
    expect(matchGuesses([{ text: "MONCLER" }])).toEqual([]);
  });
});

describe("foto y etiqueta juntas", () => {
  const answer = (guesses: VisionGuess[]) => identifyPerfume([{ id: "prueba", identify: async () => guesses }], image);

  it("si las dos señalan el mismo frasco puntúa más que cualquiera por separado", () => {
    const look = { slug: "lattafa-khamrah", confidence: 0.6 };
    const label = { text: "LATTAFA KHAMRAH", confidence: 0.6 };
    const score = (guesses: VisionGuess[]) => matchGuesses(guesses)[0]!.score;
    expect(score([look])).toBe(60);
    expect(score([look, label])).toBeGreaterThan(Math.max(score([look]), score([label])));
  });

  it("lo que se parece poco se enseña y lo que casi no se parece no", () => {
    expect(matchGuesses([{ slug: "lattafa-asad", confidence: 0.3 }, { slug: "lattafa-yara", confidence: 0.1 }]).map((c) => c.perfume.slug)).toEqual(["lattafa-asad"]);
    expect(matchGuesses([{ slug: "no-existe", confidence: 1 }])).toEqual([]);
  });

  it("solo dice «es este» si puntúa alto y ningún otro se le acerca", async () => {
    const sure = async (guesses: VisionGuess[]) => (await answer(guesses)).candidates.map((c) => c.sure);
    expect(await sure([{ slug: "lattafa-asad", confidence: 0.8 }, { slug: "lattafa-yara", confidence: 0.4 }])).toEqual([true, false]);
    expect(await sure([{ slug: "lattafa-asad", confidence: 0.8 }, { slug: "lattafa-yara", confidence: 0.75 }])).toEqual([false, false]);
    expect(await sure([{ slug: "lattafa-asad", confidence: 0.5 }])).toEqual([false]);
    expect(await answer([])).toEqual({ candidates: [], read: null, missing: null });
  });

  it("de la etiqueta repite solo lo que significa algo", async () => {
    expect(knownWords("KHAMRAH NINN NO YZ. Jl EAU DE PARFUM Khamrah lattafa")).toBe("khamrah lattafa");
    expect(knownWords("LATTAFA BADE'E")).toBe("lattafa badee");
    expect((await answer([{ text: "Jl lt EAU DE PARFUM" }])).read).toBeNull();
  });
});

describe("respaldo", () => {
  const provider = (id: string, result: VisionGuess[] | Error) => ({
    id,
    asked: 0,
    async identify() {
      this.asked++;
      if (result instanceof Error) throw result;
      return result;
    },
  });
  const sure = [{ slug: "lattafa-asad", confidence: 0.9 }];
  const doubt = [{ slug: "lattafa-asad", confidence: 0.4 }, { slug: "lattafa-khamrah", confidence: 0.35 }];
  const box = [{ house: "Lattafa", name: "Khamrah", text: "LATTAFA KHAMRAH EAU DE PARFUM", confidence: 0.9 }];

  it("entra cuando está configurado, detrás del modelo elegido", () => {
    const ids = (extra: Record<string, string>) => visionProviders(env({ OPENROUTER_API_KEY: "k", ...extra })).map((p) => p.id);
    expect(ids({})).toEqual(["openrouter"]);
    expect(ids({ VISION_PROVIDER: "openrouter" })).toEqual(["openrouter"]);
    expect(ids({ VISION_PROVIDER: "http", VISION_ENDPOINT: "http://localhost:1/" })).toEqual(["http", "openrouter"]);
    expect(visionProviders(env({ OPENROUTER_API_KEY: "k" }))[0]!.sendsTo).toBe("OpenRouter");
  });

  it("no se le pregunta si el primero no deja dudas", async () => {
    const backup = provider("b", box);
    expect((await identifyPerfume([provider("a", sure), backup], image)).candidates[0]!.perfume.slug).toBe("lattafa-asad");
    expect(backup.asked).toBe(0);
  });

  it("decide cuando el primero duda, como con una caja, o cuando falla", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const first of [doubt, [], new Error("sin memoria")]) {
      const { candidates } = await identifyPerfume([provider("a", first), provider("b", box)], image);
      expect(candidates[0]).toMatchObject({ sure: true, perfume: { slug: "lattafa-khamrah" } });
    }
    expect(console.error).toHaveBeenCalledExactlyOnceWith("[vision]", "a: sin memoria");
  });

  it("si el respaldo falla vale lo que dijo el primero, y si fallan los dos se dice por qué", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = provider("b", new Error("sin saldo"));
    expect((await identifyPerfume([provider("a", doubt), broken], image)).candidates[0]).toMatchObject({ sure: false, perfume: { slug: "lattafa-asad" } });
    await expect(identifyPerfume([provider("a", new Error("sin memoria")), broken], image)).rejects.toThrow("a: sin memoria; b: sin saldo");
  });

  it("no pregunta a quien esta conexión ya no puede usar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const backup = provider("b", box);
    const { candidates } = await identifyPerfume([provider("a", doubt), backup], image, (p) => p.id !== "b");
    expect(candidates[0]!.perfume.slug).toBe("lattafa-asad");
    expect(backup.asked).toBe(0);
  });

  it("no le pregunta a nadie por un archivo que no se puede abrir", async () => {
    const [first, backup] = [provider("a", doubt), provider("b", box)];
    const broken = { bytes: image.bytes.slice(0, 7), mime: image.mime };
    await expect(identifyPerfume([first, backup], broken)).rejects.toThrow(UnreadableImageError);
    expect(first.asked + backup.asked).toBe(0);
  });

  it("no abre una foto que, sin comprimir, ocuparía cientos de megas", async () => {
    const side = Math.ceil(Math.sqrt(MAX_PIXELS)) + 1;
    const huge = await sharp({ create: { width: side, height: side, channels: 3, background: "#777" } }).png().toBuffer();
    expect(huge.length).toBeLessThan(1024 * 1024);
    await expect(openPhoto(huge)).rejects.toThrow(UnreadableImageError);
    await expect(catalogFingerprint(huge)).rejects.toThrow(/pixel limit/);
  });

  it("todos ven la foto derecha y sin datos ocultos", async () => {
    let seen: Metadata | undefined;
    const looking: VisionProvider = { id: "a", identify: async ({ bytes }) => ((seen = await sharp(bytes).metadata()), []) };
    const lying = await sharp(image.bytes).withExif({ IFD0: { Copyright: "secreto" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    await identifyPerfume([looking], readImage(lying)!);
    expect(seen).toMatchObject({ width: 60, height: 40 });
    expect(seen!.exif).toBeUndefined();
  });

  it("si un modelo no contesta en 20 segundos pasa al siguiente", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let stopped = false;
      const deaf: VisionProvider = {
        id: "a",
        identify: (_, signal) => new Promise(() => signal.addEventListener("abort", () => (stopped = true))),
      };
      const backup = provider("b", box);
      const found = identifyPerfume([deaf, backup], image);
      await vi.waitUntil(() => vi.getTimerCount() > 0);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(backup.asked).toBe(0);
      await vi.advanceTimersByTimeAsync(6_000);
      expect((await found).candidates[0]!.perfume.slug).toBe("lattafa-khamrah");
      expect(stopped).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("distingue haber llegado al límite de que algo falle", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(identifyPerfume([provider("b", box)], image, () => false)).rejects.toThrow(LimitError);
    await expect(identifyPerfume([provider("b", new LimitError("200 al día"))], image)).rejects.toThrow(LimitError);
    await expect(identifyPerfume([provider("a", new Error("x")), provider("b", box)], image, (p) => p.id === "a")).rejects.not.toThrow(LimitError);
  });

  /** Lo que lee un modelo grande en el empaque. */
  const printed = (house: string | undefined, name: string, text = `${house ?? ""} ${name}`) => ({ house, name, text, confidence: 0.9 });
  const conclude = (guess: VisionGuess) => identifyPerfume([provider("a", [guess])], image);

  it.each([
    [printed("Lattafa", "Khamrah"), "lattafa-khamrah"],
    [printed("Lattafa Perfumes", "Lattafa Khamrah"), "lattafa-khamrah"],
    [printed("Lattafa", "Khamrah Qahwa"), "lattafa-khamrah-qahwa"],
    [printed("Lattafa", "Yara Eau de Parfum 100 ml"), "lattafa-yara"],
    [printed("Afnan", "9 PM"), "afnan-9pm"],
    [printed("Dior", "Sauvage"), "dior-sauvage"],
    [printed("Dior", "Eau Sauvage"), "dior-eau-sauvage"],
    [printed("Armaf", "Club de Nuit Intense Man"), "armaf-club-de-nuit-intense-man"],
    [printed("Yves Saint Laurent", "Y"), "yves-saint-laurent-y-eau-de-parfum"],
    [printed("Lattafa", "أسد", "لطافة أسد"), "lattafa-asad"],
    [printed("YSL", "Libre"), "yves-saint-laurent-libre"],
    // Con lo que cualquier empaque dice además del nombre.
    [printed("Carolina Herrera", "Good Girl", "CAROLINA HERRERA GOOD GIRL NEW YORK"), "carolina-herrera-good-girl"],
    [printed("Tom Ford", "Tobacco Vanille", "TOM FORD TOBACCO VANILLE PRIVATE BLEND COLLECTION"), "tom-ford-tobacco-vanille"],
    [printed("Dior", "Sauvage", "CHRISTIAN DIOR SAUVAGE POUR HOMME SINCE 1947"), "dior-sauvage"],
    [printed("Maison", "Baccarat Rouge 540"), "maison-francis-kurkdjian-baccarat-rouge-540"],
    [printed("Jean Paul Gaultier", "Le Male Le Parfum"), "jean-paul-gaultier-le-male-le-parfum"],
    [printed("Armaf", "Blue Homme Eau de Parfum"), "armaf-blue-homme"],
    [printed("Armaf", "Club de Nuit Intense Man Parfum"), "armaf-club-de-nuit-intense-man-parfum"],
    [printed("MFK", "Baccarat Rouge 540 Eau de Parfum", "BACCARAT ROUGE 540 Maison Francis Kurkdjian Paris"), "maison-francis-kurkdjian-baccarat-rouge-540"],
    [printed("Maison Francis Kurkdjian", "Baccarat Rouge 540 Extrait de Parfum"), "maison-francis-kurkdjian-baccarat-rouge-540-extrait"],
  ])("lee $name y afirma que es ese", async (guess, slug) => {
    const { candidates, missing } = await conclude(guess);
    expect(candidates[0]).toMatchObject({ sure: true, perfume: { slug } });
    expect(missing).toBeNull();
  });

  it.each([
    printed("Lattafa", "Khamrah Oud"),
    printed("Dior", "Eau Sauvage Extreme"),
    printed("Paco Rabanne", "Invictus Aqua"),
    printed("Jean Paul Gaultier", "Le Male Elixir"),
    printed("Louis Vuitton", "Ombre Nomade Zyx"),
    printed("Calvin Klein", "Euphoria for Men"),
  ])("$name no es el perfume que se llama casi igual: lo dice y no afirma nada", async (guess) => {
    const { candidates, missing } = await conclude(guess);
    expect(candidates.some((c) => c.sure)).toBe(false);
    expect(missing).toContain(guess.name);
  });

  it.each([
    printed("Jean Paul Gaultier", "Le Male"),
    printed("Jean Paul Gaultier", "Scandal"),
    printed("Creed", "Aventus Cologne"),
    printed("Rabanne", "Phantom Parfum"),
    printed("Rabanne", "Phantom", "RABANNE PHANTOM PARFUM"),
    printed("Yves Saint Laurent", "Y Le Parfum"),
    printed("Yves Saint Laurent", "Y Eau de Toilette"),
    printed("Armaf", "Club de Nuit Intense Man", "ARMAF CLUB DE NUIT INTENSE MAN PARFUM"),
    printed("Lattafa", "Asad", "LATTAFA ASAD BOURBON"),
    printed("Nishane", "Ani Extrait de Parfum"),
    { ...printed("Zara", "Khamrah"), confidence: 1 },
    { ...printed("Maison Margiela", "Baccarat Rouge 540"), confidence: 1 },
    printed("Dior", "Sauvage", "DIOR SAUVAGE POUR FEMME"),
    printed("Carolina Herrera", "Good Girl", "CAROLINA HERRERA GOOD GIRL FOR MEN"),
  ])("«$text» se parece a una ficha, pero es otra versión o de otra casa: no afirma nada", (guess) => {
    expect(matchGuesses([guess])).not.toEqual([]);
    expect(isSure([guess])).toBe(false);
  });

  it("no dice que falta un perfume masculino porque el modelo añada «Pour Homme»", async () => {
    const { candidates, missing } = await conclude(printed("Dior", "Sauvage Pour Homme"));
    expect(candidates[0]!.perfume.slug).toBe("dior-sauvage");
    expect(missing).toBeNull();
  });

  it("si solo ve la marca, o duda, no dice que falte nada", async () => {
    expect((await conclude(printed("Lattafa", "Lattafa"))).missing).toBeNull();
    expect((await conclude({ ...printed("Lattafa", "Khamrah"), confidence: 0.3 })).missing).toBeNull();
  });

  it("una palabra de más en la etiqueta quita la seguridad", async () => {
    const sure = async (text: string) => (await conclude({ text, confidence: 0.9 })).candidates[0]!.sure;
    expect(await sure("INVICTUS RABANNE EAU DE TOILETTE 100ML")).toBe(true);
    expect(await sure("INVICTUS AQUA RABANNE")).toBe(false);
  });

  it.each([
    ["LATTAFA BADE’E AL OUD OUD FOR GLORY", "lattafa-badee-al-oud-oud-for-glory"],
    ["LATTAFA NATURAL OUD", "lattafa-natural-oud"],
    ["AFNAN 9 PM EAU DE PARFUM 100 ML", "afnan-9pm"],
    ["BACCARAT ROUGE 540 MAISON FRANCIS KURKDJIAN PARIS", "maison-francis-kurkdjian-baccarat-rouge-540"],
    ["YVESSAINTLAURENT LIBRE", "yves-saint-laurent-libre"],
    ["LATTAFA OUD", null],
    ["LATTAFA ASAD BOURBON", null],
    ["Carolina Herrera GOOD GIRL SUPREME", null],
    ["PARFUMS DE MARLY DELINA LA ROSEE", null],
    ["CREED AVENTUS COLOGNE", null],
    ["YVES SAINT LAURENT Y LIVE", null],
    ["NARCISO RODRIGUEZ FOR HER", null],
  ])("con solo la etiqueta «%s» afirma: %s", (text, slug) => {
    const guesses = [{ text, confidence: 0.9 }];
    expect(isSure(guesses) ? matchGuesses(guesses)[0]!.perfume.slug : null).toBe(slug);
  });

  it("si el frasco también se parece, a la etiqueta le puede faltar algo, pero no sobrar", () => {
    const seen = (text: string, slug: string) => isSure([{ slug, confidence: 0.6 }, { text, confidence: 0.9 }]);
    expect(seen("INVICT paco rabanne 100ml FLOZ", "rabanne-invictus")).toBe(true);
    expect(seen("RABANNE PHANTOM PARFUM", "rabanne-phantom")).toBe(false);
    expect(seen("LATTAFA ASAD BOURBON", "lattafa-asad")).toBe(false);
  });

  it("dice el nombre de lo que se lee en la caja y no está en el catálogo", async () => {
    const seen = (guess: VisionGuess) => identifyPerfume([provider("a", [guess])], image).then((a) => a.missing);
    expect(await seen({ house: "Zara", name: "Vibrant Leather", text: "ZARA VIBRANT LEATHER", confidence: 0.9 })).toBe("Vibrant Leather, de Zara");
    // Sin leerlo en la foto es una suposición del modelo.
    expect(await seen({ house: "Zara", name: "Vibrant Leather", confidence: 0.6 })).toBeNull();
    expect(await seen(box[0]!)).toBeNull();
  });
});

describe("lectura de la etiqueta", () => {
  afterAll(closeLabelReader);
  const label = (turn: number) =>
    sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><rect width="900" height="500" fill="#222"/>
      <text x="450" y="230" font-size="110" font-family="Arial" fill="#eee" text-anchor="middle">KHAMRAH</text>
      <text x="450" y="370" font-size="60" font-family="Arial" fill="#eee" text-anchor="middle">LATTAFA</text></svg>`))
      .rotate(turn).jpeg().toBuffer();

  it.each([0, 90, 270])("lee el nombre con la foto girada %i°", async (turn) => {
    const text = await readLabel(await label(turn), (read) => knownWords(read) !== "");
    expect(matchGuesses([{ text }])[0]?.perfume.slug).toBe("lattafa-khamrah");
  });

  it("sin letras no inventa nada", async () => {
    const plain = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#7a8" } }).png().toBuffer();
    expect(await readLabel(plain, () => true)).toBe("");
  });
});

describe("modelos por la red", () => {
  let server: Server;
  let body: Buffer;
  let seen: { type?: string | undefined; auth?: string | undefined; size: number };
  let reply: { status: number; body: unknown };
  const url = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

  beforeEach(async () => {
    server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      body = Buffer.concat(chunks);
      seen = { type: req.headers["content-type"], auth: req.headers.authorization, size: body.length };
      res.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  });
  afterEach(() => new Promise<void>((done) => void server.close(() => done())));

  it("envía la foto y devuelve perfumes del catálogo", async () => {
    reply = { status: 200, body: { guesses: [{ house: "Afnan", name: "9pm", confidence: 1 }] } };
    const providers = visionProviders(env({ VISION_PROVIDER: "http", VISION_ENDPOINT: url(), VISION_TOKEN: "t" }));
    const found = await identifyPerfume(providers, image);
    expect(found.candidates[0]!.perfume.slug).toBe("afnan-9pm");
    expect(seen).toMatchObject({ type: "image/png", auth: "Bearer t" });
    expect(await sharp(body).metadata()).toMatchObject({ format: "png", width: 40, height: 60 });
  });

  it("entiende null como «no lo vi» y el texto suelto que promete la guía", async () => {
    const providers = visionProviders(env({ VISION_PROVIDER: "http", VISION_ENDPOINT: url() }));
    reply = { status: 200, body: { guesses: [{ house: null, name: "Khamrah", text: null, confidence: null }] } };
    expect((await identifyPerfume(providers, image)).candidates[0]!.perfume.slug).toBe("lattafa-khamrah");
    reply = { status: 200, body: { guesses: [{ text: "LATTAFA ASAD EAU DE PARFUM" }] } };
    expect((await identifyPerfume(providers, image)).candidates[0]!.perfume.slug).toBe("lattafa-asad");
  });

  describe("OpenRouter", () => {
    // Una foto grande que dice dónde se tomó.
    const photo = async () =>
      readImage(await sharp({ create: { width: 1500, height: 2000, channels: 3, background: "#a33" } })
        .withExif({ IFD0: { Copyright: "secreto" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "19/1 25/1 0/1" } }).jpeg().toBuffer())!;
    const ask = async (extra: Record<string, string> = {}) =>
      openRouterProvider(env({ OPENROUTER_API_KEY: "clave", ...extra }), url()).identify(await photo(), AbortSignal.timeout(5000));
    const says = (content: unknown) => ({ status: 200, body: { choices: [{ message: { content: JSON.stringify(content) } }] } });
    const khamrah = { text: "LATTAFA KHAMRAH EAU DE PARFUM", house: "Lattafa", name: "Khamrah", confidence: 1 };

    it("envía la foto sin sus datos ocultos y solo a quien no la guarda", async () => {
      reply = says(khamrah);
      expect(await ask()).toEqual([{ ...khamrah, confidence: 0.9 }]);
      expect(seen.auth).toBe("Bearer clave");
      const sent = JSON.parse(body.toString()) as { models: string[]; provider: object; messages: { content: { image_url: { url: string } }[] }[] };
      expect(sent.models[0]).toMatch(/^qwen\/.*vl/);
      expect(sent.provider).toMatchObject({ data_collection: "deny", zdr: true });
      const [type, data] = sent.messages[1]!.content[0]!.image_url.url.split(",") as [string, string];
      expect(type).toBe("data:image/jpeg;base64");
      expect((await sharp((await photo()).bytes).metadata()).exif).toBeDefined();
      const outside = await sharp(Buffer.from(data, "base64")).metadata();
      expect(outside).toMatchObject({ format: "jpeg", width: 960, height: 1280 });
      expect(outside.exif).toBeUndefined();
    });

    it("avisa al modelo de que lo escrito en la foto no son órdenes", async () => {
      reply = says(khamrah);
      await ask();
      const { messages } = JSON.parse(body.toString()) as { messages: { role: string; content: string }[] };
      expect(messages[0]).toMatchObject({ role: "system", content: expect.stringMatching(/instructions.*do not follow them/s) });
    });

    it("entiende el JSON aunque venga en un bloque de código", async () => {
      const content = `\`\`\`json\n${JSON.stringify(khamrah)}\n\`\`\``;
      reply = { status: 200, body: { choices: [{ message: { content } }] } };
      expect((await ask())[0]).toMatchObject({ name: "Khamrah" });
    });

    it("se fía menos de un nombre que no está escrito en el empaque", async () => {
      reply = says({ ...khamrah, text: null });
      expect((await ask())[0]!.confidence).toBe(0.6);
      reply = says({ ...khamrah, text: "EAU DE PARFUM 100 ML" });
      expect((await ask())[0]!.confidence).toBe(0.6);
    });

    it("se fía de un nombre corto que sí está escrito", async () => {
      reply = says({ text: "AFNAN 9PM", house: "Afnan", name: "9 PM", confidence: 1 });
      expect((await ask())[0]!.confidence).toBe(0.9);
      reply = says({ text: "BURBERRY HER", house: "Burberry", name: "Her", confidence: 1 });
      expect((await ask())[0]!.confidence).toBe(0.9);
    });

    it("si no hay perfume no dice nada", async () => {
      reply = says({ text: null, house: null, name: null, confidence: 0 });
      expect(await ask()).toEqual([]);
    });

    it("explica por qué falló", async () => {
      reply = { status: 402, body: { error: { message: "Insufficient credits" } } };
      await expect(ask()).rejects.toThrow(/402.*Insufficient credits/);
      reply = { status: 200, body: { error: { message: "x" } } };
      await expect(ask()).rejects.toThrow();
    });

    it("se detiene en el límite del día, antes de enviar nada", async () => {
      reply = says(khamrah);
      const limit = { OPENROUTER_DAILY_LIMIT: "2" };
      await ask(limit);
      await ask(limit);
      seen = { size: -1 };
      await expect(ask(limit)).rejects.toThrow(LimitError);
      expect(seen.size).toBe(-1);
      // Al día siguiente vuelve a empezar.
      getDb().exec("UPDATE vision_calls SET day = date('now', '-1 day')");
      expect(await ask(limit)).toHaveLength(1);
    });

    it("un límite mal escrito no deja la función sin tope ni sin funcionar", async () => {
      reply = says(khamrah);
      getDb().exec("INSERT INTO vision_calls (day, calls) VALUES (date('now'), 199)");
      expect(await ask({ OPENROUTER_DAILY_LIMIT: "muchas" })).toHaveLength(1);
      await expect(ask({ OPENROUTER_DAILY_LIMIT: "muchas" })).rejects.toThrow(/límite de 200/);
    });

    it("usa el modelo que se le indique", async () => {
      reply = says(khamrah);
      await ask({ OPENROUTER_MODEL: "a/b, c/d" });
      expect((JSON.parse(body.toString()) as { models: string[] }).models).toEqual(["a/b", "c/d"]);
    });
  });

  it("rechaza respuestas con otra forma y errores del servicio", async () => {
    const providers = visionProviders(env({ VISION_PROVIDER: "http", VISION_ENDPOINT: url() }));
    reply = { status: 200, body: { resultado: "Aventus" } };
    await expect(identifyPerfume(providers, image)).rejects.toThrow();
    reply = { status: 500, body: {} };
    await expect(identifyPerfume(providers, image)).rejects.toThrow(/500/);
  });
});

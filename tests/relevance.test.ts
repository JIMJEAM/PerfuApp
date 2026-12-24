import { describe, expect, it } from "vitest";
import { ALIASES, NEEDS_HOUSE, WHOLE_NAME } from "../data/aliases.ts";
import { VIDEOS } from "../data/videos.ts";
import { catalogEntries, perfumesIn } from "../src/server/videos/match.ts";
import { mentionsPerfume } from "../src/server/videos/relevance.ts";
import { useTestDatabase } from "./helpers.ts";

const catalog = catalogEntries(useTestDatabase());
const bySlug = new Map(catalog.map((p) => [p.slug, p]));
const slugsIn = (title: string) => perfumesIn(title, catalog).map((p) => p.slug).sort();
const about = (title: string, slug: string) => {
  const perfume = bySlug.get(slug);
  if (!perfume) throw new Error(`No existe ${slug}`);
  return mentionsPerfume(title, perfume);
};

describe("títulos de video", () => {
  it.each([
    ["Althaïr vs Liquid Brun", "parfums-de-marly-althair"],
    ["Top 5 perfumes árabes #liquidbrun", "fragrance-world-liquid-brun"],
    ["Mi nuevo favorito #lattafakhamrah", "lattafa-khamrah"],
    ["Haramain L’ Aventure, mejor que Aventus?", "al-haramain-laventure"],
    ["Badee Al Oud Sublime review", "lattafa-badee-al-oud-sublime"],
    ["Alhambra B.A.D. Femme review", "maison-alhambra-bad-femme"],
    ["Afnan 9 PM review", "afnan-9pm"],
    ["Afnan 9pm", "afnan-9pm"],
    ["#afnan9pm", "afnan-9pm"],
    ["Rasasi Hawas, ¿vale la pena?", "rasasi-hawas-for-him"],
    ["Rasasi La Yuqawam review", "rasasi-la-yuqawam-pour-homme"],
    ["Lattafa Oud for Glory", "lattafa-badee-al-oud-oud-for-glory"],
    ["Armaf Club de Nuit Intense", "armaf-club-de-nuit-intense-man"],
    ["Louis Vuitton Immensité", "louis-vuitton-limmensite"],
    ["Dior Sauvage Elixir", "dior-sauvage"],
    ["YSL Y EDP review", "yves-saint-laurent-y-eau-de-parfum"],
    ["ysl y edp", "yves-saint-laurent-y-eau-de-parfum"],
    ["Yves Saint Laurent Y Eau de Parfum", "yves-saint-laurent-y-eau-de-parfum"],
    ["Y EDP de YSL", "yves-saint-laurent-y-eau-de-parfum"],
    ["MI FAVORITO: YSL Y", "yves-saint-laurent-y-eau-de-parfum"],
    ["Y de Yves Saint Laurent reseña", "yves-saint-laurent-y-eau-de-parfum"],
    ["Perfume Y de YSL", "yves-saint-laurent-y-eau-de-parfum"],
    ["El mejor dupe de Oud Wood", "tom-ford-oud-wood"],
    ["Amber Oud Ruby vs Gold Edition: ¿cuál es mejor?", "al-haramain-amber-oud-gold-edition"],
    ["Eden de Kayali: Juicy Apple huele a verano", "kayali-eden-juicy-apple"],
    ["Amber Oud Gold de Al Haramain", "al-haramain-amber-oud-gold-edition"],
    ["MFK Baccarat Rouge review", "maison-francis-kurkdjian-baccarat-rouge-540"],
    ["El mejor dupe de Altaïr de Parfums de Marly", "parfums-de-marly-althair"],
    ["Rasasi Hawas for Him vs Hawas for Her", "rasasi-hawas-for-him"],
  ])("«%s» habla de %s", (title, slug) => expect(about(title, slug)).toBe(true));

  it.each([
    ["Lattafa Yara review", "lattafa-khamrah"],
    ["Khamrah review", "lattafa-khamrah-qahwa"],
    ["Amber Oud Gold Edition review", "al-haramain-amber-oud-ruby-edition"],
    ["Bade'e Al Oud Sublime review", "lattafa-badee-al-oud-oud-for-glory"],
    ["Dior Homme vs Femme", "maison-alhambra-bad-femme"],
    ["Songs to play tonight", "parfums-de-marly-layton"],
    ["Top 9 perfumes para usar en la PM", "afnan-9pm"],
    ["Armaf Club de Nuit Intense Woman", "armaf-club-de-nuit-intense-man"],
    ["Rasasi Hawas for Her", "rasasi-hawas-for-him"],
    ["Dior Sauvage Eau de Parfum", "yves-saint-laurent-y-eau-de-parfum"],
    ["Sauvage y Aventus: comparativa", "yves-saint-laurent-y-eau-de-parfum"],
    ["Los mejores perfumes de YSL y Dior", "yves-saint-laurent-y-eau-de-parfum"],
    ["LOS MEJORES PERFUMES DE YSL Y DIOR", "yves-saint-laurent-y-eau-de-parfum"],
    ["Yves Saint Laurent y Armani", "yves-saint-laurent-y-eau-de-parfum"],
    ["Good vibes: perfumes for girl", "carolina-herrera-good-girl"],
    ["Woody perfumes: oud, sándalo y cedro", "maison-alhambra-woody-oud"],
    ["Oud, notas de wood y ámbar", "tom-ford-oud-wood"],
    ["Los perfumes de Dior y de YSL", "yves-saint-laurent-y-eau-de-parfum"],
    ["LOS PERFUMES DE DIOR Y DE YSL", "yves-saint-laurent-y-eau-de-parfum"],
    ["Lattafa Badee Al Oud Honor and Glory", "lattafa-badee-al-oud-oud-for-glory"],
  ])("«%s» no habla de %s", (title, slug) => expect(about(title, slug)).toBe(false));

  it("reconoce todos los videos elegidos a mano, y solo sus perfumes", () => {
    const missed = VIDEOS.flatMap(([, , , title, slugs]) => slugs.filter((s) => !about(title, s)).map((s) => `${s} ← ${title}`));
    expect(missed).toEqual([]);
    const extra = VIDEOS.flatMap(([, , , title, slugs]) => slugsIn(title).filter((s) => !slugs.includes(s)).map((s) => `${s} ← ${title}`));
    expect(extra).toEqual([]);
  });

  it.each([
    "Mi primo se compró un perfume árabe", "Perfume libre de alcohol", "La nota de salida de este perfume es increíble",
    "Rosa, vainilla y café intense: mi favorito", "La Vie Est Belle de Lancôme, reseña", "Le Male de Jean Paul Gaultier",
    "El amor de mi vida: amor y perfume", "Narciso Rodriguez For Her, el clásico",
    "Vetiver, la nota del verano", "Duro 12 horas en mi piel", "Valentino Born in Roma, ¿vale la pena?",
    "Valentino Donna Born in Roma Coral Fantasy", "Agua de rosas casera", "La belleza de los perfumes árabes",
    "¿Perfume de Dior o de Lancôme?", "EL MEJOR PERFUME DE YSL O DE LANCÔME",
    "Perfumes para el mes del orgullo pride", "Olivia Rodrigo y su perfume favorito", "Atlas de los perfumes árabes",
    "Panthère de Cartier vs Dior Homme", "El artista no. 1 del perfume", "Maison Alhambra: los mejores del año",
    "Lattafa Pride vs Maison Alhambra: ¿qué casa es mejor?", "Precious Pink de Afnan",
  ])("«%s» no nombra ningún perfume del catálogo", (title) => expect(slugsIn(title)).toEqual([]));

  it.each([
    ["Libre de YSL, reseña", ["yves-saint-laurent-libre"]],
    ["Good Girl Gone Bad de Kilian", ["kilian-good-girl-gone-bad"]],
    ["Good Girl vs Good Girl Gone Bad de Kilian", ["carolina-herrera-good-girl", "kilian-good-girl-gone-bad"]],
    ["#goodgirlgonebad de Kilian", ["kilian-good-girl-gone-bad"]],
    ["Eau Sauvage de Dior", ["dior-eau-sauvage"]],
    ["Dior Sauvage Eau de Parfum", ["dior-sauvage"]],
    ["Ultra Male vs Le Male Elixir", ["jean-paul-gaultier-ultra-male"]],
    ["Le Male Le Parfum, el mejor de la línea", ["jean-paul-gaultier-le-male-le-parfum"]],
    ["Mandarin Sky de Armaf huele a Scandal", ["armaf-odyssey-mandarin-sky"]],
    ["Born in Roma Coral Fantasy de Valentino", ["valentino-uomo-born-in-roma-coral-fantasy"]],
    ["Narciso de Narciso Rodriguez", ["narciso-rodriguez-narciso"]],
    ["Marfa de Memo", ["memo-paris-marfa"]],
    ["Khamrah: la belleza hecha perfume", ["lattafa-khamrah"]],
    ["JPG La Belle reseña", ["jean-paul-gaultier-la-belle"]],
    ["Ô de Lancôme, un clásico", ["lancome-o-de-lancome"]],
    ["YSL Black Opium Y Good Girl: ¿Cuál Es Mejor?", ["carolina-herrera-good-girl", "yves-saint-laurent-black-opium"]],
    ["YSL Mon Paris Y Libre: Comparativa", ["yves-saint-laurent-libre", "yves-saint-laurent-mon-paris"]],
    ["Pantheon Roma A, reseña", ["pantheon-roma-a"]],
    ["Prada La Femme reseña", ["prada-la-femme-prada"]],
    ["La Femme de Prada", ["prada-la-femme-prada"]],
    ["Dior Joy reseña", ["dior-joy-by-dior"]],
    ["Joy de Dior ¿vale la pena?", ["dior-joy-by-dior"]],
    ["The Scent de Hugo Boss", ["hugo-boss-boss-the-scent"]],
    ["Gucci Bloom, un floral blanco", ["gucci-bloom"]],
    ["Libbra de Maison Alhambra, el dupe de Libre de YSL", ["maison-alhambra-libbra", "yves-saint-laurent-libre"]],
    ["Glacier Le Noir vs Le Male Le Parfum", ["jean-paul-gaultier-le-male-le-parfum", "maison-alhambra-glacier-le-noir"]],
    ["Maison Alhambra Perseus, clon de Pegasus de Parfums de Marly", ["maison-alhambra-perseus", "parfums-de-marly-pegasus"]],
    ["Perseus de Parfums de Marly", ["parfums-de-marly-perseus"]],
    ["Perseus Alhambra clon de Parfums de Marly Pegasus", ["maison-alhambra-perseus", "parfums-de-marly-pegasus"]],
    ["Pride de Maison Alhambra, dupe de Idôle", ["lancome-idole", "maison-alhambra-pride"]],
    ["Impulse buys: Oud for Glory y Khamrah", ["lattafa-badee-al-oud-oud-for-glory", "lattafa-khamrah"]],
    ["The Artist No. 1 de Maison Alhambra: 2 semanas de uso", ["maison-alhambra-the-artist-no-1"]],
    ["L'Aventure Fem de Al Haramain", ["al-haramain-laventure-femme"]],
    ["Neroli Canvas de Al Haramain", ["al-haramain-portfolio-neroli-canvas"]],
    ["Al Haramain Royale Stallion", ["al-haramain-portfolio-royale-stallion"]],
    ["Jasmine Wisp de Rasasi", ["rasasi-la-yuqawam-jasmine-wisp"]],
    ["Intrude Maison Alhambra", ["maison-alhambra-lintrude"]],
    ["Lattafa Yara Tous", ["lattafa-yara-tous"]],
    ["Lattafa Yara vs Yara Tous", ["lattafa-yara", "lattafa-yara-tous"]],
    ["L'Aventure Knight de Al Haramain", ["al-haramain-laventure-knight"]],
    ["Kismet Angel for women, Maison Alhambra", ["maison-alhambra-kismet-angel"]],
    ["La Yuqawam Jasmine Wisp", ["rasasi-la-yuqawam-jasmine-wisp"]],
    ["Kismet vs Kismet Angel, Maison Alhambra", ["maison-alhambra-kismet", "maison-alhambra-kismet-angel"]],
    // Los que llegaron con los catálogos de las marcas cuentan con el nombre entero y la casa, o con una línea conocida.
    ["Paris Corner Khair, reseña", ["paris-corner-khair"]],
    ["Shiyaaka Snow de Khadlaj", ["khadlaj-shiyaaka-snow"]],
    ["Odyssey Mega, ¿vale la pena?", ["armaf-odyssey-mega"]],
    ["Odyssey Mandarin Sky Elixir, reseña", ["armaf-odyssey-mandarin-sky", "armaf-odyssey-mandarin-sky-elixir"]],
    ["Armaf Black Saffron", ["armaf-black-saffron"]],
    ["Black Saffron de Armaf, ¿igual al Black Saffron de Byredo?", ["armaf-black-saffron", "byredo-black-saffron"]],
    ["Hawas Ice de Rasasi", ["rasasi-hawas-for-him", "rasasi-hawas-ice"]],
    ["Mi colección de Odyssey de Armaf", []],
    ["Blue Sky: mi canción favorita", []],
  ])("«%s» nombra solo a %j", (title, slugs) => expect(slugsIn(title)).toEqual(slugs));

  // Compara cada nombre con todos los demás: con la computadora ocupada pasa de los 5 s que se dan por omisión.
  it("cada perfume se reconoce a sí mismo y solo se confunde con su versión original", { timeout: 30_000 }, () => {
    const crossed: string[] = [];
    for (const { slug, house, name, unreviewed } of catalog) {
      const found = slugsIn(`${house} ${name}`);
      expect(found).toContain(slug);
      for (const other of found.filter((o) => o !== slug)) {
        // Las variantes de una línea se cruzan solo con el perfume que le da nombre, que está revisado.
        if (unreviewed) expect([slug, other, bySlug.get(other)!.unreviewed, bySlug.get(other)!.house]).toEqual([slug, other, false, house]);
        else crossed.push(`${slug} → ${other}`);
      }
    }
    expect(crossed.sort()).toEqual([
      "billie-eilish-eilish-no-2 → billie-eilish-eilish",
      "carolina-herrera-very-good-girl → carolina-herrera-good-girl",
      "chloe-nomade-jasmin-naturel → chloe-nomade",
      "dior-sauvage-elixir → dior-sauvage",
      "ex-nihilo-blue-talisman-extrait → ex-nihilo-blue-talisman",
      "hugo-boss-boss-bottled-infinite → hugo-boss-boss-bottled",
      "lancome-idole-nectar → lancome-idole",
      "lattafa-ana-abiyedh-leather → lattafa-ana-abiyedh",
      "lattafa-ana-abiyedh-rouge → lattafa-ana-abiyedh",
      "lattafa-khamrah-qahwa → lattafa-khamrah",
      "maison-alhambra-encode-blue → maison-alhambra-encode",
      "maison-alhambra-salvo-elixir → maison-alhambra-salvo",
      "maison-alhambra-victorioso-victory → maison-alhambra-victorioso",
      "maison-francis-kurkdjian-baccarat-rouge-540-extrait → maison-francis-kurkdjian-baccarat-rouge-540",
      "mancera-intense-cedrat-boise → mancera-cedrat-boise",
      "marc-jacobs-daisy-dream → marc-jacobs-daisy",
      "marc-jacobs-daisy-eau-so-fresh → marc-jacobs-daisy",
      "montale-intense-roses-musk → montale-roses-musk",
      "montblanc-explorer-extreme → montblanc-explorer",
      "montblanc-explorer-ultra-blue → montblanc-explorer",
      "narciso-rodriguez-all-of-me-intense → narciso-rodriguez-all-of-me",
      "narciso-rodriguez-narciso-poudree → narciso-rodriguez-narciso",
      "nishane-fan-your-flames-x → nishane-fan-your-flames",
      "rabanne-invictus-victory → rabanne-invictus",
    ]);
  });

  it("los apodos apuntan a perfumes que existen", () => {
    expect([...Object.keys(ALIASES), ...NEEDS_HOUSE, ...WHOLE_NAME].filter((slug) => !bySlug.has(slug))).toEqual([]);
  });
});

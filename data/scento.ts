import type { Gender } from "../src/core/types.ts";

/**
 * Lo que hace falta para leer `scento-perfume-notes.csv`, el catálogo abierto de Scento:
 * https://www.data.gouv.fr/datasets/scento-perfume-notes-dataset-244-designer-and-niche-perfumes-with-notes-scent-families-and-seasons
 * Licencia CC BY 4.0: hay que dar crédito a «Scento Team, scento.com» y decir qué se cambió.
 */

/** Notas que Scento llama de otro modo o detalla más de lo que se distingue aquí. Las demás se buscan por su nombre en inglés. */
export const SCENTO_NOTES: Record<string, string> = {
  Almond: "almendra", "Almond milk": "almendra", Ambrofix: "ambroxan", "Aquatic Accord": "notas-acuaticas",
  "African Marigold": "cempasuchil", Bay: "laurel", Blackcurrant: "grosella-negra", "Blonde Woods": "maderas-claras",
  "Blood Orange": "naranja", "Blue ginger": "jengibre", "Blue Wisteria": "glicinia", "Brown Sugar": "azucar",
  "Carrot seed": "zanahoria", "Cashmere Wood": "cashmeran", Cedarwood: "cedro", Cetalox: "ambroxan", "Clary Sage": "salvia",
  "Cold spices": "especias", "Dry timberwood": "maderas-secas", "Fir Balsam": "resina-de-abeto", Frankincense: "olibano",
  Fruit: "notas-frutales", "Fruit Basket": "notas-frutales", "Green leaves": "notas-verdes", "Green pear": "pera",
  "Jasmine Sambac": "jazmin", Juniper: "enebro", Lavandin: "lavanda", Liquorice: "regaliz", Mandarin: "mandarina",
  "Mediterranean Fruit": "notas-frutales", "Mossy Stones": "musgo", "Night Blooming Jasmine": "jazmin", Oakwood: "roble",
  "Palm Date": "datil", Pepper: "pimienta", "Pine Needle": "pino", "Red berries": "frutos-rojos", Resins: "resinas",
  Salt: "sal-marina", "Salty vanilla": "vainilla", Spice: "especias", "Spicy notes": "especias", "Tea rose": "rosa",
  Toffee: "caramelo", "Transparent Wood": "maderas-claras", Treemoss: "musgo", "Turkish Rose": "rosa",
  Ultravanil: "vainilla", "White Woods": "maderas-claras", "Wild berries": "frutos-rojos", Wood: "maderas",
};

/** Casas que Scento escribe con una palabra de más. */
export const SCENTO_HOUSES: Record<string, string> = { "Kilian Paris": "Kilian", "Zoologist Perfumes": "Zoologist" };

/**
 * Casas árabes de lujo: se muestra su país, pero en los dupes cuentan como originales, porque son perfumes
 * que otras casas imitan.
 */
export const ARAB_LUXURY: Record<string, string> = { Amouage: "Omán", Widian: "Emiratos Árabes Unidos" };

/**
 * Scento no dice para quién es cada perfume: esto lo pone PerfuApp. «U» son las casas que venden su línea sin género.
 * Lo que no está aquí queda sin decir.
 */
export const HOUSE_GENDERS: Record<string, Gender> = {
  "Atelier des Ors": "U", Byredo: "U", Diptyque: "U", "Ex Nihilo": "U", "Fragrance du Bois": "U", "Frédéric Malle": "U",
  Fugazzi: "U", Kilian: "U", "Maison Francis Kurkdjian": "U", "Maison Noir": "U", Mancera: "U", "Matière Première": "U",
  "Memo Paris": "U", Montale: "U", Nasomatto: "U", Nishane: "U", "Orto Parisi": "U", "Pantheon Roma": "U",
  "Penhaligon's": "U", "Tiziana Terenzi": "U", "Tom Ford": "U", Widian: "U", Xerjoff: "U", Zoologist: "U",
  "Billie Eilish": "F", Burberry: "F", Cacharel: "F", "Carolina Herrera": "F", Chloé: "F", Givenchy: "F", Gucci: "F",
  "Jimmy Choo": "F", Kajal: "F", Lalique: "F", Lancôme: "F", "Marc Jacobs": "F", "Narciso Rodriguez": "F",
  "Salvatore Ferragamo": "F", Versace: "F",
  Azzaro: "M", Davidoff: "M", "Hugo Boss": "M", Montblanc: "M", Moschino: "M", "Ralph Lauren": "M", Trussardi: "M",
  Valentino: "M",
};

/** Por ficha, cuando la casa vende de todo o tiene excepciones. Null: no consta. */
export const PERFUME_GENDERS: Record<string, Gender | null> = {
  "amouage-dia-woman": "F", "amouage-interlude-53-man": "M", "amouage-interlude-black-iris": "M", "amouage-reflection-man": "M",
  "armaf-odyssey-mandarin-sky": "M", "bvlgari-eau-parfumee-au-the-vert": "U", "calvin-klein-ck-be": "U", "calvin-klein-euphoria": "F",
  "creed-aventus-for-her": "F", "creed-bois-du-portugal": "M", "creed-erolfa": "M", "creed-green-irish-tweed": "M",
  "creed-himalaya": "M", "creed-love-in-white": "F", "creed-original-santal": "U", "creed-royal-oud": "U",
  "creed-royal-princess-oud": "F", "creed-viking": "M", "creed-virgin-island-water": "U",
  "dior-addict-eau-fraiche": "F", "dior-dior-homme-intense": "M", "dior-dune": "F", "dior-eau-sauvage": "M",
  "dior-joy-by-dior": "F", "dior-miss-dior-rose-nroses": "F", "giorgio-armani-emporio-armani-she": "F",
  "guerlain-habit-rouge": "M", "guerlain-mon-guerlain": "F", "guerlain-neroli-outrenoir": "U", "guerlain-santal-royal": "U",
  "guerlain-shalimar": "F", "guerlain-vetiver": "M", "issey-miyake-leau-dissey": "F", "issey-miyake-leau-dissey-pour-homme": "M",
  "issey-miyake-nuit-dissey": "M", "jean-paul-gaultier-la-belle": "F", "jean-paul-gaultier-le-male-le-parfum": "M",
  "jean-paul-gaultier-scandal-pour-homme": "M", "kilian-good-girl-gone-bad": "F", "kilian-love-dont-be-shy": "F",
  "lattafa-ana-abiyedh": "U", "lattafa-eclaire": "F", "lattafa-fakhar-rose": "F", "mancera-black-gold": "M",
  "montblanc-signature": "F", "parfums-de-marly-carlisle": "U", "parfums-de-marly-galloway": "U", "parfums-de-marly-haltane": "M",
  "parfums-de-marly-pegasus": "M", "parfums-de-marly-percival": "M", "parfums-de-marly-perseus": "M",
  "prada-la-femme-prada": "F", "prada-luna-rossa-black": "M", "prada-luna-rossa-ocean": "M", "rabanne-fame": "F",
  "rabanne-invictus-victory": "M", "rabanne-olympea": "F", "rabanne-phantom": "M", "rabanne-pure-xs": "M",
  "tom-ford-jasmin-rouge": "F", "tom-ford-noir-extreme": "M", "xerjoff-lira": "F", "xerjoff-mefisto": "M",
  "yves-saint-laurent-la-nuit-de-lhomme": "M", "yves-saint-laurent-libre": "F", "yves-saint-laurent-mon-paris": "F",
  "yves-saint-laurent-myslf-eau-de-parfum": "M",
};

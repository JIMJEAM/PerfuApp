/**
 * Nombres que también son palabras corrientes: «todos, salvo este», «hoy a las 9 PM». Cuando solo se tiene el título,
 * cuentan si además nombra la casa.
 */
export const NEEDS_HOUSE = new Set([
  "afnan-9pm", "burberry-goddess", "louis-vuitton-imagination", "maison-alhambra-hercules", "maison-alhambra-salvo",
  "maison-alhambra-salvo-elixir", "maison-alhambra-your-touch",
  // Del catálogo de Scento.
  "burberry-her", "byredo-blanche", "cacharel-amor-amor", "cacharel-noa", "calvin-klein-euphoria", "chloe-nomade",
  "creed-himalaya", "creed-viking", "dior-dune", "etat-libre-dorange-rien", "fragrance-du-bois-lucius", "giorgio-armani-i-will",
  "gucci-bloom", "gucci-rush", "guerlain-vetiver", "jean-paul-gaultier-la-belle", "juliette-has-a-gun-not-a-perfume", "kajal-dahab", "kilian-intoxicated",
  "kilian-musk-oud", "lalique-amethyst", "lancome-miracle", "mancera-black-gold", "mancera-instant-crush", "mancera-sicily",
  "marc-jacobs-daisy", "marc-jacobs-perfect", "memo-paris-marfa", "montale-amber-musk", "montblanc-explorer", "montblanc-signature",
  "narciso-rodriguez-all-of-me", "narciso-rodriguez-all-of-me-intense", "narciso-rodriguez-narciso", "nasomatto-duro", "nishane-ani",
  "pantheon-roma-il-giardino", "penhaligons-luna", "tiziana-terenzi-draco", "tiziana-terenzi-orion", "trussardi-primo",
  "valentino-uomo", "widian-new-york", "xerjoff-accento", "xerjoff-italica", "xerjoff-lira", "xerjoff-opera",
  "yves-saint-laurent-libre", "zoologist-bat", "zoologist-camel", "zoologist-squid",
  // Árabes que llegaron con sus dupes.
  "armaf-craze", "armaf-futura-la-homme", "lattafa-ajwad", "lattafa-atlas", "lattafa-layaan", "lattafa-nasheet", "lattafa-sehr",
  "maison-alhambra-anarch", "maison-alhambra-bright-peach", "maison-alhambra-by-saffron", "maison-alhambra-cassius",
  "maison-alhambra-encode", "maison-alhambra-encode-blue", "maison-alhambra-floral-bloom", "maison-alhambra-glossy",
  "maison-alhambra-karat", "maison-alhambra-leonie", "maison-alhambra-megara", "maison-alhambra-my-party",
  "maison-alhambra-olivia", "maison-alhambra-panther-pour-homme", "maison-alhambra-perseus", "maison-alhambra-precious-pink",
  "maison-alhambra-pride", "maison-alhambra-terra", "maison-alhambra-the-artist-no-1", "maison-alhambra-the-artist-no-2",
  "maison-alhambra-victorioso", "orientica-amber-noir", "orientica-velvet-gold", "orientica-waterfall",
  "parfums-de-marly-perseus", "zimaya-a-la-rose",
]);

/** Líneas árabes tan conocidas que se nombran sin la casa: «Odyssey Mega» solo puede ser de Armaf. */
export const KNOWN_LINES = /^(Odyssey|Club de Nuit|Khamrah|Hawas|Badee? Al Oud|Bade'e Al Oud|Fakhar|Supremacy|Turathi|Yara|Asad|Jean Lowe|Qaed Al Fursan) \S/i;

/**
 * Solo cuentan con el nombre completo y seguido, porque la palabra que los distingue es de otro perfume o de una nota:
 * «Eau Sauvage» no es «Sauvage Eau de Parfum», ni «La Belle» es «La Vie Est Belle».
 */
export const WHOLE_NAME = new Set([
  "afnan-la-fleur-bouquet", "al-haramain-mystique-homme", "cacharel-amor-amor", "creed-love-in-white", "creed-neroli-sauvage", "creed-original-santal", "dior-addict-eau-fraiche",
  "dior-eau-sauvage", "diptyque-eau-rose", "fragrance-du-bois-oud-orange-intense", "jean-paul-gaultier-la-belle",
  "jean-paul-gaultier-le-male-le-parfum", "juliette-has-a-gun-not-a-perfume", "lancome-o-de-lancome",
  "maison-alhambra-by-saffron", "maison-alhambra-floral-bloom", "maison-alhambra-the-artist-no-1",
  "maison-alhambra-the-artist-no-2", "montale-intense-cafe", "zimaya-impulse-oud",
]);

/**
 * Cómo llama la gente a un perfume en los títulos de video cuando no escribe el nombre completo.
 * `except`: palabras que nombran a otro frasco de la misma línea. Con ellas solo cuenta el nombre completo.
 * `without`: nombres de otros perfumes que contienen a este. Se quitan del título antes de buscarlo.
 * `written`: cómo tiene que estar escrito en el título, con sus acentos.
 */
export const ALIASES: Record<string, { names?: string[]; except?: string[]; without?: string[]; written?: RegExp }> = {
  "afnan-supremacy-not-only-intense": { names: ["SNOI"] },
  "al-haramain-laventure": { without: ["L'Aventure Femme", "L'Aventure Fem", "L'Aventure Knight", "L'Aventure Rose"] },
  "al-haramain-laventure-femme": { names: ["L'Aventure Fem"] },
  "al-haramain-portfolio-neroli-canvas": { names: ["Neroli Canvas"] },
  "al-haramain-portfolio-royale-stallion": { names: ["Royale Stallion"] },
  "armaf-club-de-nuit-intense-man": {
    names: ["Club de Nuit Intense", "CDNIM"],
    except: ["woman", "women", "mujer", "her", "ella"],
  },
  "armaf-club-de-nuit-milestone": { names: ["Armaf Milestone"] },
  "armaf-club-de-nuit-sillage": { names: ["Armaf Sillage"] },
  "armaf-club-de-nuit-untold": { names: ["Armaf Untold"] },
  "armaf-odyssey-mandarin-sky": { names: ["Mandarin Sky"], except: ["elixir", "vintage"] },
  "carolina-herrera-good-girl": { without: ["Good Girl Gone Bad"] },
  "creed-aventus": { without: ["Aventus for Her"] },
  "dior-joy-by-dior": { names: ["Dior Joy", "Joy de Dior"] },
  "dior-sauvage": { without: ["Eau Sauvage", "Neroli Sauvage"] },
  "hugo-boss-boss-the-scent": { names: ["The Scent de Hugo Boss"] },
  "issey-miyake-leau-dissey": { without: ["L'Eau d'Issey Pour Homme"] },
  // «¿De Dior o de Lancôme?» no lo nombra.
  "lancome-o-de-lancome": { written: /(?<!\p{L})ô(?!\p{L})/iu },
  "lattafa-badee-al-oud-oud-for-glory": { names: ["Oud for Glory"], except: ["honor"] },
  "lattafa-khamrah-qahwa": { names: ["Khamrah Qahwah", "Khamrah Qawa"] },
  "lattafa-yara": { without: ["Yara Tous"] },
  "louis-vuitton-limmensite": { names: ["Immensité"] },
  "maison-francis-kurkdjian-baccarat-rouge-540": { names: ["Baccarat Rouge", "Baccarat 540", "BR540"] },
  "maison-alhambra-kismet-for-women": { without: ["Kismet Angel"] },
  "maison-alhambra-lintrude": { names: ["Alhambra Intrude", "Intrude Maison Alhambra", "Intrude de Maison Alhambra"] },
  // Pride es también una línea de Lattafa.
  "maison-alhambra-pride": { without: ["Lattafa Pride", "Pride de Lattafa"] },
  "narciso-rodriguez-narciso": { without: ["Narciso Rodriguez"] },
  "parfums-de-marly-althair": { names: ["Altair"] },
  // El de Maison Alhambra se llama igual y copia a otro: «Alhambra Perseus, clon de Pegasus de Parfums de Marly».
  "parfums-de-marly-perseus": {
    without: [
      "Alhambra Perseus", "Perseus Alhambra", "Perseus de Alhambra", "Perseus by Alhambra", "Perseus Maison Alhambra",
      "Perseus de Maison Alhambra", "Perseus by Maison Alhambra",
    ],
  },
  "prada-la-femme-prada": { names: ["Prada La Femme", "La Femme de Prada"] },
  "rasasi-hawas-for-him": { names: ["Hawas"], except: ["her", "ella", "woman", "women", "mujer"] },
  "rasasi-la-yuqawam-jasmine-wisp": { names: ["Jasmine Wisp"] },
  "rasasi-la-yuqawam-pour-homme": { names: ["Yuqawam"], except: ["femme", "her", "jasmine", "woman", "women", "mujer"] },
  "valentino-uomo": { without: ["Uomo Born in Roma", "Born in Roma Uomo"] },
  "valentino-uomo-born-in-roma-coral-fantasy": { names: ["Born in Roma Coral Fantasy"], except: ["donna"] },
  "valentino-uomo-born-in-roma-green-stravaganza": { names: ["Born in Roma Green Stravaganza"], except: ["donna"] },
  "valentino-uomo-born-in-roma-yellow-dream": { names: ["Born in Roma Yellow Dream"], except: ["donna"] },
  "xerjoff-alexandria-ii": { names: ["Alexandria 2"] },
};

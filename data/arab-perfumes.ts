import type { Gender } from "../src/core/types.ts";

export interface ArabPerfume {
  house: string;
  name: string;
  gender: Gender;
  year?: number;
  top: string;
  heart: string;
  base: string;
  /** La página de donde salieron las notas. */
  source: string;
  /** Las tiendas no coinciden en sus notas: la ficha lo avisa. */
  unverified?: true;
}

type Row = [
  house: string, name: string, gender: Gender, year: number | null,
  top: string, heart: string, base: string, page: string, unverified?: true,
];

/**
 * Perfumes árabes que alguna fuente de `dupes.ts` llama dupe de un original del catálogo.
 * Las notas son de la página citada, traducidas; esas páginas no dicen concentración ni temporada.
 * El género lo pone PerfuApp: el del nombre o, si no lo dice, el del original que imita. Hay dos excepciones: Jasmine Wisp,
 * que se vende para mujer, y Amber Oud Aqua Dubai, unisex como otros Amber Oud.
 */
const rows: Row[] = [
  ["Maison Alhambra", "Libbra", "F", 2022, "grosella-negra lavanda petitgrain mandarina", "jazmin lavanda naranja", "ambar-gris cedro almizcle vainilla", "73788/maison-alhambra/libbra"],
  ["Maison Alhambra", "Léonie", "F", 2022, "grosella-negra lavanda mandarina petitgrain", "jazmin lavanda flor-de-azahar", "ambar-gris cedro almizcle vainilla", "73787/maison-alhambra/leonie"],
  ["Maison Alhambra", "My Party", "F", 2022, "bergamota naranja pera frambuesa fresa mandarina", "datura jazmin flor-de-azahar", "cedro musgo-de-roble pachuli vainilla", "21521/maison-alhambra/my-party"],
  ["Maison Alhambra", "L'Intrude", "F", 2022, "bergamota pera", "jazmin flor-de-azahar nardo", "ambroxan pachuli vainilla vetiver", "38566/maison-alhambra/lintrude"],
  ["Maison Alhambra", "Olivia", "F", 2023, "jengibre jazmin azucena mandarina", "sal-marina vainilla", "ambar-gris sandalo", "41769/maison-alhambra/olivia"],
  ["Maison Alhambra", "Victorioso Victory", "M", 2022, "limon pimienta-rosa", "lavanda olibano", "ambar haba-tonka", "31149/maison-alhambra/victorioso-victory"],
  ["Maison Alhambra", "Victorioso", "M", 2022, "bergamota notas-marinas", "laurel jazmin", "ambar-gris guayaco musgo-de-roble pachuli", "28222/maison-alhambra/victorioso"],
  ["Maison Alhambra", "Panther Pour Homme", "M", 2022, "lavanda limon", "manzana tierra lavanda pachuli humo", "lavanda vainilla vetiver", "73801/maison-alhambra/panther-pour-homme"],
  ["Maison Alhambra", "Pride", "F", 2022, "bergamota pera pimienta-rosa", "jazmin rosa", "cedro almizcle pachuli vainilla", "73806/maison-alhambra/pride"],
  ["Maison Alhambra", "Glossy", "F", 2022, "bergamota pera pimienta-rosa", "jazmin rosa", "cedro almizcle pachuli vainilla", "73777/maison-alhambra/glossy"],
  ["Maison Alhambra", "Kismet for Women", "F", null, "chabacano jazmin rosa", "narciso nardo", "ambar cedro", "4305/maison-alhambra/kismet-for-women"],
  ["Maison Alhambra", "Bright Peach", "U", null, "naranja notas-verdes durazno", "pachuli", "conac miel", "475/maison-alhambra/bright-peach"],
  ["Maison Alhambra", "Porto Neroli", "U", null, "naranja-amarga jazmin limon mandarina neroli", "lavanda flor-de-azahar sal-marina", "ambar notas-verdes ajenjo", "2863/maison-alhambra/porto-neroli"],
  ["Maison Alhambra", "Dark Door Intense", "M", 2022, "lavanda", "ambreta iris pera", "cedro vetiver", "16795/maison-alhambra/dark-door-intense"],
  ["Maison Alhambra", "Baroque Satin Oud", "U", 2024, "cardamomo canela azafran mandarina", "oud iris jazmin rosa", "ambar cuero pachuli vainilla", "73751/maison-alhambra/baroque-satin-oud"],
  ["Maison Alhambra", "Cassius", "U", 2022, "manzana nuez-moscada", "rosa haba-tonka", "pachuli vainilla", "29947/maison-alhambra/cassius"],
  ["Maison Alhambra", "Perseus", "M", 2022, "bergamota comino heliotropo", "almendra jazmin lavanda", "ambar sandalo vainilla", "4039/maison-alhambra/perseus"],
  ["Maison Alhambra", "Megara", "U", 2022, "bergamota limon", "algas calone hedione", "ambroxan cedro almizcle", "23113/maison-alhambra/megara"],
  ["Maison Alhambra", "Terra", "U", 2022, "bergamota cipres", "ambar caramelo cedro labdano", "jazmin almizcle vetiver", "73814/maison-alhambra/terra"],
  ["Maison Alhambra", "By Saffron", "U", 2022, "enebro toronja azafran", "cuero rosa violeta", "frambuesa maderas-claras vetiver", "23635/maison-alhambra/by-saffron"],
  ["Maison Alhambra", "Narcotic Flower", "U", 2022, "bergamota litchi durazno", "flor-de-azahar peonia", "musgo-de-roble maderas", "8737/maison-alhambra/narcotic-flower"],
  ["Maison Alhambra", "The Artist No. 1", "U", 2022, "rosa", "grosella-negra clavo frambuesa", "olibano pachuli sandalo", "37769/maison-alhambra/the-artist-no1"],
  ["Maison Alhambra", "The Artist No. 2", "U", 2022, "rosa azafran", "oud", "olibano sandalo", "73815/maison-alhambra/the-artist-no-2"],
  ["Maison Alhambra", "Floral Bloom", "F", 2022, "bergamota hoja-de-grosella galbano limon", "madreselva jazmin lirio-de-los-valles nardo", "fresia almizcle sandalo", "73772/maison-alhambra/floral-bloom"],
  ["Maison Alhambra", "Versencia Noir", "F", 2022, "cardamomo jengibre pimienta", "coco gardenia flor-de-azahar peonia", "ambar almizcle sandalo", "73820/maison-alhambra/versencia-noir"],
  ["Maison Alhambra", "Philos Centro", "U", 2022, "jacinto pina", "iris jazmin pimienta-rosa", "ambar almizcle pachuli vainilla vetiver", "16601/maison-alhambra/philos-centro"],
  ["Maison Alhambra", "Philos Opus Noir", "U", 2022, "notas-frutales rosa", "ambar cuero nuez-moscada ylang-ylang", "cedro almizcle pachuli vainilla vetiver", "73802/maison-alhambra/philos-opus-noir"],
  ["Maison Alhambra", "Euzonea", "F", 2022, "granada", "loto orquidea", "ambar caoba almizcle violeta", "73764/maison-alhambra/euzonea"],
  ["Maison Alhambra", "Precious Pink", "F", 2022, "narciso ruibarbo", "almendra", "cashmeran cedro", "12006/maison-alhambra/precious-pink"],
  ["Maison Alhambra", "Karat", "U", 2022, "hoja-de-grosella tierra notas-verdes maracuya durazno pera frambuesa", "lirio-de-los-valles", "heliotropo almizcle pachuli sandalo vainilla", "10060/maison-alhambra/karat"],
  ["Maison Alhambra", "Anarch", "U", 2021, "bergamota hierba-cortada jazmin ylang-ylang", "heliotropo azucena durazno flor-de-peral rosa hoja-de-violeta", "ambar cashmeran coco ebano azucar haba-tonka vainilla", "19298/maison-alhambra/anarch"],
  ["Maison Alhambra", "Afro Leather", "U", 2024, "cardamomo geranio cuero", "comino pachuli vetiver", "oud bergamota geranio almizcle", "15970/maison-alhambra/afro-leather"],
  ["Maison Alhambra", "Encode", "M", 2022, "bergamota pimienta salvia", "cuero vetiver", "ambroxan cacao pachuli", "73761/maison-alhambra/encode"],
  ["Maison Alhambra", "Encode Blue", "M", 2023, "bergamota notas-frutales pimienta-rosa", "ambar-gris notas-marinas", "cuero pachuli maderas", "73762/maison-alhambra/encode-blue"],
  ["Maison Alhambra", "Narissa Poudrée", "F", 2022, "jazmin flor-de-azahar rosa", "almizcle", "cedro haba-tonka pachuli vetiver", "40735/maison-alhambra/narissa-poudree"],

  ["Lattafa", "Teriaq", "F", 2024, "almendra chabacano caramelo pimienta-rosa", "miel ruibarbo rosa flores-blancas", "labdano cuero almizcle vainilla vetiver", "73955/lattafa-perfumes/teriaq"],
  ["Lattafa", "Yara Tous", "F", 2023, "coco mango maracuya", "heliotropo jazmin flor-de-azahar", "cashmeran almizcle vainilla", "8888/lattafa-perfumes/yara-tous"],
  ["Lattafa", "Layaan", "F", 2025, "pera mandarina", "gardenia jazmin lirio-de-los-valles", "cedro almizcle", "98918/lattafa-perfumes/layaan"],
  ["Lattafa", "Ansaam Gold", "F", 2022, "mandarina pera", "notas-golosas jazmin rosa", "almizcle frambuesa vainilla", "2712/lattafa-perfumes/ansaam-gold"],
  ["Lattafa", "Sutoor", "U", 2022, "naranja cardamomo heliotropo durazno", "conac davana jazmin ron", "benjui cashmeran labdano pachuli sandalo estoraque haba-tonka vainilla vetiver", "10042/lattafa-perfumes/sutoor"],
  ["Lattafa", "Sehr", "U", 2024, "almendra canela", "akigalawood jazmin pomarose", "ambar haba-tonka vainilla", "3996/lattafa-perfumes/sehr"],
  ["Lattafa", "Ajwad", "U", 2021, "notas-frutales", "jazmin rosa", "ambar cedro almizcle vainilla", "7605/lattafa-perfumes/ajwad"],
  ["Lattafa", "Nasheet", "U", 2023, "guayaco", "nuez-moscada", "cashmeran olibano sandalo", "29836/lattafa-perfumes/nasheet"],
  ["Lattafa", "Atlas", "U", 2024, "limon sal-marina notas-marinas", "davana iris", "ambar-gris musgo-de-roble sandalo", "24588/lattafa-perfumes/atlas"],
  ["Lattafa", "Maahir Black Edition", "U", 2019, "pimienta pimienta-rosa azafran", "cade balsamo-de-gurjun labdano ruibarbo", "cedro guayaco cuero almizcle musgo-de-roble pachuli", "37068/lattafa-perfumes/maahir-black-edition"],
  ["Lattafa", "Nebras", "F", 2022, "mandarina frutos-rojos", "cacao rosa vainilla", "ambar almizcle azucar haba-tonka", "28295/lattafa-perfumes/nebras"],
  ["Lattafa", "Confidential Private Gold", "U", 2020, "hoja-de-grosella maracuya durazno pera frambuesa", "lirio-de-los-valles", "heliotropo almizcle pachuli sandalo vainilla", "9837/lattafa-perfumes/confidential-private-gold"],
  ["Lattafa", "Ana Abiyedh Leather", "U", 2017, "cardamomo enebro pimienta-rosa frambuesa", "jengibre iris rosa", "ambar cuero almizcle", "23562/lattafa-perfumes/ana-abiyedh-leather"],
  ["Lattafa", "Al Qiam Gold", "U", 2022, "frambuesa azafran", "cuero pachuli", "oud ambar benjui guayaco vetiver", "73948/lattafa-perfumes/al-qiam-gold"],
  ["Lattafa", "Raghba for Men", "M", null, "iris limon verbena", "hoja-de-violeta", "ambar-gris cedro cuero sandalo", "1963/lattafa-perfumes/raghba-for-men"],

  ["Armaf", "Tres Nuit", "M", null, "iris limon verbena", "lavanda especias violeta", "ambar-gris sandalo", "1948/armaf/tres-nuit"],
  ["Armaf", "Futura La Homme", "M", null, "bergamota lavanda salvia", "ambar cafe iris", "cedro cuero vetiver", "74272/armaf/futura-la-homme"],
  ["Armaf", "Craze", "M", null, "bergamota comino heliotropo", "almendra jazmin lavanda salvia", "ambar sandalo vainilla", "3964/armaf/craze"],

  ["Al Haramain", "L'Aventure Knight", "M", 2018, "bergamota verbena te", "iris hoja-de-violeta", "ambar-gris almizcle notas-atalcadas sandalo", "1994/al-haramain-perfumes/laventure-knight"],
  ["Al Haramain", "L'Aventure Femme", "F", 2017, "bergamota grosella-negra frutos-rojos pina", "cedro fresia rosa", "ambar almizcle sandalo vainilla", "7483/al-haramain-perfumes/laventure-femme"],
  ["Al Haramain", "L'Aventure Rose", "U", 2022, "notas-citricas frutos-rojos rosa", "jazmin rosa", "ambar almizcle", "74583/al-haramain-perfumes/laventure-rose"],
  ["Al Haramain", "Manege Blanche", "U", 2023, "vainilla", "pachuli azafran", "guayaco almizcle", "30125/al-haramain-perfumes/manege-blanche"],
  ["Al Haramain", "Portfolio Neroli Canvas", "U", 2018, "bergamota limon petitgrain", "neroli flor-de-azahar", "ambar cedro almizcle", "2869/al-haramain-perfumes/portfolio-neroli-canvas"],
  ["Al Haramain", "Détour Eco", "M", null, "bergamota salvia lavanda", "praline azafran", "oud cedro", "32863/al-haramain-perfumes/haramain-detour-eco"],
  ["Al Haramain", "Portfolio Royale Stallion", "M", 2019, "bergamota comino heliotropo", "almendra jazmin lavanda", "ambar sandalo vainilla", "29308/al-haramain-perfumes/portfolio-royale-stallion"],
  ["Al Haramain", "Portfolio Floral Sculpture", "U", 2019, "bergamota clavel peonia", "pachuli rosa", "ambar ambar-gris benjui almizcle", "74600/al-haramain-perfumes/portfolio-floral-sculpture"],
  ["Al Haramain", "Mystique Homme", "M", null, "bergamota elemi lavanda naranja", "jazmin menta flor-de-azahar", "guayaco almizcle tabaco", "74505/al-haramain-perfumes/mystique-homme"],
  ["Al Haramain", "Amber Oud Aqua Dubai", "U", 2024, "bergamota notas-verdes mandarina", "ambar grosella-negra melon pina", "galbano almizcle petitgrain vainilla", "74555/al-haramain-perfumes/amber-oud-aqua-dubai"],
  ["Al Haramain", "Amber Oud Carbon Edition", "M", 2022, "bergamota lavanda romero", "geranio salvia notas-marinas", "ambar cedro musgo-de-roble vetiver", "74556/al-haramain-perfumes/amber-oud-carbon-edition"],

  ["Zimaya", "A La Rose", "F", 2023, "fresia nectarina osmanto", "jazmin rosa maderas", "cedro almizcle sandalo nardo", "9438/zimaya/a-la-rose"],
  ["Zimaya", "Taraf Black", "U", 2023, "oud bergamota azafran", "ambar rosa azucar", "almizcle musgo-de-roble haba-tonka", "73200/zimaya/taraf-black"],
  ["Zimaya", "Impulse Oud", "U", 2023, "rosa vainilla violeta", "oud benjui rosa", "ambar almizcle maderas", "73187/zimaya/impulse-oud"],
  ["Zimaya", "Rabab Gems", "U", 2023, "jacinto pina", "iris jazmin pimienta-rosa", "ambar almizcle pachuli vainilla vetiver", "73195/zimaya/rabab-gems"],

  ["Fragrance World", "Barakkat Satin Oud", "U", 2025, "violeta", "oud rosa", "oud ambar benjui vainilla", "94785/fragrance-world/barakkat-satin-oud"],
  ["Fragrance World", "Barakkat Gentle Gold", "U", 2022, "enebro", "cilantro nuez-moscada", "amberwood almizcle vainilla", "23624/fragrance-world/barakkat-gentle-gold"],
  ["Fragrance World", "Varakh Silver", "U", 2024, "cilantro enebro", "nuez-moscada", "ambar almizcle vainilla", "23557/fragrance-world/varakh-silver"],
  ["Fragrance World", "Spectre Ghost", "U", 2023, "bergamota cardamomo jengibre", "grosella-negra pimienta-rosa rosa", "cedro pachuli vainilla", "29632/fragrance-world/spectre-ghost"],

  ["Orientica", "Waterfall", "M", 2018, "manzana bergamota salvia notas-acuaticas", "geranio lavanda nuez-moscada flor-de-azahar", "ambar-gris cedro almizcle musgo-de-roble", "73598/orientica/waterfall"],
  ["Orientica", "Velvet Gold", "U", 2022, "bergamota caramelo pimienta-rosa violeta", "pachuli notas-atalcadas rosa", "notas-animales almizcle vainilla", "38605/orientica-premium/velvet-gold"],
  ["Orientica", "Amber Noir", "U", 2023, "zanahoria elemi higo", "lirio-de-los-valles", "cedro almizcle sandalo", "5529/orientica-premium/amber-noir"],

  ["Rasasi", "La Yuqawam Jasmine Wisp", "F", 2016, "toronja limon mandarina", "coco maracuya durazno pera flores-blancas", "ambar haba-tonka vainilla", "9817/rasasi/la-yuqawam-jasmine-wisp"],
  ["Rasasi", "Junoon Velvet Pour Homme", "M", null, "cuero hoja-de-tomate vainilla", "salvia galbano labdano iris", "benjui almizcle mirra sandalo balsamo-de-tolu vainilla", "27600/rasasi/junoon-velvet-pour-homme"],

  ["Afnan", "La Fleur Bouquet", "U", 2021, "notas-florales flores-blancas", "notas-citricas notas-frutales almizcle", "notas-golosas notas-atalcadas rosa maderas", "22898/afnan/la-fleur-bouquet"],

  ["Khadlaj", "Shiyaaka for Men", "M", null, "pimienta petitgrain romero", "jazmin neroli iris", "cedro pachuli vetiver", "18837/khadlaj-perfumes/shiyaaka-for-men"],

  // Sin notas en Fragplace: del sitio de la marca o de una tienda, que dan pocas o no coinciden con otras.
  ["Armaf", "Dubai Nights Midnight", "M", null, "bergamota notas-citricas", "flor-de-azahar", "ambar pachuli", "https://armaf.com/products/dubai-nights-midnight-spr", true],
  ["Maison Alhambra", "Glacier Le Noir", "M", 2024, "cardamomo", "lavanda iris", "vainilla maderas", "https://www.intenseoud.com/en-au/products/glacier-le-noir-eau-de-parfum-spray-100ml-3-4-oz-by-maison-alhambra", true],
  ["Maison Alhambra", "Glacier Bella", "F", 2024, "pera", "bergamota", "vainilla", "https://soghaat.co.uk/products/glacier-bella-100ml-edp-by-maison-alhambra", true],
  ["King of Kings", "Royal Crown", "U", null, "bergamota naranja limon", "notas-frutales", "amberwood azafran ambar-gris almizcle", "https://theperfumespot.com/royal-crown-by-king-of-kings-3-4-oz-parfum-spray-for-unisex/"],
];

export const ARAB_PERFUMES: ArabPerfume[] = rows.map(([house, name, gender, year, top, heart, base, page, unverified]) => ({
  house, name, gender, ...(year && { year }), top, heart, base,
  source: page.startsWith("https://") ? page : `https://fragplace.com/en/fragrances/${page}`,
  ...(unverified && { unverified }),
}));

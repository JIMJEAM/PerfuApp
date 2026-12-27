import type { Gender, Season } from "../src/core/types.ts";

export interface SeedPerfume {
  house: string;
  name: string;
  /** Nombre en árabe, solo cuando es una palabra árabe conocida. */
  ar?: string;
  gender: Gender;
  year?: number;
  concentration: string;
  top: string;
  heart: string;
  base: string;
  seasons: Season[];
  /** Notas poco documentadas: la ficha lo avisa. */
  unverified?: true;
}

export const ARAB_HOUSES: Record<string, string> = {
  Lattafa: "Emiratos Árabes Unidos",
  Armaf: "Emiratos Árabes Unidos",
  Afnan: "Emiratos Árabes Unidos",
  "Al Haramain": "Emiratos Árabes Unidos",
  "Maison Alhambra": "Emiratos Árabes Unidos",
  Rasasi: "Emiratos Árabes Unidos",
  "Fragrance World": "Emiratos Árabes Unidos",
  "Paris Corner": "Emiratos Árabes Unidos",
  Zimaya: "Emiratos Árabes Unidos",
  Orientica: "Emiratos Árabes Unidos",
  Khadlaj: "Emiratos Árabes Unidos",
  "King of Kings": "Emiratos Árabes Unidos",
};

const FRIO: Season[] = ["otono", "invierno"];
const CALOR: Season[] = ["primavera", "verano"];
const TODO_EL_ANO: Season[] = ["primavera", "verano", "otono", "invierno"];
const TEMPLADO: Season[] = ["primavera", "otono"];

type Row = [
  house: string, name: string, gender: Gender, year: number | null, concentration: string,
  top: string, heart: string, base: string, seasons: Season[],
  extra?: { ar?: string; unverified?: true },
];

const rows: Row[] = [
  // ——— Originales de diseñador y nicho ———
  ["Creed", "Aventus", "M", 2010, "EDP", "pina bergamota grosella-negra manzana", "abedul pachuli jazmin rosa", "almizcle musgo-de-roble ambar-gris vainilla", TODO_EL_ANO],
  ["Creed", "Silver Mountain Water", "U", 1995, "EDP", "bergamota mandarina", "te-verde grosella-negra", "almizcle petitgrain sandalo galbano", CALOR],
  ["Creed", "Millésime Impérial", "U", 1995, "EDP", "notas-frutales sal-marina", "limon bergamota mandarina iris", "notas-marinas almizcle maderas ambar", CALOR],
  ["Maison Francis Kurkdjian", "Baccarat Rouge 540", "U", 2015, "EDP", "azafran jazmin", "amberwood ambar-gris", "resina-de-abeto cedro", FRIO],
  ["Maison Francis Kurkdjian", "Baccarat Rouge 540 Extrait", "U", 2017, "Extrait", "azafran almendra-amarga", "jazmin cedro", "ambar-gris almizcle maderas", FRIO],
  ["Maison Francis Kurkdjian", "Grand Soir", "U", 2016, "EDP", "labdano", "benjui haba-tonka", "vainilla ambar", FRIO],
  ["Dior", "Sauvage", "M", 2015, "EDT", "bergamota pimienta", "pimienta-de-sichuan lavanda pimienta-rosa vetiver pachuli geranio elemi", "ambroxan cedro labdano", TODO_EL_ANO],
  ["Dior", "Sauvage Elixir", "M", 2021, "Elixir", "canela nuez-moscada cardamomo toronja", "lavanda", "regaliz sandalo ambar pachuli vetiver", FRIO],
  ["Kilian", "Angels' Share", "U", 2020, "EDP", "conac", "canela haba-tonka roble", "praline vainilla sandalo", FRIO],
  ["Parfums de Marly", "Althaïr", "M", 2023, "EDP", "flor-de-azahar canela cardamomo bergamota", "vainilla elemi", "praline guayaco almizcle ambroxan", FRIO],
  ["Parfums de Marly", "Layton", "U", 2016, "EDP", "manzana lavanda mandarina bergamota", "geranio violeta jazmin", "vainilla cardamomo sandalo pimienta guayaco pachuli", FRIO],
  ["Parfums de Marly", "Sedley", "U", 2019, "EDP", "menta bergamota limon", "lavanda geranio romero", "sandalo cedro vetiver incienso", CALOR],
  ["Parfums de Marly", "Delina", "F", 2017, "EDP", "litchi ruibarbo bergamota nuez-moscada", "rosa peonia almizcle vainilla", "cashmeran cedro vetiver incienso", TEMPLADO],
  ["Parfums de Marly", "Herod", "M", 2012, "EDP", "canela pimienta", "tabaco incienso osmanto labdano", "vainilla cedro vetiver almizcle cipriol", FRIO],
  ["Jean Paul Gaultier", "Ultra Male", "M", 2015, "EDT Intense", "pera lavanda menta bergamota limon", "canela salvia alcaravea", "vainilla ambar cedro pachuli", FRIO],
  ["Louis Vuitton", "L'Immensité", "M", 2018, "EDP", "toronja jengibre bergamota", "notas-acuaticas romero salvia geranio", "ambroxan ambar labdano", CALOR],
  ["Louis Vuitton", "Imagination", "M", 2021, "EDP", "cidra bergamota naranja", "jengibre canela neroli", "te-negro ambroxan guayaco olibano", CALOR],
  ["Louis Vuitton", "Ombre Nomade", "U", 2018, "EDP", "frambuesa azafran", "rosa geranio incienso", "oud benjui abedul amberwood", FRIO],
  ["Yves Saint Laurent", "Y Eau de Parfum", "M", 2018, "EDP", "manzana jengibre bergamota", "salvia enebro geranio", "amberwood haba-tonka cedro vetiver olibano", TODO_EL_ANO],
  ["Yves Saint Laurent", "Black Opium", "F", 2014, "EDP", "pera pimienta-rosa flor-de-azahar", "cafe jazmin almendra-amarga regaliz", "vainilla pachuli cedro cashmeran", FRIO],
  ["Rabanne", "Invictus", "M", 2013, "EDT", "notas-marinas toronja mandarina", "laurel jazmin", "ambar-gris guayaco musgo-de-roble pachuli", CALOR],
  ["Initio", "Oud for Greatness", "U", 2018, "EDP", "azafran nuez-moscada lavanda", "oud", "pachuli almizcle", FRIO],
  ["Burberry", "Goddess", "F", 2023, "EDP", "lavanda vainilla cacao jengibre", "vainilla", "vainilla", TEMPLADO],
  ["Tom Ford", "Lost Cherry", "U", 2018, "EDP", "cereza-negra licor-de-cereza almendra-amarga", "rosa jazmin", "balsamo-del-peru haba-tonka sandalo vetiver cedro", FRIO],
  ["Tom Ford", "Tobacco Vanille", "U", 2007, "EDP", "tabaco especias", "vainilla cacao haba-tonka", "frutos-secos maderas", FRIO],
  ["Tom Ford", "Oud Wood", "U", 2007, "EDP", "palo-de-rosa cardamomo pimienta-de-sichuan", "oud sandalo vetiver", "haba-tonka vainilla ambar", FRIO],
  ["Tom Ford", "Tuscan Leather", "U", 2007, "EDP", "frambuesa azafran tomillo", "olibano jazmin", "cuero gamuza maderas ambar", FRIO],
  ["Xerjoff", "Erba Pura", "U", 2019, "EDP", "naranja limon bergamota", "notas-frutales", "almizcle ambar vainilla", CALOR],
  ["Xerjoff", "Naxos", "U", 2015, "EDP", "lavanda bergamota limon", "miel canela cashmeran jazmin", "tabaco vainilla haba-tonka", FRIO],
  ["Bvlgari", "Tygar", "M", 2016, "EDP", "toronja", "jengibre", "ambroxan maderas vetiver", CALOR],
  ["Nishane", "Hacivat", "U", 2017, "Extrait", "pina toronja bergamota", "cedro pachuli jazmin", "musgo-de-roble maderas-secas", TODO_EL_ANO],
  ["Giorgio Armani", "Stronger With You", "M", 2017, "EDT", "cardamomo pimienta-rosa hoja-de-violeta", "salvia", "castana vainilla amberwood", FRIO],
  ["Kayali", "Eden Juicy Apple", "F", 2021, "EDP", "manzana litchi grosella-negra", "jazmin rosa", "almizcle ambar vainilla", CALOR],
  ["Chanel", "Bleu de Chanel", "M", 2014, "EDP", "toronja limon menta bergamota pimienta-rosa", "jengibre nuez-moscada jazmin", "incienso cedro sandalo ambar labdano", TODO_EL_ANO],
  ["Chanel", "Coco Mademoiselle", "F", 2001, "EDP", "naranja bergamota mandarina", "rosa jazmin", "pachuli vetiver vainilla almizcle haba-tonka", TODO_EL_ANO],
  ["Carolina Herrera", "Good Girl", "F", 2016, "EDP", "almendra-amarga cafe bergamota limon", "nardo jazmin flor-de-azahar iris", "haba-tonka cacao vainilla praline sandalo", FRIO],
  ["Le Labo", "Santal 33", "U", 2011, "EDP", "cardamomo violeta", "iris papiro", "sandalo cedro cuero", TODO_EL_ANO],

  // ——— Casas árabes ———
  ["Armaf", "Club de Nuit Intense Man", "M", 2015, "EDT", "limon pina bergamota grosella-negra manzana", "abedul jazmin rosa", "almizcle ambar-gris pachuli vainilla", TODO_EL_ANO],
  ["Armaf", "Club de Nuit Untold", "U", null, "EDP", "azafran jazmin", "amberwood ambar-gris", "resina-de-abeto cedro", FRIO],
  ["Armaf", "Club de Nuit Sillage", "U", null, "EDP", "bergamota mandarina", "te-verde grosella-negra", "almizcle sandalo galbano", CALOR, { unverified: true }],
  ["Armaf", "Club de Nuit Milestone", "U", null, "EDP", "notas-marinas notas-frutales bergamota", "sandalo violeta flores-blancas", "almizcle vetiver ambroxan", CALOR],
  ["Armaf", "Club de Nuit Iconic", "M", null, "EDP", "toronja limon menta bergamota pimienta-rosa", "jengibre nuez-moscada jazmin melon", "incienso ambar cedro sandalo pachuli labdano", TODO_EL_ANO],
  ["Al Haramain", "L'Aventure", "M", null, "EDP", "limon bergamota elemi", "maderas jazmin lirio-de-los-valles", "pachuli ambar almizcle", TODO_EL_ANO],
  ["Al Haramain", "Amber Oud Rouge", "U", null, "EDP", "azafran jazmin", "ambar-gris amberwood", "cedro resina-de-abeto", FRIO],
  ["Al Haramain", "Amber Oud Ruby Edition", "U", null, "EDP", "azafran almendra-amarga", "jazmin cedro", "ambar-gris almizcle maderas", FRIO],
  ["Al Haramain", "Amber Oud Gold Edition", "U", null, "EDP", "bergamota notas-verdes", "melon pina ambar", "vainilla almizcle maderas", CALOR],
  ["Al Haramain", "Détour Noir", "U", null, "EDP", "manzana lavanda mandarina bergamota", "geranio violeta jazmin", "vainilla cardamomo sandalo pimienta guayaco", FRIO, { unverified: true }],
  ["Lattafa", "Khamrah", "U", 2022, "EDP", "canela nuez-moscada bergamota", "datil praline nardo", "vainilla haba-tonka amberwood mirra benjui akigalawood", FRIO, { ar: "خمرة" }],
  ["Lattafa", "Khamrah Qahwa", "U", 2023, "EDP", "canela cardamomo jengibre", "praline frutas-confitadas flores-blancas", "vainilla cafe haba-tonka benjui almizcle", FRIO, { ar: "خمرة قهوة" }],
  ["Lattafa", "Asad", "M", 2021, "EDP", "pimienta tabaco pina", "pachuli cafe iris", "vainilla ambar maderas-secas benjui labdano", FRIO, { ar: "أسد" }],
  ["Lattafa", "Bade'e Al Oud Oud for Glory", "U", 2020, "EDP", "azafran nuez-moscada lavanda", "oud pachuli", "oud pachuli almizcle", FRIO, { ar: "بديع العود" }],
  ["Lattafa", "Bade'e Al Oud Sublime", "U", 2023, "EDP", "manzana litchi rosa", "ciruela jazmin", "musgo-de-roble vainilla pachuli", TEMPLADO, { ar: "بديع العود" }],
  ["Lattafa", "Ana Abiyedh Rouge", "U", null, "EDP", "pera kumquat bergamota", "caramelo geranio", "ambar-gris almizcle musgo-de-roble", FRIO, { ar: "أنا أبيض" }],
  ["Lattafa", "Fakhar Black", "M", 2022, "EDP", "manzana jengibre bergamota", "lavanda salvia enebro geranio", "haba-tonka cedro amberwood vetiver", TODO_EL_ANO, { ar: "فخر" }],
  ["Lattafa", "Maahir Legacy", "U", null, "EDP", "limon menta bergamota", "lavanda geranio", "sandalo vetiver almizcle", CALOR, { ar: "ماهر", unverified: true }],
  ["Lattafa", "Eternal Oud", "U", null, "EDP", "labdano", "benjui vainilla", "ambar haba-tonka", FRIO, { unverified: true }],
  ["Lattafa", "Angham", "F", 2024, "EDP", "lavanda jengibre", "vainilla cacao", "vainilla almizcle", TEMPLADO, { unverified: true }],
  ["Lattafa", "Ramz Silver", "M", null, "EDP", "pera lavanda menta", "canela salvia", "vainilla ambar cedro", FRIO, { unverified: true }],
  ["Lattafa", "Yara", "F", 2020, "EDP", "orquidea heliotropo mandarina", "frutas-tropicales", "vainilla almizcle sandalo", TODO_EL_ANO, { ar: "يارا" }],
  ["Afnan", "9pm", "M", 2020, "EDP", "manzana canela lavanda bergamota", "flor-de-azahar lirio-de-los-valles", "vainilla haba-tonka ambar pachuli", FRIO],
  ["Afnan", "Supremacy in Oud", "U", null, "Extrait", "azafran nuez-moscada lavanda", "oud", "pachuli almizcle oud", FRIO, { unverified: true }],
  ["Afnan", "Supremacy Not Only Intense", "M", null, "EDP", "grosella-negra bergamota manzana", "musgo-de-roble pachuli lavanda", "ambar-gris almizcle azafran", TODO_EL_ANO],
  ["Afnan", "Turathi Blue", "M", null, "EDP", "toronja mandarina", "ambar maderas", "almizcle especias pachuli", CALOR],
  ["Rasasi", "Hawas for Him", "M", 2015, "EDP", "manzana bergamota limon canela", "notas-acuaticas ciruela flor-de-azahar cardamomo", "ambar-gris almizcle pachuli maderas", CALOR],
  ["Rasasi", "La Yuqawam Pour Homme", "M", null, "EDP", "frambuesa azafran tomillo", "olibano jazmin", "cuero gamuza ambar maderas", FRIO, { unverified: true }],
  ["Fragrance World", "Liquid Brun", "M", 2024, "EDP", "canela flor-de-azahar cardamomo bergamota", "vainilla elemi", "praline almizcle ambroxan guayaco", FRIO],
  ["Paris Corner", "Voux Elegante", "U", null, "EDP", "lavanda bergamota limon", "miel canela jazmin", "tabaco vainilla haba-tonka", FRIO, { unverified: true }],
  ["Maison Alhambra", "Kismet Angel", "U", null, "EDP", "conac", "canela haba-tonka roble", "praline vainilla sandalo", FRIO],
  ["Maison Alhambra", "Jean Lowe Immortal", "M", null, "EDP", "toronja jengibre bergamota", "notas-acuaticas romero salvia geranio", "ambroxan ambar labdano", CALOR],
  ["Maison Alhambra", "Salvo", "M", null, "EDP", "bergamota pimienta", "pimienta-de-sichuan lavanda vetiver pachuli geranio", "ambroxan cedro labdano", TODO_EL_ANO],
  ["Maison Alhambra", "Salvo Elixir", "M", null, "EDP", "canela nuez-moscada cardamomo toronja", "lavanda", "regaliz sandalo ambar pachuli vetiver", FRIO, { unverified: true }],
  ["Maison Alhambra", "Leyden", "U", null, "EDP", "manzana lavanda mandarina bergamota", "geranio violeta jazmin", "vainilla cardamomo sandalo pimienta guayaco", FRIO, { unverified: true }],
  ["Maison Alhambra", "Lovely Chèrie", "U", null, "EDP", "cereza-negra licor-de-cereza almendra-amarga", "rosa jazmin ciruela", "balsamo-del-peru haba-tonka vainilla sandalo", FRIO],
  ["Maison Alhambra", "Tobacco Touch", "U", null, "EDP", "tabaco especias", "vainilla cacao haba-tonka", "frutos-secos maderas", FRIO],
  ["Maison Alhambra", "Woody Oud", "U", null, "EDP", "palo-de-rosa cardamomo pimienta-de-sichuan", "oud sandalo vetiver", "haba-tonka vainilla ambar", FRIO],
  ["Maison Alhambra", "Toscano Leather", "U", null, "EDP", "frambuesa azafran tomillo", "olibano jazmin", "cuero gamuza maderas ambar", FRIO],
  ["Maison Alhambra", "Delilah", "F", null, "EDP", "litchi ruibarbo bergamota nuez-moscada", "rosa peonia almizcle vainilla", "cashmeran cedro vetiver incienso", TEMPLADO],
  ["Maison Alhambra", "Hercules", "M", null, "EDP", "canela pimienta", "tabaco incienso osmanto labdano", "vainilla cedro vetiver almizcle", FRIO, { unverified: true }],
  ["Maison Alhambra", "Your Touch", "M", null, "EDP", "cardamomo pimienta-rosa hoja-de-violeta", "salvia lavanda", "castana vainilla amberwood", FRIO, { unverified: true }],
  ["Maison Alhambra", "Como Moiselle", "F", null, "EDP", "naranja bergamota mandarina", "rosa jazmin", "pachuli vetiver vainilla almizcle", TODO_EL_ANO, { unverified: true }],
  ["Maison Alhambra", "Opera Noir", "F", null, "EDP", "pera pimienta-rosa flor-de-azahar", "cafe jazmin almendra-amarga", "vainilla pachuli cedro", FRIO, { unverified: true }],
  ["Maison Alhambra", "B.A.D Femme", "F", null, "EDP", "almendra-amarga cafe", "nardo jazmin", "haba-tonka cacao vainilla", FRIO, { unverified: true }],
];

export const PERFUMES: SeedPerfume[] = rows.map(
  ([house, name, gender, year, concentration, top, heart, base, seasons, extra]) => ({
    house, name, gender, concentration, top, heart, base, seasons,
    ...(year === null ? {} : { year }),
    ...extra,
  }),
);

/** Enlaces de videos que no deben salir, por ejemplo uno que un canal subió y no habla del perfume. */
export const HIDDEN: string[] = [];

/**
 * Videos verticales elegidos a mano, todos en español. Vistos el 2026-12-24 en el reproductor de su red o
 * en su oEmbed. Quitar una línea y ejecutar `npm run db:seed` quita el video.
 *
 * [enlace, canal, fecha, título, perfumes]. La fecha es null si la lleva el enlace (TikTok, Instagram) o no se sabe.
 */
export const VIDEOS: [url: string, channel: string, date: string | null, title: string, perfumes: string[]][] = [
  // Asad y Sauvage Elixir
  ["https://www.youtube.com/shorts/KD0T_Nu3tY4", "Perfumes Traducidos", "2026-12-22", "Asad vs Sauvage Elixir: ¿vale pagar varias veces más? 🦁", ["lattafa-asad", "dior-sauvage-elixir", "dior-sauvage"]],
  ["https://www.youtube.com/shorts/SjxcIp94JXA", "Perfumeria Millennio", "2026-12-11", "¿Cuál LATTAFA ASAD deberías comprar? 🦁", ["lattafa-asad"]],
  ["https://www.youtube.com/shorts/yCKYHvXgI5k", "Perfumes Panná", "2026-12-05", "Lattafa Asad: cuál de los 4 usar en cada ocasión", ["lattafa-asad"]],
  ["https://www.youtube.com/shorts/eo4aJdCy6Gc", "Max Fragance", "2025-12-01", "¿Vale la pena Asad de Lattafa en 2025?", ["lattafa-asad"]],
  ["https://www.youtube.com/shorts/jo8AT8SpvFU", "Guille Scent Lover", "2025-11-27", "ESTE PERFUME ÁRABE ES EL PEOR DE TODOS? | LATTAFA ASAD", ["lattafa-asad"]],
  ["https://www.youtube.com/shorts/IGSxgtp7iPE", "Senda Olfativa", "2025-10-14", "Los 3 ASAD de Lattafa", ["lattafa-asad"]],
  ["https://www.tiktok.com/@xtrakyoficial/video/7592389698610334994", "XTRAKY", null, "PROBANDO ASAD BOURBON DE LATTAFA 😱", ["lattafa-asad"]],
  ["https://www.instagram.com/reel/DgilTcmPCJl/", "perfumeriadederle", null, "Este es mi top de Asad (Lattafa) ✨", ["lattafa-asad"]],
  ["https://www.instagram.com/reel/DfisH3jMC_P/", "vesper.arr", null, "Reseña del asad bourbon de Lattafa 🔥", ["lattafa-asad"]],
  ["https://www.instagram.com/reel/DTYnZmWgdQU/", "fragance_spot", null, "Reseña oficial del Asad Elixir 🖤", ["lattafa-asad-elixir", "lattafa-asad"]],
  ["https://www.facebook.com/reel/1448674924125056/", "El Diario del Perfume", null, "LATTAFA ASAD POLAR ❄️ | Reseña", ["lattafa-asad-polar", "lattafa-asad"]],
  // Khamrah
  ["https://www.youtube.com/shorts/P48aJ0G0WdE", "Guille Scent Lover", "2026-10-21", "Mi PEOR EXPERIENCIA con Lattafa KHAMRAH. La Verdad detrás del Hype", ["lattafa-khamrah"]],
  ["https://www.youtube.com/shorts/yrHnryyiqag", "Senda Olfativa", "2026-04-23", "GRACIAS KHAMRAH!", ["lattafa-khamrah"]],
  ["https://www.youtube.com/shorts/CdghSPIJh6o", "Acorde Scents", "2025-09-20", "La verdad incomoda de Lattafa Khamrah", ["lattafa-khamrah"]],
  ["https://www.youtube.com/shorts/foqO0MS9wM0", "Fragaby", "2025-07-10", "Las 3 de Lattafa Khamrah", ["lattafa-khamrah"]],
  ["https://www.tiktok.com/@aromemexico/video/7503371462632312069", "Arome Mexico", null, "El perfume del que tanto hablan 🔥 Khamrah de Lattafa es uno de mis perfumes árabes favoritos", ["lattafa-khamrah"]],
  ["https://www.tiktok.com/@chicavainilla/video/7519704935043288325", "Chica Vainilla", null, "Reseña Khamrah de Lattafa y nueva serie de videos (una semana, un perfume) ✨", ["lattafa-khamrah"]],
  ["https://www.tiktok.com/@facundosierra_/video/7415721231149812998", "Facundo Sierra | Scents", null, "¿Cuanto le da la gente del 1 al 10 al lattafa khamrah?", ["lattafa-khamrah"]],
  ["https://www.instagram.com/reel/DcC89PCJQlO/", "saidfragrances", null, "LATTAFA KHAMRAH es un perfume árabe unisex creado por la casa Lattafa Perfumes", ["lattafa-khamrah"]],
  ["https://www.instagram.com/reel/Dff_qRbjK6q/", "alejandro.parfums", null, "Khamrah Qahwa de Lattafa: reseña de este perfume árabe para hombre y mujer 👃", ["lattafa-khamrah", "lattafa-khamrah-qahwa"]],
  ["https://www.facebook.com/reel/1710797873926154/", "Perfumes club", "2026-12-22", "La línea Khamrah de Lattafa reúne cinco perfumes con personalidades muy distintas", ["lattafa-khamrah"]],
  ["https://www.facebook.com/reel/1527717846086593/", "El Diario del Perfume", "2026-12-05", "Khamrah de Lattafa | Unboxing 🍯", ["lattafa-khamrah"]],
  ["https://www.facebook.com/reel/1809123593654521/", "bral2fragances.com", "2026-11-25", "¿Cuál regalarías esta Navidad: Khamrah, Yara o Asad?", ["lattafa-khamrah", "lattafa-yara", "lattafa-asad"]],
  ["https://www.facebook.com/reel/695550519505960/", "Arome México", "2025-05-03", "¡Advertencia! Si pruebas Khamrah de Lattafa, existe un alto riesgo de que se convierta en tu nuevo perfume favorito 😏", ["lattafa-khamrah"]],
  ["https://www.facebook.com/reel/1394980227763315/", "Aromas del mundo", null, "Reseña del nuevo Khamrah Qahwah de Lataffa", ["lattafa-khamrah-qahwa", "lattafa-khamrah"]],
  // Club de Nuit y Aventus
  ["https://www.youtube.com/shorts/0z2Da4mO3qE", "Perfumes Traducidos", "2026-12-15", "Huele a millonario… pero los primeros minutos 🪣 | Club de Nuit Intense Man", ["armaf-club-de-nuit-intense-man"]],
  ["https://www.youtube.com/shorts/0BAMdyIrugI", "VAXNET / Luis Caba", "2026-10-16", "Armaf Club de Nuit Intense Man ¿Vale la pena? 🔥", ["armaf-club-de-nuit-intense-man"]],
  ["https://www.youtube.com/shorts/brp5Wmo4LH8", "Aura De Perfumes", "2026-10-06", "Club de Nuit Intense Man: ¿vale la pena esperar a que seque?", ["armaf-club-de-nuit-intense-man"]],
  ["https://www.youtube.com/shorts/3jjt0xDpvlA", "Hans Aaron", "2026-07-18", "ARMAF - Club De Nuit “Intense Man” (La bestia negra)", ["armaf-club-de-nuit-intense-man"]],
  ["https://www.youtube.com/shorts/A-rRbbbGbaI", "Santi Sheper PLUS", "2024-12-05", "Reseña A Club De Nuit Intense El Mejor Perfume Arabe Cítrico", ["armaf-club-de-nuit-intense-man"]],
  ["https://www.youtube.com/shorts/aR58seRgXQw", "Tu Fragancia Ideal", "2026-12-21", "3 perfumes árabes que comparan con Creed Aventus", ["creed-aventus"]],
  ["https://www.instagram.com/reel/DggxSmIxpvI/", "vestigioparfum", null, "Todo el mundo compra el Club de Nuit Intense Man porque es el que todos recomiendan", ["armaf-club-de-nuit-intense-man"]],
  ["https://www.instagram.com/reel/DLGu1QTtrw9/", "antoniocloux", null, "CLUB DE NUIT INTENSE MAN – RESEÑA", ["armaf-club-de-nuit-intense-man"]],
  ["https://www.tiktok.com/@benditoperfume.bo/video/7390984233126268165", "Bendito Perfume", null, "El perfume árabe «club de Nuit» dice ser el dupe o clon del perfume «creed Aventus»", ["creed-aventus"]],
  ["https://www.facebook.com/reel/322001739999030/", "Perfumería Aroma", null, "Club de Nuit Intense Man. Probablemente el mejor clon de Creed Aventus", ["armaf-club-de-nuit-intense-man", "creed-aventus"]],
  ["https://www.youtube.com/shorts/t1Z2M8zGzIE", "Senda Olfativa", "2026-01-20", "Club de Nuit Iconic Y NADA MÁS.", ["armaf-club-de-nuit-iconic"]],
  ["https://www.youtube.com/shorts/TPpV3M0Qopk", "Samy Andraus", "2026-05-06", "Armaf Club de Nuit Iconic Extrait de parfum 🔥 Primeras impresiones", ["armaf-club-de-nuit-iconic-extrait", "armaf-club-de-nuit-iconic"]],
  ["https://www.youtube.com/shorts/Ua934p8LWE8", "Senda Olfativa", "2025-09-03", "Club de Nuit Sillage de ARMAF es Dupe de Creed Silver Mountain Water", ["armaf-club-de-nuit-sillage", "creed-silver-mountain-water"]],
  // 9pm
  ["https://www.youtube.com/shorts/cvdvQNiag2g", "Mister Perfume", "2026-11-15", "¿REALMENTE GUSTA a las MUJERES? 9PM Night Out VS Afnan 9PM", ["afnan-9pm", "afnan-9-pm-night-out"]],
  ["https://www.youtube.com/shorts/39B0Dilu5xk", "Mister Perfume", "2026-11-14", "MUJERES REACCIONAN: 9PM Night Out y Afnan 9PM", ["afnan-9pm", "afnan-9-pm-night-out"]],
  ["https://www.youtube.com/shorts/U1a_4O--gtg", "Black Perfumes", "2026-11-12", "¿Perfume para el boliche? Afnan 9PM 🪩", ["afnan-9pm"]],
  ["https://www.youtube.com/shorts/01x_ar9JviI", "Laboratorio Gadyet", "2026-10-24", "Afnan 9PM: el árabe que comparan con Ultra Male 🌙", ["afnan-9pm", "jean-paul-gaultier-ultra-male"]],
  ["https://www.youtube.com/shorts/zXjAUK39TUU", "Decast", "2025-10-04", "Probé el famoso 9PM de Afnan… y entiendo el hype 😍", ["afnan-9pm"]],
  ["https://www.tiktok.com/@paulotrucelli_/video/7486609034703817990", "Pauloo", null, "RESEÑA DE AFNAN 9 PM!", ["afnan-9pm"]],
  ["https://www.instagram.com/reel/DXuCoCsjN6B/", "ricofragrance", null, "AFNAN 9PM reseña completa 🔥", ["afnan-9pm"]],
  ["https://www.facebook.com/reel/862034953521001/", "Maison Du Perfume", "2026-03-03", "Reseña 😍 9 PM Night Out de @afnanperfumes", ["afnan-9-pm-night-out", "afnan-9pm"]],
  // Yara
  ["https://www.youtube.com/shorts/x2W2s5J4mgo", "Indomable Parfums", "2026-12-03", "Yara de Lattafa: cuál de los cinco elegir según tu plan", ["lattafa-yara"]],
  ["https://www.youtube.com/shorts/1_r2JjUNAhc", "Black Perfumes", "2026-11-14", "Yara de Lattafa: el perfume para una cita 💕", ["lattafa-yara"]],
  ["https://www.youtube.com/shorts/r2-h5jeSF44", "Laury | Emprendimientos", "2026-09-22", "Qué Yara deberías elegir según tu personalidad", ["lattafa-yara"]],
  ["https://www.youtube.com/shorts/YT4VcxEXOsg", "Chica Vainilla", "2025-03-17", "RESEÑA YARA LATTAFA 🌸💓 (pt.1)", ["lattafa-yara"]],
  ["https://www.instagram.com/reel/Dfc0EqKqwfo/", "eau_de_ceci", null, "Colección Yara: cuáles si y cuáles no 💗", ["lattafa-yara"]],
  ["https://www.instagram.com/reel/DeSwa2XxvOv/", "candelaburrofato", null, "Reseña del Yara y Yara Candy de Lattafa", ["lattafa-yara", "lattafa-yara-candy"]],
  ["https://www.instagram.com/reel/DawMzQPIVcq/", "flor.byp", null, "Reseña 100% honesta del Yara de Lattafa", ["lattafa-yara"]],
  ["https://www.tiktok.com/@nadiaa.me/video/7381679141076225285", "Nadia Me | Perfumes", null, "Yara de Lattafa, esta es mi opinión sobre este perfume que tuvo mucho hype 💕", ["lattafa-yara"]],
  ["https://www.facebook.com/reel/1276197707450747/", "Perfumeholics", null, "YARA de Lattafa el PERFUME Arabe femenino MAS Popular 🌸 | Reseña 2025", ["lattafa-yara"]],
  // Hawas
  ["https://www.youtube.com/shorts/6tGGPu8fSiA", "Nacho | Vesper Perfumes", "2026-12-23", "Se van a dejar de producir hawas ice y hawas for him ☠️😢", ["rasasi-hawas-for-him", "rasasi-hawas-ice"]],
  ["https://www.youtube.com/shorts/g9l3znKFHGw", "Senda Olfativa", "2026-12-18", "Van a discontinuar Hawas y Hawas Ice", ["rasasi-hawas-for-him", "rasasi-hawas-ice"]],
  ["https://www.youtube.com/shorts/kPZvSsuYhW8", "Fragaby", "2026-10-29", "Clasifico y califico TODAS las Rasasi HAWAS", ["rasasi-hawas-for-him"]],
  ["https://www.youtube.com/shorts/p0m9NJapGys", "Baroma 21", "2026-09-14", "Clasificando los HAWAS MÁS VIRALES", ["rasasi-hawas-for-him"]],
  ["https://www.youtube.com/shorts/DtU-Sl9QIjc", "Max Fragance", "2026-05-18", "Las 4 Mejores Hawas de Rasasi: ¿Con qué 4 te quedarías tú?", ["rasasi-hawas-for-him"]],
  ["https://www.youtube.com/shorts/eyuHEaPmtJI", "Samy Andraus", "2026-04-29", "Top 5 Rasasi Hawas 🔥🌊", ["rasasi-hawas-for-him"]],
  ["https://www.tiktok.com/@elixirperfumes_/video/7703962941778890006", "ELIXIRPERFUMES", null, "TOP 10 de los mejores perfumes de la línea Hawas de Rasasi 🔥", ["rasasi-hawas-for-him"]],
  ["https://www.tiktok.com/@matiperfumes1/video/7700746897635495175", "Mati Alvarado | Perfumes", null, "Hace rato no hacia una reseña, así que le toco a Hawas Chrome 🥭", ["rasasi-hawas-for-him"]],
  ["https://www.instagram.com/reel/DeSwqIACy7J/", "vestigioparfum", null, "Hawas for Him de Rasasi: si le duró 5 horas y no 10, no le vendieron falso", ["rasasi-hawas-for-him"]],
  ["https://www.instagram.com/reel/DRpwFX7D8db/", "elgueydelosperfumes", null, "Antes de comprar «HAWAS» de Rasasi", ["rasasi-hawas-for-him"]],
  ["https://www.facebook.com/reel/2936070993432403/", "Fragaby Perfume", "2026-12-22", "NUEVA Rasasi Hawas Born in Dubai", ["rasasi-hawas-for-him"]],
  ["https://www.facebook.com/reel/2010947509532905/", "El Diario del Perfume", "2026-10-10", "Rasasi Hawas Private Luceo | Reseña EDP", ["rasasi-hawas-for-him"]],
  // Liquid Brun y Althaïr
  ["https://www.youtube.com/shorts/nQvKudrNh9I", "JS Fragrances", "2026-12-22", "Liquid Brun 🍫🔥 ¿El árabe OBLIGATORIO en tu colección? 🎁👑", ["fragrance-world-liquid-brun"]],
  ["https://www.youtube.com/shorts/9aN3mtpehHE", "Dan Fragancias", "2026-12-21", "¿El perfume BAJA PANTIS más dulce? 🔥 Liquid Brun de French Avenue", ["fragrance-world-liquid-brun"]],
  ["https://www.youtube.com/shorts/PciguJHWS-I", "Guille Scent Lover", "2026-05-02", "EL PEOR PERFUME ÁRABE??? | LIQUID BRUN de FRENCH AVENUE", ["fragrance-world-liquid-brun"]],
  ["https://www.youtube.com/shorts/fChKppWzrKM", "Senda Olfativa", "2025-09-28", "Liquid Brun es el mejor Dupe de Altaïr de Parfums de Marly", ["fragrance-world-liquid-brun", "parfums-de-marly-althair"]],
  ["https://www.youtube.com/shorts/3sPnVJNYNIc", "Misho Amoli", "2025-04-14", "Liquid Brun de French Avenue: Me Huele A Un Quiero Y No… 💢⁉️", ["fragrance-world-liquid-brun"]],
  ["https://www.instagram.com/reel/Dg73Exbq6v2/", "laguiadelperfume_", null, "Liquid Brun de French Avenue — el clon del Althaïr de Parfums de Marly que sí vale la pena", ["fragrance-world-liquid-brun", "parfums-de-marly-althair"]],
  ["https://www.instagram.com/reel/DgnsLCysX0t/", "haibahfragrances", null, "LIQUID BRUN: ¿CUÁL DE LAS 3 VERSIONES MERECE MÁS LA PENA?", ["fragrance-world-liquid-brun"]],
  // Untold y Baccarat Rouge 540
  ["https://www.youtube.com/shorts/TYPggqhWX-U", "Perfume Real Mx", "2026-12-21", "¿A qué huele Club de Nuit Untold? 🌈", ["armaf-club-de-nuit-untold"]],
  ["https://www.youtube.com/shorts/o_T6u5sMOa8", "Perfumes Traducidos", "2026-12-19", "¿Oler a Baccarat con sueldo argentino? 🥲 | Club de Nuit Untold", ["armaf-club-de-nuit-untold"]],
  ["https://www.youtube.com/shorts/Nliav3uJjO0", "Infine Parfums", "2026-12-02", "¿El perfume de Tini por menos? Armaf Club de Nuit Untold, dupe de Baccarat Rouge 540", ["armaf-club-de-nuit-untold", "maison-francis-kurkdjian-baccarat-rouge-540"]],
  ["https://www.youtube.com/shorts/sKbjoR65THg", "Olor y Estilo con Maikel", "2026-11-27", "ARMAF CLUB DE NUIT UNTOLD 🔥 ¿La mejor alternativa a Baccarat Rouge 540?", ["armaf-club-de-nuit-untold", "maison-francis-kurkdjian-baccarat-rouge-540"]],
  ["https://www.youtube.com/shorts/UFAO9QrUDFU", "Private Riche", "2026-11-22", "¿Baccarat Rouge 540 de 265 € o Club de Nuit Untold de 35 €? Cuál llama más la atención", ["armaf-club-de-nuit-untold", "maison-francis-kurkdjian-baccarat-rouge-540"]],
  ["https://www.instagram.com/reel/DYCnFSrOJJd/", "medusafragancias", null, "Club de Nuit Untold — Armaf. El dupe del Baccarat Rouge 540 que nadie esperaba y todos necesitan", ["armaf-club-de-nuit-untold", "maison-francis-kurkdjian-baccarat-rouge-540"]],
  // Otros
  ["https://www.youtube.com/shorts/pd5qkT-I7YI", "Senda Olfativa", "2026-06-03", "Mejores Dupes de Erba Pura: Bharara King y Al Haramain Amber Oud Gold", ["xerjoff-erba-pura", "al-haramain-amber-oud-gold-edition"]],
  // Alternativas a Baccarat Rouge 540
  ["https://www.facebook.com/reel/2146233286254095/", "Perfuadictosreal", null, "Alternativas a Baccarat Rouge 540: Amber Oud Rouge, Ana Abiyedh Rouge y Royal Crown", ["maison-francis-kurkdjian-baccarat-rouge-540", "al-haramain-amber-oud-rouge", "lattafa-ana-abiyedh-rouge", "king-of-kings-royal-crown", "lattafa-ana-abiyedh"]],
];

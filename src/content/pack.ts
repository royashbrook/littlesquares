// famous pictures that come with the game: old paintings and prints, and photos of animals, nature and
// space. every one is in the public domain or given to it (cc0), picked by hand to be fine for a young
// child, and bundled: nothing is fetched from anywhere else at play time. each entry says what it is,
// who made it and where the copy came from. CREDITS.md is written from this list (npm run credits).
// the files are src/content/pack/<id>.webp (the picture) and <id>-thumb.webp (its gallery tile).

/** the only terms a picture here may have */
export const LICENSES = ["CC0 1.0", "Public domain"] as const;
export type License = (typeof LICENSES)[number];

export interface PackPicture {
  /** the file name, and the save name after "f-" */
  id: string;
  /** what the gallery tile says, short and plain */
  name: string;
  /** the work's own title */
  title: string;
  creator: string;
  /** as the source gives it */
  date: string;
  /** the collection the copy came from */
  from: string;
  /** the page that shows the work, and its terms unless `terms` names another page */
  source: string;
  /** where the terms are stated, when the source page does not say them itself (nasa: its media guidelines) */
  terms?: string;
  license: License;
}

/** nasa states the terms for its pictures once, in its media usage guidelines, not on each picture page */
export const NASA_TERMS = "https://www.nasa.gov/nasa-brand-center/images-and-media/";

export const PACK: PackPicture[] = [
  // paintings and prints
  { id: "great-wave", name: "The big wave", title: "Under the Wave off Kanagawa (The Great Wave)", creator: "Katsushika Hokusai", date: "ca. 1830–32", from: "The Met", source: "https://www.metmuseum.org/art/collection/search/45434", license: "CC0 1.0" },
  { id: "wheat-field", name: "Wheat and tall trees", title: "Wheat Field with Cypresses", creator: "Vincent van Gogh", date: "1889", from: "The Met", source: "https://www.metmuseum.org/art/collection/search/436535", license: "CC0 1.0" },
  { id: "irises", name: "Blue irises", title: "Irises", creator: "Vincent van Gogh", date: "1890", from: "The Met", source: "https://www.metmuseum.org/art/collection/search/436528", license: "CC0 1.0" },
  { id: "water-lilies", name: "Water lilies", title: "Water Lilies", creator: "Claude Monet", date: "1906", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/16568", license: "CC0 1.0" },
  { id: "bedroom", name: "A cozy bedroom", title: "The Bedroom", creator: "Vincent van Gogh", date: "1889", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/28560", license: "CC0 1.0" },
  { id: "wheat-stacks", name: "Haystacks in summer", title: "Stacks of Wheat (End of Summer)", creator: "Claude Monet", date: "1890–91", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/64818", license: "CC0 1.0" },
  { id: "tulips", name: "Tulips in a vase", title: "The Vase of Tulips", creator: "Paul Cézanne", date: "c. 1890", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/14561", license: "CC0 1.0" },
  { id: "cranes", name: "Cranes in the snow", title: "Cranes on Snow-Covered Pine", creator: "Katsushika Hokusai", date: "c. 1834", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/21720", license: "CC0 1.0" },
  { id: "chrysanthemums", name: "A big bunch of flowers", title: "Chrysanthemums", creator: "Pierre-Auguste Renoir", date: "1881–82", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/16617", license: "CC0 1.0" },
  { id: "red-mill", name: "The magic mill", title: "The Bewitched Mill", creator: "Franz Marc", date: "1913", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/9021", license: "CC0 1.0" },
  { id: "harlequin-duck", name: "Harlequin ducks", title: "Harlequin Duck", creator: "Robert Havell, after John James Audubon", date: "1826/39", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/183041", license: "CC0 1.0" },
  { id: "florida-jay", name: "Blue jays", title: "Florida Jay", creator: "Robert Havell, after John James Audubon", date: "1830", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/18878", license: "CC0 1.0" },
  { id: "plum-garden", name: "Plum blossoms", title: "Plum Garden at Kameido", creator: "Utagawa Hiroshige", date: "1857", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/26577", license: "CC0 1.0" },
  { id: "flowers", name: "Flowers on a table", title: "Still Life with Flowers", creator: "Henri Fantin-Latour", date: "1881", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/72180", license: "CC0 1.0" },
  { id: "plate-of-apples", name: "A plate of apples", title: "The Plate of Apples", creator: "Paul Cézanne", date: "c. 1877", from: "Art Institute of Chicago", source: "https://www.artic.edu/artworks/65811", license: "CC0 1.0" },
  { id: "young-hare", name: "A little hare", title: "Young Hare", creator: "Albrecht Dürer", date: "1502", from: "Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Albrecht_D%C3%BCrer_-_Hare,_1502_-_Google_Art_Project.jpg", license: "Public domain" },
  // photos
  { id: "blue-marble", name: "Our Earth", title: "The Blue Marble, Earth seen from Apollo 17", creator: "NASA", date: "1972-12-07", from: "NASA", source: "https://images.nasa.gov/details/as17-148-22727", license: "Public domain", terms: NASA_TERMS },
  { id: "earthrise", name: "Earth from the Moon", title: "Earthrise, seen from Apollo 8", creator: "NASA", date: "1968-12-24", from: "NASA", source: "https://images.nasa.gov/details/as08-14-2383", license: "Public domain", terms: NASA_TERMS },
  { id: "full-moon", name: "The full Moon", title: "A full Moon seen from Apollo 11", creator: "NASA", date: "1969-07-21", from: "NASA", source: "https://images.nasa.gov/details/as11-44-6667", license: "Public domain", terms: NASA_TERMS },
  { id: "saturn", name: "Saturn and its rings", title: "The Greatest Saturn Portrait ...Yet", creator: "NASA/JPL/Space Science Institute", date: "2005-02-24", from: "NASA", source: "https://images.nasa.gov/details/PIA06193", license: "Public domain", terms: NASA_TERMS },
  { id: "puffin", name: "A puffin", title: "Atlantic puffin", creator: "U.S. Fish and Wildlife Service", date: "2009", from: "Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Atlantic_puffin_(4188077944).jpg", license: "Public domain" },
  { id: "sea-turtle", name: "A sea turtle", title: "Green Sea Turtle", creator: "NOAA National Marine Sanctuaries", date: "2013", from: "Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Green_Sea_Turtle_(37640310591).jpg", license: "Public domain" },
  { id: "monarch", name: "A monarch butterfly", title: "Monarch butterfly on butterfly milkweed", creator: "U.S. Fish and Wildlife Service", date: "2023", from: "Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Monarch_butterfly_on_butterfly_milkweed_(53069280718).jpg", license: "Public domain" },
  { id: "sea-otter", name: "Sea otters", title: "Southern sea otter grooms", creator: "U.S. Fish and Wildlife Service", date: "2018", from: "Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Southern_sea_otter_grooms_(48750043511).jpg", license: "Public domain" },
];

export const PACK_IDS: ReadonlySet<string> = new Set(PACK.map((p) => p.id));
export const packById = (id: string) => PACK.find((p) => p.id === id) ?? null;
/** one saved puzzle per pack picture */
export const packSaveId = (id: string) => `f-${id}`;

const terms = (l: License) => (l === "CC0 1.0" ? "public domain (CC0 1.0)" : "public domain");
/** the quiet line under a picture: what it is, who made it, and its terms */
export const creditLine = (p: PackPicture) => `${p.title}, ${p.creator}, ${p.date}. From ${p.from}, ${terms(p.license)}.`;

/** the CREDITS.md file, word for word */
export function creditsText(): string {
  const rows = PACK.map((p) =>
    [`## ${p.name}`, "", `- title: ${p.title}`, `- by: ${p.creator}`, `- date: ${p.date}`, `- from: ${p.from}`, `- source: ${p.source}`, `- license: ${p.license}`, ...(p.terms ? [`- terms: ${p.terms}`] : []), `- files: src/content/pack/${p.id}.webp, src/content/pack/${p.id}-thumb.webp`].join("\n"),
  );
  return [
    "# picture credits",
    "",
    "the famous pictures in Little Squares are public domain works, or works their owners dedicated to the",
    "public domain (CC0 1.0). each copy here was made smaller for the game from the file on the source page,",
    "and the source page states its terms, or for NASA its media usage guidelines do (the terms line). our own",
    "pictures (src/content/pictures.ts) are drawn for this game.",
    "this file is written from src/content/pack.ts by `npm run credits`.",
    "",
    ...rows.flatMap((r) => [r, ""]),
  ].join("\n");
}

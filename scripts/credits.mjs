// writes CREDITS.md from the pack list, so the two never disagree (a unit test checks they match)
import { writeFile } from "node:fs/promises";
import { creditsText } from "../src/content/pack.ts";
await writeFile("CREDITS.md", creditsText());
console.log("wrote CREDITS.md");

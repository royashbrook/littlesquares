// where the bundled pack files end up in the build. the build gives each a hashed name, so a copy the
// device already has is never fetched again; the gallery and the maker only ask for one when it shows.
const files = import.meta.glob<string>("./pack/*.webp", { eager: true, query: "?url", import: "default" });

export const imageOf = (id: string): string => files[`./pack/${id}.webp`];
export const thumbOf = (id: string): string => files[`./pack/${id}-thumb.webp`];

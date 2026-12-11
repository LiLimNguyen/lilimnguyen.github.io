// The cburnett chess pieces (GPLv2+), bundled with the page so they also work offline.
const files = import.meta.glob("./pieces/*.svg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

/** Image URL for a piece code such as "wK" or "bN". */
export const pieceSrc = (code: string): string => files[`./pieces/${code}.svg`];

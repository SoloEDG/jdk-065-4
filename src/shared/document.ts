export type Point = { x: number; y: number };
export type Kind = 'slender' | 'broad';
export type Tile = { id: string; kind: Kind; points: [Point, Point, Point]; parent: string | null; depth: number };
export type Cut = { x: number; y: number; width: number; height: number };
export type Workshop = {
  generation: number; stock: Tile[]; placed: Tile[]; selected: string | null;
  replacements: Record<string, Tile>; message: string;
};
export type Appearance = { marks: boolean; outlines: boolean; palette: 'mineral' | 'night' };

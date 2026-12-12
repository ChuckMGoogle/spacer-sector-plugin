// Moons and stations around a planet. Loner has no moon rules, by design: a
// moon matters when a character goes there, and the oracle and two tags
// decide what it is. So moons are only ever added by hand, and what the
// plugin asks for is what it needs to file and draw them. Pure.

/** What a moon is, as far as its map symbol and world map go. */
export type MoonKind = "barren" | "ice" | "volcanic" | "asteroid" | "habitable" | "outpost";

export const MOON_KINDS: readonly { kind: MoonKind; name: string }[] = [
	{ kind: "barren", name: "Barren moon" },
	{ kind: "ice", name: "Ice moon" },
	{ kind: "volcanic", name: "Volcanic moon" },
	{ kind: "asteroid", name: "Captured asteroid" },
	{ kind: "habitable", name: "Habitable moon" },
	{ kind: "outpost", name: "Outpost or artifact" },
];

export const moonKinds: readonly MoonKind[] = MOON_KINDS.map((m) => m.kind);

/** Moon sizes, which are also their world maps' sizes. */
export const MOON_SIZES: readonly { size: number; name: string; description: string }[] = [
	{ size: 1, name: "Small", description: "a fraction of Earth's Moon" },
	{ size: 2, name: "Medium", description: "about Earth's Moon" },
	{ size: 3, name: "Large", description: "larger than Earth's Moon" },
	{ size: 4, name: "Major", description: "a small planet in its own right" },
];

/** Roles suggested for stations; any text is allowed. */
export const STATION_ROLES: readonly string[] = [
	"Orbital station",
	"Shipyard",
	"Defense platform",
	"Elevator anchor",
	"Communications network",
	"Navigation beacons",
	"Surveillance grid",
	"Weather/survey satellites",
];

/** The world type a moon's map starts with, from its kind. Any world type may be chosen instead. */
const MOON_WORLD_TYPES: Partial<Record<MoonKind, string>> = { barren: "Barren", ice: "Frozen", volcanic: "Exotic", habitable: "Terrestrial" };

/** Moons with world maps: the solid bodies large enough to map. */
export const hasMoonMap = (kind: unknown): kind is MoonKind => kind === "barren" || kind === "ice" || kind === "volcanic" || kind === "habitable";

export const isMoonKind = (kind: unknown): kind is MoonKind => typeof kind === "string" && (moonKinds as readonly string[]).includes(kind);

export function defaultMoonWorldType(kind: MoonKind): string | undefined {
	return MOON_WORLD_TYPES[kind];
}

/** Which planets can have moons: gas giants, rocky and habitable worlds. Any orbit can have stations. */
export const canHaveMoons = (kind: unknown): boolean => kind === "gas" || kind === "rocky" || kind === "habitable";

export interface Moon {
	number: number;
	kind: MoonKind;
	/** The two tags of the oracle procedure, or however many the player gives. */
	traits: string[];
	/** 1–4, for moons with world maps. */
	size?: number;
	worldType?: string;
}

/** Splits typed traits on commas, dropping empty ones. */
export function parseTraits(text: string): string[] {
	return text
		.split(",")
		.map((t) => t.trim())
		.filter((t) => t.length > 0);
}

/** A moon from the Add moon form. Size and world type apply only to moons with world maps. */
export function newMoon(choices: { number: number; kind: MoonKind; traits?: readonly string[]; size?: number; worldType?: string }): Moon {
	const moon: Moon = { number: choices.number, kind: choices.kind, traits: [...(choices.traits ?? [])] };
	if (hasMoonMap(choices.kind)) {
		moon.size = choices.size ?? 2;
		moon.worldType = choices.worldType || defaultMoonWorldType(choices.kind);
	}
	return moon;
}

export const moonKindName = (kind: string): string | undefined => MOON_KINDS.find((m) => m.kind === kind)?.name;

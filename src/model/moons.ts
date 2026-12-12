// Moons and stations around a planet. The game's tables don't cover moons:
// these are house rules, in the style of the generator's tables, until the
// author says otherwise. See docs/moon-rules-proposal.md. Pure.
import { tables, type OrbitKind, type Random } from "./generator";

export type MoonKind = "barren" | "ice" | "volcanic" | "asteroid" | "habitable" | "outpost";

export interface MoonRow {
	roll: number;
	name: string;
	tags: string[];
	kind: MoonKind;
}

/** What each moon is: one d6. */
export const MOON_TABLE: readonly MoonRow[] = [
	{ roll: 1, name: "Barren Moon", tags: ["Cratered", "Airless"], kind: "barren" },
	{ roll: 2, name: "Ice Moon", tags: ["Frozen Surface", "Subsurface Ocean"], kind: "ice" },
	{ roll: 3, name: "Volcanic Moon", tags: ["Tidally Heated", "Unstable"], kind: "volcanic" },
	{ roll: 4, name: "Captured Asteroid", tags: ["Irregular", "Rich in Minerals"], kind: "asteroid" },
	{ roll: 5, name: "Habitable Moon", tags: ["Sheltered", "Alien Ecosystem"], kind: "habitable" },
	{ roll: 6, name: "Outpost or Artifact", tags: ["Ancient", "Mysterious"], kind: "outpost" },
];

export const moonKinds: readonly MoonKind[] = MOON_TABLE.map((m) => m.kind);

/** Moon sizes, which are also their world maps' sizes. */
export const MOON_SIZES: readonly { size: number; name: string; description: string }[] = [
	{ size: 1, name: "Small", description: "a fraction of Earth's Moon" },
	{ size: 2, name: "Medium", description: "about Earth's Moon" },
	{ size: 3, name: "Large", description: "larger than Earth's Moon" },
	{ size: 4, name: "Major", description: "a small planet in its own right" },
];

/** A Gas Giant's rings, on a 5–6. */
export const RING_TABLE: readonly { rolls: readonly number[]; tags: string }[] = [
	{ rolls: [1, 2], tags: "Faint, Dusty" },
	{ rolls: [3, 4], tags: "Bright, Icy" },
	{ rolls: [5, 6], tags: "Broad, Hazardous to Navigation" },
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

/** World types moons get from their kind; a Habitable Moon rolls its own. */
const MOON_WORLD_TYPES: Partial<Record<MoonKind, string>> = { barren: "Barren", ice: "Frozen", volcanic: "Exotic" };

/** Moons with world maps: the solid bodies large enough to map. */
export const hasMoonMap = (kind: unknown): kind is MoonKind => kind === "barren" || kind === "ice" || kind === "volcanic" || kind === "habitable";

export const isMoonKind = (kind: unknown): kind is MoonKind => typeof kind === "string" && (moonKinds as readonly string[]).includes(kind);

export function defaultMoonWorldType(kind: MoonKind): string | undefined {
	return kind === "habitable" ? "Terrestrial" : MOON_WORLD_TYPES[kind];
}

/** Which planets have moons rolled for them. Belts and derelicts have none. */
export const canHaveMoons = (kind: unknown): boolean => kind === "gas" || kind === "rocky" || kind === "habitable";

export interface RolledMoon {
	number: number;
	kind: MoonKind;
	name: string;
	tags: string[];
	/** 1–4, for bodies with a size. */
	size?: number;
	/** Habitable moons: rolled on the habitable planet tables. */
	worldType?: string;
	civilization?: string;
	feature?: string;
	roll: number;
}

export interface RolledMoons {
	moons: RolledMoon[];
	/** Gas giants only, when they have rings. */
	rings?: string;
}

const die = (random: Random): number => Math.floor(random() * 6) + 1;

/** How many moons a planet has, from one d6. */
export function moonCount(kind: OrbitKind, roll: number): number {
	if (kind === "gas") return roll;
	if (kind === "rocky" || kind === "habitable") return roll <= 3 ? 0 : roll <= 5 ? 1 : 2;
	return 0;
}

/**
 * Rolls a planet's moons, in this order: the number of moons; then for each
 * moon its type, its size if it has one, and for a Habitable Moon its planet
 * type, civilization and feature; then a Gas Giant's rings.
 */
export function rollMoons(kind: OrbitKind, random: Random): RolledMoons {
	if (!canHaveMoons(kind)) return { moons: [] };
	const count = moonCount(kind, die(random));
	const moons: RolledMoon[] = [];
	for (let number = 1; number <= count; number++) moons.push(rollMoon(number, random));
	if (kind !== "gas") return { moons };
	const hasRings = die(random) >= 5;
	if (!hasRings) return { moons };
	const roll = die(random);
	return { moons, rings: RING_TABLE.find((r) => r.rolls.includes(roll))?.tags ?? "" };
}

function rollMoon(number: number, random: Random): RolledMoon {
	const roll = die(random);
	const row = MOON_TABLE[roll - 1] as MoonRow;
	const moon: RolledMoon = { number, kind: row.kind, name: row.name, tags: [...row.tags], roll };
	if (row.kind === "asteroid" || row.kind === "outpost") return moon;
	const sizeRoll = die(random);
	moon.size = sizeRoll <= 2 ? 1 : sizeRoll <= 4 ? 2 : sizeRoll === 5 ? 3 : 4;
	if (row.kind === "habitable") {
		moon.worldType = tables.planetTypes[die(random) - 1]?.name;
		moon.civilization = tables.civilizations[die(random) - 1]?.name;
		moon.feature = tables.features[die(random) - 1]?.name;
	} else {
		moon.worldType = MOON_WORLD_TYPES[row.kind];
	}
	return moon;
}

/** A moon made by hand. */
export function customMoon(choices: { number: number; kind: MoonKind; size?: number; worldType?: string; civilization?: string; feature?: string }): RolledMoon {
	const row = MOON_TABLE.find((m) => m.kind === choices.kind) as MoonRow;
	const moon: RolledMoon = { number: choices.number, kind: row.kind, name: row.name, tags: [...row.tags], roll: 0 };
	if (hasMoonMap(row.kind)) {
		moon.size = choices.size ?? 2;
		moon.worldType = row.kind === "habitable" ? choices.worldType || "Terrestrial" : MOON_WORLD_TYPES[row.kind];
	}
	if (row.kind === "habitable") {
		if (choices.civilization) moon.civilization = choices.civilization;
		if (choices.feature) moon.feature = choices.feature;
	}
	return moon;
}

export const sizeName = (size: number): string | undefined => MOON_SIZES.find((s) => s.size === size)?.name;

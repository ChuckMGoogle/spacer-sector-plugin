// What a note's properties mean, kept consistent with each other: valid
// values, values worked out from others, and the summary they produce. Pure.
import { formatHex, toSectorHex } from "./coordinates";
import { orbitKinds, starKinds, tables, type OrbitKind, type StarKind } from "./generator";
import { bodyScale, hasWorldMap, rollBodyScale, type BodyScale } from "./worlds";
import { MOON_SIZES, defaultMoonWorldType, hasMoonMap, moonKindName, moonKinds } from "./moons";

export type Properties = Record<string, unknown>;
/** Changes to make: a value to set, or undefined to remove the property. */
export type PropertyPatch = Record<string, string | number | undefined>;

export const BARREN = "Barren";
const BARREN_DESCRIPTION = "Airless rock: plains, highlands, craters and rifts.";

/** World types any mapped world may have: the generator's planet types plus Barren. */
export const worldTypes: readonly string[] = [...tables.planetTypes.map((p) => p.name), BARREN];
export const civilizations: readonly string[] = tables.civilizations.map((c) => c.name);
export const features: readonly string[] = tables.features.map((f) => f.name);
export const MAX_SIZE = 12;

const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined);

export function defaultWorldType(kind: string): string | undefined {
	return kind === "rocky" ? BARREN : kind === "habitable" ? "Terrestrial" : undefined;
}

export function isOrbitKind(kind: unknown): kind is OrbitKind {
	return typeof kind === "string" && (orbitKinds as readonly string[]).includes(kind);
}

const mapped = (kind: unknown): kind is OrbitKind => isOrbitKind(kind) && hasWorldMap(kind);

/** A valid size, or undefined. */
export function sizeOf(fm: Properties): number | undefined {
	const size = Number(fm.size);
	return Number.isInteger(size) && size >= 1 && size <= MAX_SIZE ? size : undefined;
}

/**
 * Properties to change so an orbit note is consistent: a mapped world gets a
 * size and world type if it lacks them, and its scale follows its size.
 */
export function syncOrbit(fm: Properties, sectorSeed: number, spacerId: string): PropertyPatch {
	const patch: PropertyPatch = {};
	const kind = fm.kind;
	if (!mapped(kind)) return patch;
	if (text(fm.world_type) === undefined) patch.world_type = defaultWorldType(kind);
	let scale: BodyScale | undefined;
	const size = sizeOf(fm);
	if (size !== undefined) scale = bodyScale(size);
	else if (fm.size === undefined || fm.size === null || fm.size === "") scale = rollBodyScale(kind, sectorSeed, spacerId);
	if (scale) {
		for (const [key, value] of Object.entries(scale)) if (fm[key] !== value) patch[key] = value;
	}
	return patch;
}

/**
 * Properties to change so a moon note is consistent: a moon with a world map
 * gets a world type and size if it lacks them, and its scale follows its size.
 */
export function syncMoon(fm: Properties, sectorSeed: number, spacerId: string): PropertyPatch {
	const patch: PropertyPatch = {};
	const kind = fm.kind;
	if (!hasMoonMap(kind)) return patch;
	if (text(fm.world_type) === undefined) patch.world_type = defaultMoonWorldType(kind);
	let scale: BodyScale | undefined;
	const size = sizeOf(fm);
	if (size !== undefined) scale = bodyScale(size);
	else if (fm.size === undefined || fm.size === null || fm.size === "") scale = rollBodyScale("moon", sectorSeed, spacerId);
	if (scale) {
		for (const [key, value] of Object.entries(scale)) if (fm[key] !== value) patch[key] = value;
	}
	return patch;
}

/** The star kind of a star from the generator's table, if it is one. */
export function starKindOf(star: unknown): StarKind | undefined {
	const name = text(star);
	return tables.stars.find((s) => s.name === name)?.kind;
}

/**
 * Properties to change so a system note is consistent: a star from the table
 * brings its star kind, which colours the maps. A star of your own keeps
 * whatever star_kind you set.
 */
export function syncSystem(fm: Properties): PropertyPatch {
	const kind = starKindOf(fm.star);
	return kind !== undefined && fm.star_kind !== kind ? { star_kind: kind } : {};
}

export interface SystemChoices {
	star: string;
	starKind: StarKind;
	event: string;
}

/** The changes that make a system note match the Edit system form. */
export function systemPatch(choices: SystemChoices): PropertyPatch {
	return { star: choices.star, star_kind: choices.starKind, event: choices.event };
}

/** Problems with values the plugin can't use, for a notice. */
export function problems(type: string, fm: Properties): string[] {
	const found: string[] = [];
	const check = (key: string, allowed: readonly string[], hint = "") => {
		const value = text(fm[key]);
		if (value !== undefined && !allowed.includes(value)) found.push(`${key} "${value}" isn't one of ${allowed.join(", ")}.${hint}`);
	};
	if (type === "orbit") {
		check("kind", orbitKinds, worldTypes.includes(text(fm.kind) ?? "") ? " World types such as this go in world_type." : "");
		if (mapped(fm.kind)) {
			check("world_type", worldTypes);
			if (fm.size !== undefined && fm.size !== null && fm.size !== "" && sizeOf(fm) === undefined) found.push(`size "${String(fm.size)}" isn't a whole number from 1 to ${MAX_SIZE}.`);
		}
		check("civilization", civilizations);
		check("feature", features);
	} else if (type === "system") {
		check("star_kind", starKinds);
	} else if (type === "moon") {
		check("kind", moonKinds);
		if (hasMoonMap(fm.kind)) {
			check("world_type", worldTypes);
			if (fm.size !== undefined && fm.size !== null && fm.size !== "" && sizeOf(fm) === undefined) found.push(`size "${String(fm.size)}" isn't a whole number from 1 to ${MAX_SIZE}.`);
		}
		check("civilization", civilizations);
		check("feature", features);
	}
	return found;
}

function described(name: string, tags: readonly string[] | undefined): string {
	return tags && tags.length > 0 ? `${name} (${tags.join(", ")})` : name;
}

const fmt = (n: number): string => n.toLocaleString("en-US");

function orbitSummary(fm: Properties): string[] {
	const kind = text(fm.kind) ?? "";
	const row = tables.orbits.find((o) => o.kind === kind);
	const lines = [`**Orbit ${text(fm.orbit) ?? "?"}:** ${row ? described(row.name, row.tags) : kind}`];
	lines.push(...worldLines(fm));
	const size = sizeOf(fm);
	if (size !== undefined && mapped(fm.kind)) {
		const scale = bodyScale(size);
		lines.push(`**Size:** ${size}, ${fmt(scale.diameter_km)} km across; map hexes of ${fmt(scale.hex_km)} km`);
	}
	const rings = text(fm.rings);
	if (rings) lines.push(`**Rings:** ${rings}`);
	const moons = Number(fm.moon_count);
	if (fm.moon_count !== undefined && Number.isInteger(moons)) lines.push(`**Moons:** ${moons === 0 ? "none" : moons}`);
	return lines;
}

/** Shared by moons and orbits: world type, civilization and feature lines. */
function worldLines(fm: Properties): string[] {
	const lines: string[] = [];
	const worldType = text(fm.world_type);
	if (worldType) {
		const description = worldType === BARREN ? BARREN_DESCRIPTION : tables.planetTypes.find((p) => p.name === worldType)?.description;
		lines.push(`**World type:** ${worldType}.${description ? ` ${description}` : ""}`);
	}
	const civilization = text(fm.civilization);
	if (civilization) lines.push(`**Civilization:** ${described(civilization, tables.civilizations.find((c) => c.name === civilization)?.tags)}`);
	const feature = text(fm.feature);
	if (feature) lines.push(`**Feature:** ${described(feature, tables.features.find((f) => f.name === feature)?.tags)}`);
	return lines;
}

/** Traits as typed: a list, or a single text. */
function traitsOf(fm: Properties): string[] {
	const value = fm.traits;
	if (Array.isArray(value)) return value.map((v) => text(v)).filter((v): v is string => v !== undefined);
	const single = text(value);
	return single ? [single] : [];
}

function moonSummary(fm: Properties): string[] {
	const kind = text(fm.kind) ?? "";
	const lines = [`**Moon ${text(fm.moon) ?? "?"}:** ${described(moonKindName(kind) ?? kind, traitsOf(fm))}`, ...worldLines(fm)];
	const size = sizeOf(fm);
	if (size !== undefined && hasMoonMap(fm.kind)) {
		const scale = bodyScale(size);
		const named = MOON_SIZES.find((m) => m.size === size);
		lines.push(`**Size:** ${named ? `${named.name} (${size})` : size}, ${fmt(scale.diameter_km)} km across; map hexes of ${fmt(scale.hex_km)} km`);
	} else if (kind === "asteroid") {
		lines.push("**Size:** tiny");
	}
	return lines;
}

function stationSummary(fm: Properties): string[] {
	const lines = [`**Station ${text(fm.station) ?? "?"}:** ${described(text(fm.role) ?? "Station", traitsOf(fm))}`];
	const count = text(fm.count);
	if (count) lines.push(`**Count:** ${count}`);
	return lines;
}

function systemSummary(fm: Properties): string[] {
	const star = text(fm.star) ?? "";
	const row = tables.stars.find((s) => s.name === star);
	return [`**Star:** ${described(star, row?.tags)}`, `**Event:** ${text(fm.event) ?? "None"}`];
}

function subsectorSummary(id: string): string[] {
	const first = toSectorHex({ subsector: id, x: 1, y: 1 });
	const last = toSectorHex({ subsector: id, x: 8, y: 10 });
	return [`**Subsector ${id}:** sector hexes ${formatHex(first.x, first.y)}–${formatHex(last.x, last.y)}`];
}

function sectorSummary(fm: Properties): string[] {
	const lines = ["**Subsectors:** A–P, in a 4×4 grid with A–D on the top row"];
	const threshold = Number(fm.threshold);
	if (fm.threshold !== undefined && Number.isFinite(threshold)) lines.push(`**Systems:** a hex holds a system on a d6 roll of ${threshold}${threshold < 6 ? "+" : ""}`);
	if (fm.exploration === "revealed") lines.push("**Exploration:** the sector is rolled and kept hidden; Explore hex on a subsector note reveals one hex at a time");
	else if (fm.exploration === "live") lines.push("**Exploration:** nothing exists until it is explored; Explore hex on a subsector note rolls one hex at a time");
	return lines;
}

/** The summary lines of a note, from its current properties. */
export function summaryLines(type: string, fm: Properties): string[] {
	switch (type) {
		case "sector":
			return sectorSummary(fm);
		case "subsector":
			return subsectorSummary(text(fm.spacer_id) ?? "");
		case "system":
			return systemSummary(fm);
		case "orbit":
			return orbitSummary(fm);
		case "moon":
			return moonSummary(fm);
		case "station":
			return stationSummary(fm);
		default:
			return [];
	}
}

export const summaryBody = (lines: readonly string[]): string => lines.map((l) => `- ${l}`).join("\n");

export interface OrbitChoices {
	kind: OrbitKind;
	worldType: string;
	size: number;
	/** Empty for none. */
	civilization: string;
	feature: string;
}

/** The changes that make an orbit note match the Edit orbit form. */
export function orbitPatch(choices: OrbitChoices, current: Properties): PropertyPatch {
	const patch: PropertyPatch = { kind: choices.kind };
	if (hasWorldMap(choices.kind)) {
		patch.world_type = choices.worldType || defaultWorldType(choices.kind);
		Object.assign(patch, bodyScale(choices.size));
	} else {
		for (const key of ["world_type", "size", "diameter_km", "hexes_per_edge", "hex_km"]) if (key in current) patch[key] = undefined;
	}
	for (const key of ["civilization", "feature"] as const) {
		if (choices[key]) patch[key] = choices[key];
		else if (key in current) patch[key] = undefined;
	}
	return patch;
}

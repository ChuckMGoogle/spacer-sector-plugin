// World size and map scale. See §10 of docs/implementation-plan.md.
import type { OrbitKind } from "./generator";
import { randomInt, seededRandom } from "./random";

/** Proposed starting ranges, to be tuned after the first maps. */
export const SIZE_RANGES: Readonly<Partial<Record<OrbitKind | "moon", readonly [number, number]>>> = {
	rocky: [1, 7],
	habitable: [4, 9],
	moon: [1, 4],
};

export const KM_PER_SIZE = 1600;

export interface BodyScale {
	size: number;
	diameter_km: number;
	hexes_per_edge: number;
	hex_km: number;
}

export function hasWorldMap(kind: OrbitKind | "moon"): boolean {
	return SIZE_RANGES[kind] !== undefined;
}

export function bodyScale(size: number): BodyScale {
	const diameter = size * KM_PER_SIZE;
	const n = Math.max(2, size);
	return { size, diameter_km: diameter, hexes_per_edge: n, hex_km: Math.round((Math.PI * diameter) / (5 * n)) };
}

/** Rolls a body's size from its sector seed and spacer_id. Undefined for kinds without world maps. */
export function rollBodyScale(kind: OrbitKind | "moon", sectorSeed: number, spacerId: string): BodyScale | undefined {
	const range = SIZE_RANGES[kind];
	if (!range) return undefined;
	return bodyScale(randomInt(seededRandom(sectorSeed, spacerId, "size"), range[0], range[1]));
}

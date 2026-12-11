// Seeded randomness. Every random choice the plugin makes, beyond the
// generator's own rolls, comes from sector_seed plus the item's spacer_id and
// a purpose, so doing it again gives the same result.
import type { Random } from "./generator";

/** xmur3 string hash, reduced to one 32-bit value. */
export function hashString(text: string): number {
	let h = 1779033703 ^ text.length;
	for (let i = 0; i < text.length; i++) {
		h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
		h = (h << 13) | (h >>> 19);
	}
	h = Math.imul(h ^ (h >>> 16), 2246822507);
	h = Math.imul(h ^ (h >>> 13), 3266489909);
	return (h ^ (h >>> 16)) >>> 0;
}

/** mulberry32: a small, fast 32-bit generator returning numbers in [0, 1). */
export function mulberry32(seed: number): Random {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** A random source for one purpose of one item, e.g. seededRandom(seed, "1303-3", "size"). */
export function seededRandom(sectorSeed: number, spacerId: string, purpose: string): Random {
	return mulberry32(hashString(`${sectorSeed}|${spacerId}|${purpose}`));
}

/** An integer from min to max inclusive. */
export function randomInt(random: Random, min: number, max: number): number {
	return min + Math.floor(random() * (max - min + 1));
}

/** A new sector seed: a positive 32-bit integer. */
export function newSectorSeed(random: Random = Math.random): number {
	return 1 + Math.floor(random() * 0xfffffffe);
}

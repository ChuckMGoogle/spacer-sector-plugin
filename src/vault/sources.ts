// The two ways a new sector starts: rolled from a seed, or read from the web
// generator's JSON export.
import type { SpacerSettings } from "../settings";
import { generateSector, restoreSectorFile } from "../model/generator";
import { SECTOR_ID } from "../model/ids";
import { seededRandom } from "../model/random";
import { planSector, type SectorPlan } from "./plan";

/** Rolls a new sector. The same seed and threshold always give the same sector. */
export function planGeneratedSector(name: string, threshold: number, seed: number, settings: SpacerSettings): SectorPlan {
	const subsectors = generateSector(seededRandom(seed, SECTOR_ID, "sector"), threshold);
	return planSector({ name, seed, threshold, subsectors, origin: "generated" }, settings);
}

/**
 * Plans a new sector from a JSON export. The export has no sector name or
 * seed, so both come from the caller. Throws on a file that isn't a valid
 * export.
 */
export function planImportedSector(file: unknown, name: string, seed: number, settings: SpacerSettings): SectorPlan {
	const { sector, sectorThreshold } = restoreSectorFile(file);
	return planSector({ name, seed, threshold: sectorThreshold, subsectors: sector, origin: "imported" }, settings);
}

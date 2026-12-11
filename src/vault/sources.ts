// The ways a new sector starts: rolled from a seed, or read from the web
// generator's JSON export; with every note now, or explored hex by hex.
import type { SpacerSettings } from "../settings";
import { CONTENTS_FILE, sectorFileText, unexploredSubsectors, type SectorStart } from "../model/exploration";
import { generateSector, restoreSectorFile, type Subsector } from "../model/generator";
import { SECTOR_ID } from "../model/ids";
import { seededRandom } from "../model/random";
import { joinPath } from "./layout";
import { planSector, type SectorPlan, type SectorInput } from "./plan";

function planStart(input: Omit<SectorInput, "exploration">, start: SectorStart, settings: SpacerSettings): SectorPlan {
	if (start === "full") return planSector(input, settings);
	if (start === "live") return planSector({ ...input, subsectors: unexploredSubsectors(input.subsectors), exploration: "live" }, settings);
	// Revealed: the rolled sector is kept whole in one file and the notes start empty.
	const plan = planSector({ ...input, subsectors: unexploredSubsectors(input.subsectors), exploration: "revealed" }, settings);
	const root = plan.folders[0] as string;
	return { ...plan, files: [{ path: joinPath(root, CONTENTS_FILE), text: sectorFileText(input.subsectors, input.threshold) }] };
}

/** Rolls a new sector. The same seed and threshold always give the same sector. */
export function planGeneratedSector(name: string, threshold: number, seed: number, settings: SpacerSettings, start: SectorStart = "full"): SectorPlan {
	// A live sector rolls nothing now.
	const subsectors: Subsector[] = start === "live" ? unexploredSubsectors() : generateSector(seededRandom(seed, SECTOR_ID, "sector"), threshold);
	return planStart({ name, seed, threshold, subsectors, origin: "generated" }, start, settings);
}

/**
 * Plans a new sector from a JSON export. The export has no sector name or
 * seed, so both come from the caller. Throws on a file that isn't a valid
 * export. A live start makes no sense for a file that is already rolled.
 */
export function planImportedSector(file: unknown, name: string, seed: number, settings: SpacerSettings, start: Exclude<SectorStart, "live"> = "full"): SectorPlan {
	const { sector, sectorThreshold } = restoreSectorFile(file);
	return planStart({ name, seed, threshold: sectorThreshold, subsectors: sector, origin: "imported" }, start, settings);
}

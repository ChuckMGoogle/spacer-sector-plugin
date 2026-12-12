// A world map from an orbit or moon note's properties. Pure.
import { parseSpacerId } from "../model/ids";
import { mapFileName } from "../model/naming";
import { seededRandom } from "../model/random";
import { bodyScale, hasWorldMap, rollBodyScale } from "../model/worlds";
import { hasMoonMap } from "../model/moons";
import { joinPath } from "../vault/layout";
import { generateWorld } from "../worldgen/terrain";
import type { NoteRecord } from "./model";
import type { MapFile } from "./targets";
import { renderWorldMap } from "./world-map";

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** True when the note is a body that has a world map. */
export function isMappedWorld(record: Pick<NoteRecord, "spacerType" | "frontmatter">): boolean {
	const kind = str(record.frontmatter.kind);
	if (record.spacerType === "moon") return hasMoonMap(kind);
	return record.spacerType === "orbit" && kind !== undefined && hasWorldMap(kind as Parameters<typeof hasWorldMap>[0]);
}

export function worldMapPath(sector: string, mapsFolder: string, spacerId: string): string {
	return joinPath(mapsFolder, mapFileName(sector, "world", spacerId));
}

/**
 * The world map of an orbit note, drawn from its current properties. The
 * terrain comes from sector_seed and spacer_id, so it is the same each time
 * for the same properties.
 */
export function worldMapFile(sector: string, sectorSeed: number, mapsFolder: string, record: NoteRecord): MapFile | undefined {
	if (!isMappedWorld(record)) return undefined;
	parseSpacerId(record.spacerId);
	const fm = record.frontmatter;
	const moon = record.spacerType === "moon";
	// A moon's terrain is drawn as a rocky or habitable world's, decided by its world type.
	const kind = (moon ? (fm.kind === "habitable" ? "habitable" : "rocky") : str(fm.kind)) as Parameters<typeof rollBodyScale>[0];
	const size = Number(fm.size);
	const scale = Number.isFinite(size) && size >= 1 ? bodyScale(Math.round(size)) : rollBodyScale(moon ? "moon" : kind, sectorSeed, record.spacerId);
	if (!scale) return undefined;
	const worldType = str(fm.world_type);
	const feature = str(fm.feature);
	return {
		path: worldMapPath(sector, mapsFolder, record.spacerId),
		render: () => {
			const world = generateWorld({
				random: (purpose) => seededRandom(sectorSeed, record.spacerId, `world:${purpose}`),
				kind,
				n: scale.hexes_per_edge,
				...(worldType ? { worldType } : {}),
				...(feature ? { feature } : {}),
			});
			return renderWorldMap(world, {
				sector,
				spacerId: record.spacerId,
				label: record.basename,
				kind: moon ? "moon" : kind,
				scale,
				...(worldType ? { worldType } : {}),
				...(feature ? { feature } : {}),
			});
		},
	};
}

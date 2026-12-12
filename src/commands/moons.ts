// Roll moons, Add moon and Add station, on a planet's note. A planet's first
// moon or station moves its note into a folder of its own name, which then
// holds them. See §14 of the plan and docs/moon-rules-proposal.md.
import { Notice, TFile, TFolder, normalizePath, type App } from "obsidian";
import type { SpacerSettings } from "../settings";
import { parseSpacerId } from "../model/ids";
import { canHaveMoons, customMoon, rollMoons } from "../model/moons";
import { isOrbitKind } from "../model/properties";
import { planMoons, planStation, type AddedAroundPlanet, type Planet } from "../vault/additions";
import { withMoonViews } from "../vault/base";
import { CHILD_VIEWS } from "../vault/plan";
import { renameAll } from "../vault/rename";
import { findSection, insertSectionBefore, replaceSectionBody } from "../vault/sections";
import { mapsFolderFor } from "../vault/maps";
import { mapFileName } from "../model/naming";
import { joinPath } from "../vault/layout";
import { ancestor, createNotes } from "../vault/writer";
import { AddMoonModal, AddStationModal } from "../ui/forms";
import { additionFor, type Addition } from "./additions";
import { redrawFor } from "./rename";
import { spacerType } from "./sector-notes";

const MOONS_HEADING = "Moons";

/** The orbit a note is, if it is an orbit note. */
function orbitOf(app: App, file: TFile): { hex: string; orbit: number } | undefined {
	if (spacerType(app, file) !== "orbit") return undefined;
	try {
		const id = parseSpacerId(String(app.metadataCache.getFileCache(file)?.frontmatter?.spacer_id ?? ""));
		return id.type === "orbit" ? { hex: id.hex, orbit: id.orbit } : undefined;
	} catch {
		return undefined;
	}
}

const kindOf = (app: App, file: TFile): unknown => app.metadataCache.getFileCache(file)?.frontmatter?.kind;

/** Any orbit can have stations; moons are for planets: gas giants, rocky and habitable worlds. */
export const isPlanetNote = (app: App, file: TFile | null): file is TFile => file !== null && orbitOf(app, file) !== undefined;
export const canHoldMoons = (app: App, file: TFile | null): file is TFile => isPlanetNote(app, file) && canHaveMoons(kindOf(app, file));

/** Roll moons: once per planet, before it has any. */
export function canRollMoons(app: App, file: TFile | null): file is TFile {
	if (!canHoldMoons(app, file)) return false;
	const fm = app.metadataCache.getFileCache(file)?.frontmatter;
	return fm?.moon_count === undefined || fm.moon_count === null || fm.moon_count === "";
}

interface PlanetContext {
	addition: Addition;
	planet: Planet;
	/** Numbers of the planet's moons, and of its stations. */
	moons: number[];
	stations: number[];
}

function planetContext(app: App, settings: SpacerSettings, file: TFile): PlanetContext | undefined {
	const orbit = orbitOf(app, file);
	const addition = additionFor(app, settings, file);
	if (!orbit || !addition) return undefined;
	const system = addition.context.notes.find((n) => n.spacerType === "system" && n.spacerId === orbit.hex);
	if (!system) {
		new Notice(`${file.basename} has no system note.`);
		return undefined;
	}
	const moons: number[] = [];
	const stations: number[] = [];
	for (const note of addition.context.notes) {
		let id;
		try {
			id = parseSpacerId(note.spacerId);
		} catch {
			continue;
		}
		if ((id.type === "moon" || id.type === "station") && id.hex === orbit.hex && id.orbit === orbit.orbit) (id.type === "moon" ? moons : stations).push(id.type === "moon" ? id.moon : id.station);
	}
	return { addition, planet: { path: file.path, basename: file.basename, hex: orbit.hex, orbit: orbit.orbit, systemPath: system.path }, moons, stations };
}

const next = (used: readonly number[]): number => (used.length === 0 ? 1 : Math.max(...used) + 1);

/**
 * Creates the planned moons or stations: first moves the planet note into its
 * own folder if it needs one, then writes the notes, then gives the planet
 * note its Moons section and updates its properties.
 */
async function addAroundPlanet(app: App, settings: SpacerSettings, file: TFile, context: PlanetContext, added: AddedAroundPlanet, properties: Record<string, unknown>): Promise<TFile[]> {
	if ("error" in added) {
		new Notice(added.error);
		return [];
	}
	const { addition } = context;
	const root = addition.context.root;
	try {
		if (added.move) {
			const folder = normalizePath(added.move.to.slice(0, added.move.to.lastIndexOf("/")));
			if (!(app.vault.getAbstractFileByPath(folder) instanceof TFolder)) await app.vault.createFolder(folder);
			await renameAll(app, [{ item: file, toPath: added.move.to }], { scopeBefore: root });
		}
		const sectorPath = addition.add.sectorPath;
		const systemPath = context.planet.systemPath;
		// The Up line: sector, subsector, system, planet.
		const systemFile = app.vault.getAbstractFileByPath(systemPath);
		const subsectorLink = systemFile instanceof TFile ? app.metadataCache.getFileCache(systemFile)?.frontmatterLinks?.find((l) => l.key === "subsector") : undefined;
		const subsectorFile = subsectorLink ? app.metadataCache.getFirstLinkpathDest(subsectorLink.link, systemPath) : null;
		const ancestors = [ancestor(sectorPath)];
		if (subsectorFile) ancestors.push(ancestor(subsectorFile.path, sectorPath));
		ancestors.push(ancestor(systemPath, subsectorFile?.path ?? sectorPath), ancestor(added.planetPath, systemPath));
		const created = await createNotes(app, added.notes, ancestors, addition.basePath);

		await setProperties(app, file, properties);
		await finishPlanet(app, settings, file, context);
		return created;
	} catch (error) {
		new Notice(`Couldn't add to ${file.basename}: ${error instanceof Error ? error.message : String(error)}`, 10000);
		return [];
	}
}

/** Sets a planet's properties and waits until Obsidian has indexed them, so the maps drawn next see them. */
async function setProperties(app: App, file: TFile, properties: Record<string, unknown>): Promise<void> {
	const entries = Object.entries(properties).filter(([, v]) => v !== undefined);
	if (entries.length === 0) return;
	const indexed = new Promise<void>((resolve) => {
		const ref = app.metadataCache.on("changed", (changed) => {
			if (changed !== file) return;
			app.metadataCache.offref(ref);
			resolve();
		});
		window.setTimeout(() => {
			app.metadataCache.offref(ref);
			resolve();
		}, 2000);
	});
	await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
		for (const [key, value] of entries) fm[key] = value;
	});
	await indexed;
}

/** Draws the planet's moon map, then gives its note the Moons section that shows it. */
async function finishPlanet(app: App, settings: SpacerSettings, file: TFile, context: PlanetContext): Promise<void> {
	const { addition, planet } = context;
	const planetId = `${planet.hex}-${planet.orbit}`;
	await redrawFor(app, settings, addition.context.sectorNote, planetId);
	const mapPath = joinPath(mapsFolderFor(settings, addition.context.root), mapFileName(addition.add.sector, "moons", planetId));
	await addMoonsSection(app, file, addition.basePath, mapPath);
}

/**
 * Gives a planet note its Moons section, with its moon map and the list of
 * what is around it, and the sector's .base file the view the list embeds.
 */
async function addMoonsSection(app: App, planet: TFile, basePath: string, mapPath: string): Promise<void> {
	const base = app.vault.getAbstractFileByPath(normalizePath(basePath));
	if (base instanceof TFile) await app.vault.process(base, withMoonViews);
	const map = `![[${mapPath}]]`;
	const list = `![[${basePath.replace(/\.base$/, "")}.base#${CHILD_VIEWS.moons}]]`;
	await app.vault.process(planet, (text) => {
		const section = findSection(text, MOONS_HEADING);
		if (!section) return insertSectionBefore(text, MOONS_HEADING, `${map}\n\n${list}`, "Notes");
		// A section from before moon maps: the map goes at its top.
		return section.text.includes(map) ? text : replaceSectionBody(text, MOONS_HEADING, `${map}\n\n${section.text}`);
	});
}

export function rollMoonsFor(app: App, settings: SpacerSettings, file: TFile): void {
	const context = planetContext(app, settings, file);
	const kind = kindOf(app, file);
	if (!context || !isOrbitKind(kind)) return;
	const rolled = rollMoons(kind, Math.random);
	const first = next(context.moons);
	const moons = rolled.moons.map((moon) => ({ moon: { ...moon, number: moon.number + first - 1 } }));
	const count = context.moons.length + moons.length;
	const properties: Record<string, unknown> = { moon_count: count, ...(rolled.rings ? { rings: rolled.rings } : {}) };
	void (async () => {
		if (moons.length === 0) {
			// No moons: the planet stays where it is, with a map that says so.
			await setProperties(app, file, properties);
			await finishPlanet(app, settings, file, context);
			new Notice(`${file.basename} has no moons${rolled.rings ? `, but it has rings: ${rolled.rings}` : ""}.`);
			return;
		}
		const created = await addAroundPlanet(app, settings, file, context, planMoons(context.addition.add, context.planet, moons, "discovered"), properties);
		if (created.length > 0) {
			const kinds = rolled.moons.map((m) => m.name).join(", ");
			new Notice(`${file.basename}: ${created.length} ${created.length === 1 ? "moon" : "moons"} (${kinds})${rolled.rings ? `, rings: ${rolled.rings}` : ""}.`);
		}
	})();
}

export function addMoon(app: App, settings: SpacerSettings, file: TFile): void {
	const context = planetContext(app, settings, file);
	if (!context) return;
	new AddMoonModal(app, file.basename, context.moons, next(context.moons), (form) => {
		const moon = customMoon({ number: form.number, kind: form.kind, size: form.size, worldType: form.worldType, civilization: form.civilization, feature: form.feature });
		const added = planMoons(context.addition.add, context.planet, [{ moon, wantedName: form.name }], "custom");
		void addAroundPlanet(app, settings, file, context, added, { moon_count: context.moons.length + 1 }).then(async ([note]) => {
			if (note) await app.workspace.getLeaf(false).openFile(note);
		});
	}).open();
}

export function addStation(app: App, settings: SpacerSettings, file: TFile): void {
	const context = planetContext(app, settings, file);
	if (!context) return;
	new AddStationModal(app, file.basename, context.stations, next(context.stations), (form) => {
		const added = planStation(context.addition.add, context.planet, { number: form.number, role: form.role, count: form.count, name: form.name });
		void addAroundPlanet(app, settings, file, context, added, {}).then(async ([note]) => {
			if (note) await app.workspace.getLeaf(false).openFile(note);
		});
	}).open();
}

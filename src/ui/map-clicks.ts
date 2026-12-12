// Clicking a sector map embedded in a note opens the subsector clicked. On a
// subsector map, clicking a hex opens its system, or a menu of what can be
// done there: explore it, or add a system. On a system map, clicking an orbit
// opens its note. On a moon map, clicking a moon or station opens its note,
// and clicking empty space offers to add one.
import { Keymap, Menu, TFile, type App, type Plugin } from "obsidian";
import type { SpacerSettings } from "../settings";
import { sectorHexNumber, subsectorHexLabel, type LocalHex } from "../model/coordinates";
import { emptyHexesOf, explorationOf } from "../model/exploration";
import { bodyUnder, hexUnder, mapInfo, orbitSlotUnder } from "../render/map-hit";
import { mapsFolderFor } from "../vault/maps";

export interface HexActions {
	exploreHex: (subsectorNote: TFile, at: LocalHex) => void;
	discoverSystem: (subsectorNote: TFile, at: LocalHex) => void;
	addSystem: (subsectorNote: TFile, at: LocalHex) => void;
	/** On a moon map's empty space. Roll moons is offered only where it applies. */
	addMoon: (planetNote: TFile) => void;
	/** Belts and derelicts have no moons, only stations. */
	canAddMoon: (planetNote: TFile) => boolean;
	addStation: (planetNote: TFile) => void;
	rollMoons?: { isAvailable: (planetNote: TFile) => boolean; run: (planetNote: TFile) => void };
}

const CLICKABLE = "spacer-map-clickable";

/** The map file an embedded image shows, from the embed's link. */
function embeddedFile(app: App, img: HTMLImageElement): TFile | undefined {
	const link = img.closest(".internal-embed")?.getAttribute("src");
	if (!link || !/\.svg(#.*)?$/i.test(link)) return undefined;
	const target = link.replace(/#.*$/, "");
	const source = app.workspace.getActiveFile()?.path ?? "";
	const file = app.metadataCache.getFirstLinkpathDest(target, source);
	// Sector, subsector, system and moon maps only, by their fixed file names.
	return file instanceof TFile && / (sector|subsector [A-P]|system \d{4}|moons \d{4}-\d+)$/.test(file.basename) ? file : undefined;
}

export function registerMapClicks(plugin: Plugin, settings: SpacerSettings, actions: HexActions): void {
	const { app } = plugin;
	const infoCache = new Map<string, { mtime: number; info: ReturnType<typeof mapInfo> }>();

	const infoOf = async (file: TFile) => {
		const cached = infoCache.get(file.path);
		if (cached && cached.mtime === file.stat.mtime) return cached.info;
		const info = mapInfo(await app.vault.cachedRead(file));
		infoCache.set(file.path, { mtime: file.stat.mtime, info });
		return info;
	};

	/** The sector note whose maps folder holds this map. */
	const sectorNoteFor = (map: TFile, sector: string): TFile | undefined =>
		app.vault.getMarkdownFiles().find((f) => {
			if (f.basename !== sector || app.metadataCache.getFileCache(f)?.frontmatter?.spacer_type !== "sector") return false;
			return mapsFolderFor(settings, f.parent?.path ?? "") === map.parent?.path;
		});

	/** Notes of the sector, found by spacer_id. */
	const noteById = (root: string, type: string, id: string): TFile | undefined =>
		app.vault.getMarkdownFiles().find((f) => {
			if (!f.path.startsWith(`${root}/`)) return false;
			const fm = app.metadataCache.getFileCache(f)?.frontmatter;
			return fm?.spacer_type === type && String(fm?.spacer_id) === id;
		});

	const isMapImage = (target: EventTarget | null): target is HTMLImageElement => target instanceof HTMLImageElement && embeddedFile(app, target) !== undefined;

	// A pointer over maps, so they look clickable.
	plugin.registerDomEvent(document, "mouseover", (event) => {
		if (isMapImage(event.target)) event.target.classList.add(CLICKABLE);
	});

	plugin.registerDomEvent(
		document,
		"click",
		(event) => {
			const img = event.target;
			if (!(img instanceof HTMLImageElement)) return;
			const map = embeddedFile(app, img);
			if (!map) return;
			void (async () => {
				const info = await infoOf(map);
				if (!info) return;
				const sectorNote = sectorNoteFor(map, info.sector);
				if (!sectorNote) return;

				// From the click to the map's own units: the image shows the whole viewBox.
				const rect = img.getBoundingClientRect();
				const width = img.naturalWidth || rect.width;
				const height = img.naturalHeight || rect.height;
				const x = ((event.clientX - rect.left) * width) / rect.width;
				const y = ((event.clientY - rect.top) * height) / rect.height;
				if (info.kind === "system") {
					const slot = orbitSlotUnder(x, y, info.orbits.length);
					if (slot !== undefined) openOrbit(event, sectorNote, info.hex, info.orbits[slot]!);
					return;
				}
				if (info.kind === "moons") {
					clickMoonMap(event, sectorNote, info.planet, bodyUnder(info.bodies, x, y));
					return;
				}
				const local = hexUnder(info.kind, x, y, info.kind === "subsector" ? info.subsector : undefined);
				if (!local) return;
				if (info.kind === "sector") openSubsector(event, sectorNote, local);
				else showMenu(event, sectorNote, local);
			})();
			// Keep Obsidian from also treating the click as one on the embed.
			event.preventDefault();
			event.stopPropagation();
		},
		{ capture: true },
	);

	// The sector map is for finding your way: a click opens the subsector, whose map has the hex actions.
	const openSubsector = (event: MouseEvent, sectorNote: TFile, local: LocalHex) => {
		const subsectorNote = noteById(sectorNote.parent?.path ?? "", "subsector", local.subsector);
		if (subsectorNote) void app.workspace.getLeaf(Keymap.isModEvent(event)).openFile(subsectorNote);
	};

	/** A moon or station opens its note, the planet its own; empty space offers to add one. */
	const clickMoonMap = (event: MouseEvent, sectorNote: TFile, planetId: string, key: string | undefined) => {
		const root = sectorNote.parent?.path ?? "";
		const planet = noteById(root, "orbit", planetId);
		if (!planet) return;
		const open = (note: TFile | undefined) => note && void app.workspace.getLeaf(Keymap.isModEvent(event)).openFile(note);
		if (key === "planet") return open(planet);
		if (key) return open(noteById(root, key.startsWith("m") ? "moon" : "station", `${planetId}-${key}`));
		const menu = new Menu();
		menu.addItem((item) => item.setTitle(planet.basename).setIsLabel(true));
		if (actions.rollMoons?.isAvailable(planet)) menu.addItem((item) => item.setTitle("Roll moons").setIcon("dices").onClick(() => actions.rollMoons?.run(planet)));
		if (actions.canAddMoon(planet)) menu.addItem((item) => item.setTitle("Add moon").setIcon("moon").onClick(() => actions.addMoon(planet)));
		menu.addItem((item) => item.setTitle("Add station").setIcon("satellite").onClick(() => actions.addStation(planet)));
		menu.showAtMouseEvent(event);
	};

	const openOrbit = (event: MouseEvent, sectorNote: TFile, hex: string, orbit: number) => {
		const note = noteById(sectorNote.parent?.path ?? "", "orbit", `${hex}-${orbit}`);
		if (note) void app.workspace.getLeaf(Keymap.isModEvent(event)).openFile(note);
	};

	const showMenu = (event: MouseEvent, sectorNote: TFile, local: LocalHex) => {
		const root = sectorNote.parent?.path ?? "";
		const hex = sectorHexNumber(local);
		const system = noteById(root, "system", hex);
		const subsectorNote = noteById(root, "subsector", local.subsector);
		const sectorFm = app.metadataCache.getFileCache(sectorNote)?.frontmatter;
		const exploration = explorationOf(sectorFm);
		const empty = subsectorNote ? emptyHexesOf(app.metadataCache.getFileCache(subsectorNote)?.frontmatter) : [];
		const unexplored = exploration !== undefined && !system && !empty.includes(hex);

		// A system's hex has one obvious action: open it, in a new tab on Cmd/Ctrl-click, as links do.
		if (system) {
			void app.workspace.getLeaf(Keymap.isModEvent(event)).openFile(system);
			return;
		}

		const menu = new Menu();
		menu.addItem((item) => item.setTitle(`Hex ${hex} (${subsectorHexLabel(local)})`).setIsLabel(true));
		if (subsectorNote) {
			if (unexplored) menu.addItem((item) => item.setTitle("Explore hex").setIcon("compass").onClick(() => actions.exploreHex(subsectorNote, local)));
			else if (exploration) menu.addItem((item) => item.setTitle("Explored: empty").setIsLabel(true));
			menu.addItem((item) => item.setTitle("Discover system here").setIcon("telescope").onClick(() => actions.discoverSystem(subsectorNote, local)));
			menu.addItem((item) => item.setTitle("Add system here").setIcon("sun").onClick(() => actions.addSystem(subsectorNote, local)));
		}
		menu.showAtMouseEvent(event);
	};
}

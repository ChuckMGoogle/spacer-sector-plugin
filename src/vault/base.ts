// The sector's .base file: the views from §11 of the plan, plus the views
// that notes embed to list their children.
import { CHILD_VIEWS, type SectorPlan } from "./plan";

/** Folder holding the sector's notes, from the sector note's path. */
function sectorRoot(plan: SectorPlan): string {
	const sectorNote = plan.notes.find((n) => n.spacerType === "sector");
	if (!sectorNote) throw new Error("The plan has no sector note.");
	return sectorNote.path.slice(0, sectorNote.path.lastIndexOf("/"));
}

const q = (expression: string): string => `'${expression.replace(/'/g, "''")}'`;

interface View {
	name: string;
	filters: string[];
	order: string[];
	sort: string;
}

function renderView(view: View): string {
	return [
		"  - type: table",
		`    name: ${JSON.stringify(view.name)}`,
		"    filters:",
		"      and:",
		...view.filters.map((f) => `        - ${q(f)}`),
		"    order:",
		...view.order.map((p) => `      - ${p}`),
		"    sort:",
		`      - property: ${view.sort}`,
		"        direction: ASC",
	].join("\n");
}

export function renderBase(plan: SectorPlan): string {
	const root = sectorRoot(plan);
	const views: View[] = [
		{
			name: CHILD_VIEWS.subsectors,
			filters: ['spacer_type == "subsector"'],
			order: ["file.name", "spacer_id"],
			sort: "spacer_id",
		},
		{
			name: CHILD_VIEWS.systems,
			filters: ['spacer_type == "system"', "subsector.asFile() == this.file"],
			order: ["hex", "file.name", "star", "orbit_count", "event"],
			sort: "hex",
		},
		{
			name: CHILD_VIEWS.orbits,
			filters: ['spacer_type == "orbit"', "system.asFile() == this.file"],
			order: ["orbit", "file.name", "kind", "world_type", "size"],
			sort: "orbit",
		},
		{
			name: "Systems",
			filters: ['spacer_type == "system"'],
			order: ["hex", "file.name", "star", "event", "orbit_count", "origin"],
			sort: "hex",
		},
		{
			name: "Worlds",
			filters: ['spacer_type == "orbit"'],
			order: ["system", "orbit", "file.name", "kind", "world_type", "civilization", "feature", "size"],
			sort: "spacer_id",
		},
		{
			name: "Unnamed",
			filters: ["file.basename == formula.placeholder"],
			order: ["spacer_id", "file.name", "spacer_type"],
			sort: "spacer_id",
		},
		{
			name: "Discoveries",
			filters: ['origin == "discovered" || origin == "custom"'],
			order: ["spacer_id", "file.name", "spacer_type", "origin"],
			sort: "spacer_id",
		},
	];
	// An item's placeholder, for the Unnamed view. Orbits follow their
	// system's current name.
	const placeholder = [
		'if(spacer_type == "subsector", sector.asFile().basename + " Subsector " + spacer_id,',
		' if(spacer_type == "system", sector.asFile().basename + " " + hex,',
		' if(spacer_type == "orbit", system.asFile().basename + " Orbit " + orbit, "")))',
	].join("");
	return [
		"filters:",
		"  and:",
		// Notes sit in nested folders below the sector's, so match on the path.
		`    - ${q(`file.path.startsWith(${JSON.stringify(`${root}/`)})`)}`,
		`    - ${q(`file.hasProperty("spacer_type")`)}`,
		"formulas:",
		`  placeholder: ${q(placeholder)}`,
		"views:",
		...views.map(renderView),
		"",
	].join("\n");
}

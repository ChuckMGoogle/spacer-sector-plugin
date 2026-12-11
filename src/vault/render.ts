// Renders planned notes as Markdown. Pure, so it is tested without a vault.
import { noteLink } from "./layout";
import type { FrontmatterValue, PlannedNote, SectorPlan } from "./plan";
import { locationNoteLine } from "./sections";

/**
 * YAML for the plan's front matter. Strings are always double-quoted
 * (JSON string syntax is valid YAML), so values like 0101, "yes" or text with
 * colons keep their type and meaning.
 */
export function renderFrontmatter(frontmatter: Record<string, FrontmatterValue>): string {
	const lines = ["---"];
	for (const [key, value] of Object.entries(frontmatter)) {
		if (Array.isArray(value)) {
			lines.push(`${key}:`);
			for (const item of value) lines.push(`  - ${JSON.stringify(item)}`);
		} else if (typeof value === "number") {
			lines.push(`${key}: ${value}`);
		} else {
			lines.push(`${key}: ${JSON.stringify(value)}`);
		}
	}
	lines.push("---");
	return lines.join("\n");
}

function ancestors(note: PlannedNote, byPath: Map<string, PlannedNote>): PlannedNote[] {
	const chain: PlannedNote[] = [];
	let parent = note.parentPath ? byPath.get(note.parentPath) : undefined;
	while (parent) {
		chain.unshift(parent);
		parent = parent.parentPath ? byPath.get(parent.parentPath) : undefined;
	}
	return chain;
}

/** Index of a plan's notes by path, for rendering several notes. */
export function indexPlan(plan: SectorPlan): Map<string, PlannedNote> {
	return new Map(plan.notes.map((n) => [n.path, n]));
}

export function renderNote(note: PlannedNote, plan: SectorPlan, byPath = indexPlan(plan)): string {
	const parts = [renderFrontmatter(note.frontmatter)];

	const up = ancestors(note, byPath);
	if (up.length > 0) parts.push(`**Up:** ${up.map((n) => noteLink(n.path)).join(" › ")}`);

	if (note.mapPath) parts.push(`![[${note.mapPath}]]`);

	parts.push(["## Summary", ...note.summary.map((line) => `- ${line}`)].join("\n"));

	if (note.children) {
		const base = plan.basePath.replace(/\.base$/, "");
		parts.push(`## ${note.children.heading}\n![[${base}.base#${note.children.view}]]`);
	}

	if (note.locationNotes) {
		const lines = note.locationNotes.map((l) => locationNoteLine(l.hex, l.subsectorHex, l.text));
		parts.push(["## Location notes", ...lines].join("\n"));
	}

	parts.push(note.notes ? `## Notes\n${note.notes}` : "## Notes\n");
	return parts.join("\n\n") + "\n";
}

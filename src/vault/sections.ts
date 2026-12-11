// Reading and editing level-2 sections of generated notes. Pure.

export interface Section {
	/** Index of the heading line. */
	start: number;
	/** Index of the line after the section's last line. */
	end: number;
	/** The section's text, trimmed. */
	text: string;
}

function lines(markdown: string): string[] {
	return markdown.split("\n");
}

/** Finds a "## heading" section. Undefined when the heading is missing. */
export function findSection(markdown: string, heading: string): Section | undefined {
	const all = lines(markdown);
	const start = all.findIndex((l) => l.trim() === `## ${heading}`);
	if (start < 0) return undefined;
	let end = all.length;
	for (let i = start + 1; i < all.length; i++) {
		if (/^#{1,2} /.test(all[i] as string)) {
			end = i;
			break;
		}
	}
	return { start, end, text: all.slice(start + 1, end).join("\n").trim() };
}

/** Replaces a section's body, keeping its heading. */
export function replaceSectionBody(markdown: string, heading: string, body: string): string {
	const section = findSection(markdown, heading);
	if (!section) throw new Error(`No "## ${heading}" section`);
	const all = lines(markdown);
	const after = all.slice(section.end);
	const replaced = [...all.slice(0, section.start + 1), body.trimEnd(), ...(after.length > 0 ? ["", ...after] : [""])];
	return replaced.join("\n");
}

/** Inserts a new section before another one, or at the end when that one is missing. */
export function insertSectionBefore(markdown: string, heading: string, body: string, before: string): string {
	const block = `## ${heading}\n${body.trimEnd()}\n`;
	const next = findSection(markdown, before);
	if (!next) return `${markdown.trimEnd()}\n\n${block}`;
	const all = lines(markdown);
	return [...all.slice(0, next.start), ...block.split("\n"), ...all.slice(next.start)].join("\n");
}

const LOCATION_LINE = /^- \*\*(\d{4})\*\*(?: \([A-P] \d{4}\))?:\s*(.*)$/;

/** Location notes by hex, from a subsector note's "## Location notes" lines. */
export function parseLocationNotes(sectionText: string): Map<string, string> {
	const notes = new Map<string, string>();
	for (const line of sectionText.split("\n")) {
		const match = LOCATION_LINE.exec(line.trim());
		if (match?.[1]) notes.set(match[1], (match[2] ?? "").trim());
	}
	return notes;
}

export function locationNoteLine(hex: string, subsectorHex: string, text: string): string {
	return `- **${hex}** (${subsectorHex}): ${text.replace(/\s*\n\s*/g, " ")}`;
}

/**
 * Adds a map embed to a note that lacks one: after its Up line, or at the
 * top of the body. The rest of the note is left as it is.
 */
export function insertMapEmbed(text: string, mapPath: string): string {
	const embed = `![[${mapPath}]]`;
	if (text.includes(embed)) return text;
	const up = /^\*\*Up:\*\*.*$/m.exec(text);
	if (up) {
		const end = up.index + up[0].length;
		return `${text.slice(0, end)}\n\n${embed}${text.slice(end)}`;
	}
	const fm = /^---\n[\s\S]*?\n---\n/.exec(text);
	const at = fm ? fm[0].length : 0;
	return `${text.slice(0, at)}\n${embed}\n${text.slice(at)}`;
}

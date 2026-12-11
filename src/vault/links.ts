// Rewrites wikilinks after renames. Pure.

export interface LinkTarget {
	/** Full vault path to link to; ".md" is left off for notes. */
	newTarget: string;
	/** The note's name before the renames, shown in links that still show it. */
	oldBasename: string;
	/** The note's name now. */
	basename: string;
}

/** [[target#sub|display]] and ![[embed]]. */
const LINK = /(!?)\[\[([^\]|#^]+)((?:[#^][^\]|]*)?)(?:\|([^\]]*))?\]\]/g;

/**
 * Rewrites links whose target `lookup` knows: full path, and the new name as
 * display text where the old name (or nothing) was shown. Embeds keep their
 * display part, which sets size or alt text. Links that `lookup` doesn't
 * know, such as maps not drawn yet, get the first matching prefix rewrite.
 */
export function rewriteLinks(
	text: string,
	lookup: (target: string) => LinkTarget | undefined,
	prefixRewrites: readonly (readonly [string, string])[] = [],
): string {
	return text.replace(LINK, (whole, bang: string, target: string, sub: string, display: string | undefined) => {
		const entry = lookup(target);
		if (entry) {
			if (bang) return `![[${entry.newTarget}${sub}${display === undefined ? "" : `|${display}`}]]`;
			const shown = display === undefined || display === entry.oldBasename ? entry.basename : display;
			return `[[${entry.newTarget}${sub}|${shown}]]`;
		}
		let rewritten = target;
		for (const [from, to] of prefixRewrites) {
			if (rewritten.startsWith(from)) rewritten = to + rewritten.slice(from.length);
		}
		if (rewritten === target) return whole;
		return `${bang}[[${rewritten}${sub}${display === undefined ? "" : `|${display}`}]]`;
	});
}

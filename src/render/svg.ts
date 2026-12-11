// Small helpers for writing SVG as text. Pure.

export function escapeXml(text: string): string {
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export type Attrs = Record<string, string | number | undefined>;

export function attrs(values: Attrs): string {
	let out = "";
	for (const [k, v] of Object.entries(values)) {
		if (v === undefined) continue;
		out += ` ${k}="${escapeXml(typeof v === "number" ? round(v) : v)}"`;
	}
	return out;
}

export function round(n: number): string {
	return String(Math.round(n * 100) / 100);
}

export function el(name: string, values: Attrs, children = ""): string {
	return children ? `<${name}${attrs(values)}>${children}</${name}>` : `<${name}${attrs(values)}/>`;
}

export function text(content: string, values: Attrs): string {
	return `<text${attrs(values)}>${escapeXml(content)}</text>`;
}

export function points(list: readonly (readonly [number, number])[]): string {
	return list.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");
}

export const FONT = "Helvetica, Arial, sans-serif";

/** Colours shared by all maps. Maps carry their own dark background, so they read the same in light and dark themes. */
export const PALETTE = {
	background: "#0d1321",
	hexFill: "#121b2f",
	/** Hexes of an exploration sector not explored yet. */
	unexplored: "#090d17",
	hexStroke: "#2a3a58",
	boundary: "#8094b8",
	text: "#e6ebf5",
	dimText: "#8f9cb8",
	faint: "#3a4a6a",
} as const;

export function document(width: number, height: number, title: string, body: string, data: Attrs = {}): string {
	return [
		`<svg xmlns="http://www.w3.org/2000/svg"${attrs({ width, height, viewBox: `0 0 ${round(width)} ${round(height)}`, "font-family": FONT, ...data })}>`,
		`<title>${escapeXml(title)}</title>`,
		el("rect", { x: 0, y: 0, width, height, fill: PALETTE.background }),
		body,
		"</svg>",
		"",
	].join("\n");
}

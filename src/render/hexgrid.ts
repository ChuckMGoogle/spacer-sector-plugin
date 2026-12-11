// Flat-topped hex grid with Traveller numbering: columns left to right, rows
// top to bottom, both from 1, and even columns sitting half a hex lower.
// Pure.

export interface HexGeometry {
	/** Centre to corner. */
	radius: number;
	/** Top-left offset of the grid. */
	originX: number;
	originY: number;
}

export const SQRT3 = Math.sqrt(3);

export function hexHeight(radius: number): number {
	return SQRT3 * radius;
}

export function hexCenter(g: HexGeometry, col: number, row: number): [number, number] {
	const h = hexHeight(g.radius);
	const x = g.originX + g.radius + (col - 1) * 1.5 * g.radius;
	const y = g.originY + h / 2 + (row - 1) * h + (col % 2 === 0 ? h / 2 : 0);
	return [x, y];
}

/** Corners from the right, clockwise (y points down): right, lower right, lower left, left, upper left, upper right. */
export function hexCorners(g: HexGeometry, col: number, row: number, scale = 1): [number, number][] {
	const [cx, cy] = hexCenter(g, col, row);
	const r = g.radius * scale;
	return Array.from({ length: 6 }, (_, k) => {
		const a = (Math.PI / 3) * k;
		return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
	});
}

/** Neighbour across each edge; edge k joins corner k and corner k+1. */
export function edgeNeighbours(col: number, row: number): [number, number][] {
	return col % 2 === 1
		? [
				[col + 1, row],
				[col, row + 1],
				[col - 1, row],
				[col - 1, row - 1],
				[col, row - 1],
				[col + 1, row - 1],
			]
		: [
				[col + 1, row + 1],
				[col, row + 1],
				[col - 1, row + 1],
				[col - 1, row],
				[col, row - 1],
				[col + 1, row],
			];
}

/** Width and height of a grid of cols × rows hexes. */
export function gridSize(radius: number, cols: number, rows: number): [number, number] {
	const h = hexHeight(radius);
	return [2 * radius + (cols - 1) * 1.5 * radius, rows * h + (cols > 1 ? h / 2 : 0)];
}

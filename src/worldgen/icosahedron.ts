// The icosahedron unfolded the Traveller way, and its hex grid. Pure.
//
// Layout, with triangle side s and height h:
// - row 1: five triangles pointing up, their apexes all the north pole
// - rows 2–3: a band of ten triangles, alternately pointing down and up
// - row 4: five triangles pointing down, their apexes all the south pole
//
// The upper ring of vertices sits at x = k·s, y = h, and the lower ring at
// x = (k + ½)·s, y = 2h, so x maps linearly to longitude. Every face is a
// face of the solid, so a point on a shared edge lands on the same point of
// the sphere from either face: terrain lines up across the cuts.
//
// Hex centres form one triangular lattice over the whole layout with spacing
// s / n. Each face's own lattice points are its hexes, so a world has
// 10n² + 2 distinct hexes; the twelve at the vertices are pentagons.

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

export interface Face {
	/** 0–19: 0–4 north, 5–14 the band, 15–19 south. */
	index: number;
	/** Corners in the layout, in units of the triangle side. */
	corners: readonly [Vec2, Vec2, Vec2];
	/** The same corners on the unit sphere. */
	vertices: readonly [Vec3, Vec3, Vec3];
}

export interface FaceHex {
	face: number;
	/** Index within the face. */
	index: number;
	/** Centre in the layout, in units of the triangle side. */
	at: Vec2;
	/** Point on the unit sphere. */
	point: Vec3;
	/** Shared by all faces that draw this hex. */
	key: string;
}

export const HEIGHT = Math.sqrt(3) / 2;
/** The layout's size in units of the triangle side. */
export const LAYOUT_WIDTH = 5.5;
export const LAYOUT_HEIGHT = 3 * HEIGHT;

const RING_LAT = Math.atan(0.5);

function fromLatLon(lat: number, lon: number): Vec3 {
	return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

const NORTH: Vec3 = [0, 0, 1];
const SOUTH: Vec3 = [0, 0, -1];
const upper = (k: number): Vec3 => fromLatLon(RING_LAT, ((k % 5) * 2 * Math.PI) / 5);
const lower = (k: number): Vec3 => fromLatLon(-RING_LAT, (((k % 5) + 0.5) * 2 * Math.PI) / 5);

export function faces(): Face[] {
	const h = HEIGHT;
	const list: Face[] = [];
	const add = (corners: [Vec2, Vec2, Vec2], vertices: [Vec3, Vec3, Vec3]) => list.push({ index: list.length, corners, vertices });
	for (let k = 0; k < 5; k++) add([[k + 0.5, 0], [k, h], [k + 1, h]], [NORTH, upper(k), upper(k + 1)]);
	for (let k = 0; k < 5; k++) {
		add([[k, h], [k + 1, h], [k + 0.5, 2 * h]], [upper(k), upper(k + 1), lower(k)]);
		add([[k + 1, h], [k + 0.5, 2 * h], [k + 1.5, 2 * h]], [upper(k + 1), lower(k), lower(k + 1)]);
	}
	for (let k = 0; k < 5; k++) add([[k + 0.5, 2 * h], [k + 1.5, 2 * h], [k + 1, 3 * h]], [lower(k), lower(k + 1), SOUTH]);
	return list;
}

function normalize([x, y, z]: Vec3): Vec3 {
	const length = Math.hypot(x, y, z);
	return [x / length, y / length, z / length];
}

/** Rounded so that the same point computed from two faces gives the same key. */
const keyOf = (p: Vec3): string => p.map((c) => c.toFixed(6)).join(",");

/** The hexes of every face, n per edge. */
export function faceHexes(n: number): FaceHex[] {
	const hexes: FaceHex[] = [];
	for (const face of faces()) {
		const [a, b, c] = face.corners;
		const [va, vb, vc] = face.vertices;
		let index = 0;
		for (let i = 0; i <= n; i++) {
			for (let j = 0; i + j <= n; j++) {
				const u = i / n;
				const v = j / n;
				const w = 1 - u - v;
				const at: Vec2 = [w * a[0] + u * b[0] + v * c[0], w * a[1] + u * b[1] + v * c[1]];
				const point = normalize([w * va[0] + u * vb[0] + v * vc[0], w * va[1] + u * vb[1] + v * vc[1], w * va[2] + u * vb[2] + v * vc[2]]);
				hexes.push({ face: face.index, index: index++, at, point, key: keyOf(point) });
			}
		}
	}
	return hexes;
}

/** Latitude in radians, from −π/2 to π/2. */
export const latitude = (p: Vec3): number => Math.asin(Math.max(-1, Math.min(1, p[2])));

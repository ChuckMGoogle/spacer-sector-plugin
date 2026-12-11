// World terrain, generated on the sphere. See §10 of docs/implementation-plan.md. Pure.
import { createNoise3D, type NoiseFunction3D } from "simplex-noise";
import type { Random } from "../model/generator";
import { BARREN, defaultWorldType } from "../model/properties";
import { faceHexes, latitude, type FaceHex, type Vec3 } from "./icosahedron";

export const TERRAINS = {
	deep: { name: "Deep water", colour: "#1d4f6e" },
	shallow: { name: "Shallow water", colour: "#2e8090" },
	lake: { name: "Lakes", colour: "#3f97a6" },
	acid: { name: "Acid sea", colour: "#c98a2e" },
	seaIce: { name: "Sea ice", colour: "#bcd8e2" },
	ice: { name: "Ice sheet", colour: "#eef3f6" },
	tundra: { name: "Tundra", colour: "#a7b39d" },
	grassland: { name: "Grassland", colour: "#93ad5c" },
	forest: { name: "Forest", colour: "#3e7a3b" },
	jungle: { name: "Jungle", colour: "#1f5c2c" },
	desert: { name: "Desert", colour: "#d9bd80" },
	scrub: { name: "Scrub", colour: "#b3a468" },
	badlands: { name: "Badlands", colour: "#a8735a" },
	saltFlats: { name: "Salt flats", colour: "#e7e1cd" },
	mountains: { name: "Mountains", colour: "#6e645c" },
	alienMeadow: { name: "Alien meadow", colour: "#b56fa6" },
	alienForest: { name: "Alien forest", colour: "#7a3f8c" },
	alienJungle: { name: "Alien jungle", colour: "#552777" },
	crystal: { name: "Crystal fields", colour: "#9b8fdc" },
	toxic: { name: "Toxic marsh", colour: "#8dbb39" },
	volcanic: { name: "Volcanic", colour: "#45302c" },
	regolith: { name: "Plains", colour: "#a39d94" },
	highlands: { name: "Highlands", colour: "#857c72" },
	crater: { name: "Craters", colour: "#cfc8bd" },
	rift: { name: "Rifts", colour: "#35302d" },
} as const;

export type Terrain = keyof typeof TERRAINS;

export interface Cell {
	terrain: Terrain;
	cave?: boolean;
	storm?: boolean;
	city?: boolean;
}

export interface WorldInput {
	/** A random source per purpose, seeded from sector_seed and spacer_id. */
	random: (purpose: string) => Random;
	kind: string;
	worldType?: string;
	feature?: string;
	/** Hexes per triangle edge. */
	n: number;
}

export interface World {
	n: number;
	hexes: FaceHex[];
	/** By hex key: hexes that several faces draw share one cell. */
	cells: Map<string, Cell>;
	/** Share of hexes that are water, as rolled. */
	water: number;
}

interface TypeRules {
	water: readonly [number, number];
	/** Temperature below which land is ice, and below which it is tundra. */
	ice: number;
	tundra: number;
	land: (m: number, t: number, h: number) => Terrain;
	waterTerrain?: Terrain;
}

const temperate = (m: number, t: number): Terrain => (m < 0.22 ? "desert" : m < 0.5 ? "grassland" : m < 0.8 || t < 0.6 ? "forest" : "jungle");

const TYPES: Record<string, TypeRules> = {
	Terrestrial: { water: [0.5, 0.7], ice: 0.3, tundra: 0.42, land: temperate },
	Oceanic: { water: [0.85, 0.97], ice: 0.26, tundra: 0.38, land: temperate },
	Arid: {
		water: [0, 0.2],
		ice: 0.12,
		tundra: 0.2,
		land: (m, _t, h) => (h < 0.1 && m < 0.5 ? "saltFlats" : m < 0.6 ? "desert" : m < 0.8 ? "badlands" : "scrub"),
	},
	Frozen: { water: [0, 0.3], ice: 0.82, tundra: 1.1, land: () => "tundra", waterTerrain: "seaIce" },
	Jungle: { water: [0.3, 0.6], ice: 0.16, tundra: 0.26, land: (m) => (m < 0.15 ? "grassland" : m < 0.4 ? "forest" : "jungle") },
	Exotic: { water: [0.2, 0.6], ice: 0.18, tundra: -1, land: (m) => (m < 0.3 ? "volcanic" : m < 0.62 ? "crystal" : "toxic"), waterTerrain: "acid" },
};

const ALIEN: Partial<Record<Terrain, Terrain>> = { grassland: "alienMeadow", forest: "alienForest", jungle: "alienJungle" };

/** World types with rules besides Barren; anything else is drawn as Terrestrial. */
export const WORLD_TYPES = Object.keys(TYPES);

function fbm(noise: NoiseFunction3D, p: Vec3, frequency: number, octaves: number): number {
	let sum = 0;
	let amplitude = 1;
	let total = 0;
	let f = frequency;
	for (let o = 0; o < octaves; o++) {
		sum += amplitude * noise(p[0] * f, p[1] * f, p[2] * f);
		total += amplitude;
		amplitude *= 0.5;
		f *= 2;
	}
	return sum / total;
}

function ridged(noise: NoiseFunction3D, p: Vec3, frequency: number): number {
	let sum = 0;
	let amplitude = 1;
	let f = frequency;
	for (let o = 0; o < 4; o++) {
		const r = 1 - Math.abs(noise(p[0] * f, p[1] * f, p[2] * f));
		sum += amplitude * r * r;
		amplitude *= 0.5;
		f *= 2;
	}
	return sum / 1.875;
}

/** Each value's rank among all values, from 0 to 1. */
function ranks(values: readonly number[]): number[] {
	const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
	const out = new Array<number>(values.length).fill(0);
	const last = Math.max(1, values.length - 1);
	order.forEach(([, i], r) => (out[i] = r / last));
	return out;
}

const angle = (a: Vec3, b: Vec3): number => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

function randomPoint(random: Random): Vec3 {
	const z = random() * 2 - 1;
	const lon = random() * 2 * Math.PI;
	const r = Math.sqrt(1 - z * z);
	return [r * Math.cos(lon), r * Math.sin(lon), z];
}

export function generateWorld(input: WorldInput): World {
	const hexes = faceHexes(input.n);
	const points = new Map<string, Vec3>();
	for (const hex of hexes) if (!points.has(hex.key)) points.set(hex.key, hex.point);
	const keys = [...points.keys()];
	const pts = keys.map((k) => points.get(k) as Vec3);

	const cells = new Map<string, Cell>();
	// The world type decides the terrain; kind only supplies the default.
	const barren = (input.worldType || defaultWorldType(input.kind)) === BARREN;
	const water = barren ? generateRocky(input, keys, pts, cells) : generateHabitable(input, keys, pts, cells);
	return { n: input.n, hexes, cells, water };
}

function generateHabitable(input: WorldInput, keys: string[], pts: Vec3[], cells: Map<string, Cell>): number {
	const rules = TYPES[input.worldType ?? ""] ?? (TYPES.Terrestrial as TypeRules);
	const feature = input.feature ?? "";
	const elevationNoise = createNoise3D(input.random("elevation"));
	const continentNoise = createNoise3D(input.random("continents"));
	const moistureNoise = createNoise3D(input.random("moisture"));
	const ridgeNoise = createNoise3D(input.random("ridges"));
	const detailNoise = createNoise3D(input.random("detail"));

	const roll = input.random("water")();
	let water = rules.water[0] + roll * (rules.water[1] - rules.water[0]);
	if (feature === "Abundant Water Sources") water = Math.min(0.97, water + 0.15);
	const mountainous = feature === "Massive Mountain Ranges";

	const elevation = pts.map((p) => {
		let e = 0.75 * fbm(continentNoise, p, 0.75, 3) + 0.25 * fbm(elevationNoise, p, 1.6, 2);
		if (mountainous) e += 0.3 * ridged(ridgeNoise, p, 1.1) - 0.15;
		return e;
	});
	const elevationRank = ranks(elevation);
	const moisture = ranks(pts.map((p) => fbm(moistureNoise, p, 1.1, 2)));

	const landIndex: number[] = [];
	const waterIndex: number[] = [];
	elevationRank.forEach((r, i) => (r < water ? waterIndex : landIndex).push(i));
	const landHeight = ranks(landIndex.map((i) => elevation[i] as number));
	const depth = ranks(waterIndex.map((i) => -(elevation[i] as number)));
	const mountainLine = mountainous ? 0.8 : 0.9;

	const temperature = (p: Vec3, h: number): number =>
		Math.pow(Math.cos(latitude(p)), 0.8) - 0.25 * h + 0.06 * detailNoise(p[0] * 2, p[1] * 2, p[2] * 2);

	waterIndex.forEach((i, w) => {
		const p = pts[i] as Vec3;
		const t = temperature(p, 0);
		let terrain: Terrain = rules.waterTerrain ?? ((depth[w] as number) > 0.3 ? "deep" : "shallow");
		if (!rules.waterTerrain && t < rules.ice * 0.8) terrain = "seaIce";
		cells.set(keys[i] as string, { terrain });
	});

	landIndex.forEach((i, l) => {
		const p = pts[i] as Vec3;
		const h = landHeight[l] as number;
		const m = moisture[i] as number;
		const t = temperature(p, h);
		let terrain: Terrain;
		if (t < rules.ice) terrain = "ice";
		else if (h > mountainLine) terrain = "mountains";
		else if (t < rules.tundra) terrain = "tundra";
		else if (feature === "Abundant Water Sources" && m > 0.82 && h < 0.35) terrain = "lake";
		else terrain = rules.land(m, t, h);
		if (feature === "Vibrant Alien Flora") terrain = ALIEN[terrain] ?? terrain;
		cells.set(keys[i] as string, { terrain });
	});

	applyFeature(input, feature, keys, pts, cells, landIndex, waterIndex);
	return water;
}

function applyFeature(
	input: WorldInput,
	feature: string,
	keys: string[],
	pts: Vec3[],
	cells: Map<string, Cell>,
	landIndex: number[],
	waterIndex: number[],
): void {
	const cell = (i: number) => cells.get(keys[i] as string) as Cell;
	if (feature === "Extensive Cave Networks") {
		const noise = createNoise3D(input.random("caves"));
		for (const i of landIndex) {
			const p = pts[i] as Vec3;
			if (noise(p[0] * 4, p[1] * 4, p[2] * 4) > 0.35 && cell(i).terrain !== "ice") cell(i).cave = true;
		}
	} else if (feature === "Harsh Weather Conditions") {
		const noise = createNoise3D(input.random("storms"));
		pts.forEach((p, i) => {
			const band = Math.abs(Math.sin(3 * latitude(p)));
			if (noise(p[0] * 1.8, p[1] * 1.8, p[2] * 1.8) + 0.5 * band > 0.75) cell(i).storm = true;
		});
	} else if (feature === "Floating Cities or Habitats") {
		const random = input.random("cities");
		const pool = [...(waterIndex.length >= 3 ? waterIndex : pts.map((_, i) => i))];
		const count = Math.min(pool.length, 3 + Math.floor(random() * 4));
		for (let c = 0; c < count; c++) {
			const [i] = pool.splice(Math.floor(random() * pool.length), 1);
			if (i !== undefined) cell(i).city = true;
		}
	}
}

function generateRocky(input: WorldInput, keys: string[], pts: Vec3[], cells: Map<string, Cell>): number {
	const elevationNoise = createNoise3D(input.random("elevation"));
	const riftNoise = createNoise3D(input.random("rifts"));
	const elevation = ranks(pts.map((p) => fbm(elevationNoise, p, 1.2, 3)));

	const random = input.random("craters");
	const craters = Array.from({ length: 5 + 2 * input.n }, () => ({ centre: randomPoint(random), radius: 0.07 + random() * 0.18 }));

	pts.forEach((p, i) => {
		const h = elevation[i] as number;
		let terrain: Terrain = h > 0.9 ? "mountains" : h > 0.68 ? "highlands" : "regolith";
		if (Math.abs(fbm(riftNoise, p, 0.9, 2)) < 0.045) terrain = "rift";
		if (craters.some((c) => angle(p, c.centre) < c.radius)) terrain = "crater";
		cells.set(keys[i] as string, { terrain });
	});
	return 0;
}

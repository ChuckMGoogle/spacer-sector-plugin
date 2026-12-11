import { describe, expect, it } from "vitest";
import { seededRandom } from "../src/model/random";
import { faceHexes, faces } from "../src/worldgen/icosahedron";
import { generateWorld, TERRAINS, WORLD_TYPES } from "../src/worldgen/terrain";
import { renderWorldMap, setWorldTitle } from "../src/render/world-map";
import { worldMapFile } from "../src/render/world-target";
import { bodyScale } from "../src/model/worlds";
import { insertMapEmbed } from "../src/vault/sections";

const random = (id: string) => (purpose: string) => seededRandom(42, id, `world:${purpose}`);
const world = (worldType: string, n = 5, feature?: string, kind = "habitable") =>
	generateWorld({ random: random("0101-1"), kind, worldType, n, ...(feature ? { feature } : {}) });

describe("icosahedron", () => {
	it("has 20 faces whose shared layout edges are shared on the sphere", () => {
		const list = faces();
		expect(list).toHaveLength(20);
		const key = (v: readonly number[]) => v.map((c) => c.toFixed(6)).join(",");
		const at = new Map<string, string>();
		for (const face of list) {
			face.corners.forEach((c, i) => {
				const k = key(c);
				const p = key(face.vertices[i] as readonly number[]);
				// Layout points inside the band are one vertex; the polar apexes and
				// the cut edges repeat a vertex at several layout points.
				if (at.has(k)) expect(at.get(k)).toBe(p);
				at.set(k, p);
			});
		}
	});

	it("has 10n² + 2 distinct hexes", () => {
		for (const n of [2, 5, 9]) expect(new Set(faceHexes(n).map((h) => h.key)).size).toBe(10 * n * n + 2);
	});
});

describe("terrain", () => {
	it("is the same for the same seed and differs for another", () => {
		const a = [...world("Terrestrial").cells.values()].map((c) => c.terrain).join();
		const b = [...world("Terrestrial").cells.values()].map((c) => c.terrain).join();
		const other = [...generateWorld({ random: random("0101-2"), kind: "habitable", worldType: "Terrestrial", n: 5 }).cells.values()].map((c) => c.terrain).join();
		expect(a).toBe(b);
		expect(a).not.toBe(other);
	});

	it("gives every hex a terrain and keeps water near the rolled share", () => {
		for (const type of WORLD_TYPES) {
			const w = world(type, 7);
			expect(w.cells.size).toBe(10 * 49 + 2);
			const wet = [...w.cells.values()].filter((c) => ["deep", "shallow", "seaIce", "acid"].includes(c.terrain)).length / w.cells.size;
			if (type !== "Frozen") expect(Math.abs(wet - w.water)).toBeLessThan(0.12);
		}
	});

	it("draws rocky worlds without water", () => {
		const w = world("", 4, undefined, "rocky");
		expect(w.water).toBe(0);
		expect([...w.cells.values()].every((c) => ["regolith", "highlands", "mountains", "crater", "rift"].includes(c.terrain))).toBe(true);
	});

	it("applies features", () => {
		const alien = [...world("Jungle", 6, "Vibrant Alien Flora").cells.values()].map((c) => c.terrain);
		expect(alien.some((t) => t.startsWith("alien"))).toBe(true);
		expect(alien).not.toContain("forest");
		expect([...world("Oceanic", 6, "Floating Cities or Habitats").cells.values()].filter((c) => c.city).length).toBeGreaterThanOrEqual(3);
		expect([...world("Terrestrial", 6, "Extensive Cave Networks").cells.values()].some((c) => c.cave)).toBe(true);
		expect([...world("Terrestrial", 6, "Harsh Weather Conditions").cells.values()].some((c) => c.storm)).toBe(true);
	});
});

describe("world map", () => {
	const w = world("Terrestrial", 5);
	const info = { sector: "Alpha", spacerId: "0101-1", label: "Haven", kind: "habitable", worldType: "Terrestrial", scale: bodyScale(5) };
	const svg = renderWorldMap(w, info);

	it("draws every face's hexes with stable ids", () => {
		expect(svg.match(/id="world-hex-f\d\d-\d{3}"/g)).toHaveLength(20 * 21);
		expect(svg).toContain('id="world-hex-f07-012"');
		expect(svg).toContain('data-map="world"');
	});

	it("lists only the terrain that appears", () => {
		const used = new Set([...w.cells.values()].map((c) => c.terrain));
		for (const [id, t] of Object.entries(TERRAINS)) expect(svg.includes(`>${t.name}<`)).toBe(used.has(id as keyof typeof TERRAINS));
	});

	it("changes only the title on rename", () => {
		const renamed = setWorldTitle(svg, "New Haven & Co");
		expect(renamed).toContain("<title>New Haven &amp; Co</title>");
		expect(renamed).toContain(">New Haven &amp; Co</text>");
		expect(renamed.replace(/New Haven &amp; Co/g, "Haven")).toBe(svg);
	});

	it("comes from an orbit note's properties", () => {
		const record = { basename: "Alpha 0101 Orbit 1", spacerType: "orbit", spacerId: "0101-1", frontmatter: { kind: "habitable", world_type: "Arid", size: 6 } };
		const file = worldMapFile("Alpha", 42, "Sectors/Alpha/Maps", record);
		expect(file?.path).toBe("Sectors/Alpha/Maps/Alpha world 0101-1.svg");
		expect(file?.render()).toBe(file?.render());
		expect(file?.render()).toContain("Arid world · size 6");
		expect(worldMapFile("Alpha", 42, "Maps", { ...record, frontmatter: { kind: "gas" } })).toBeUndefined();
	});
});

describe("map embed", () => {
	it("goes after the Up line, once", () => {
		const note = "---\nspacer_type: orbit\n---\n**Up:** [[A|A]]\n\n## Summary\n- x\n";
		const once = insertMapEmbed(note, "Maps/Alpha world 0101-1.svg");
		expect(once).toBe("---\nspacer_type: orbit\n---\n**Up:** [[A|A]]\n\n![[Maps/Alpha world 0101-1.svg]]\n\n## Summary\n- x\n");
		expect(insertMapEmbed(once, "Maps/Alpha world 0101-1.svg")).toBe(once);
	});
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../src/settings";
import { buildModel } from "../src/render/model";
import { renderSectorMap } from "../src/render/sector-map";
import { renderSubsectorMap } from "../src/render/subsector-map";
import { renderSystemMap } from "../src/render/system-map";
import { escapeXml } from "../src/render/svg";
import { ALL_MAPS, mapFiles, mapsShowing, ownMap } from "../src/render/targets";
import { planImportedSector } from "../src/vault/sources";

const file = JSON.parse(readFileSync(new URL("../docs/loner-spacer-sector.json", import.meta.url), "utf8"));
const loc = file.sector[0].locations.find((l: any) => l.system);
loc.system.name = "Kestrel & <Co>";
loc.system.orbits[0].customName = "Haven Prime";
const plan = planImportedSector(file, "Alpha", 1, DEFAULT_SETTINGS);
const model = buildModel("Alpha", plan.notes);
const kestrel = model.systems.find((s) => s.name)!;

const count = (svg: string, pattern: RegExp) => (svg.match(pattern) ?? []).length;
const ids = (svg: string) => [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);

describe("map model", () => {
	it("reads systems, orbits and names from the notes", () => {
		expect(model.systems).toHaveLength(207);
		expect(model.subsectors.size).toBe(16);
		expect(model.subsectors.get("A")).toEqual({ id: "A", label: "Jewell", name: "Jewell" });
		expect(model.subsectors.get("C")).toEqual({ id: "C", label: "Alpha Subsector C" });
		expect(kestrel.name).toBe("Kestrel & Co");
		expect(kestrel.orbits[0]?.name).toBe("Haven Prime");
		expect(kestrel.orbits[1]?.name).toBeUndefined();
		expect(kestrel.orbits[1]?.label).toBe("Kestrel & Co Orbit 2");
		expect(model.systems.reduce((n, s) => n + s.orbits.length, 0)).toBe(1497);
	});
});

describe("sector map", () => {
	const svg = renderSectorMap(model);

	it("draws every hex and system with stable, unique ids", () => {
		expect(count(svg, /<polygon id="hex-\d{4}"/g)).toBe(1280);
		expect(count(svg, /<g id="system-\d{4}"/g)).toBe(207);
		const all = ids(svg);
		expect(new Set(all).size).toBe(all.length);
	});

	it("labels named items only, with text escaped", () => {
		expect(svg).toContain(`id="label-${kestrel.hex}"`);
		expect(svg).toContain("Kestrel &amp; Co");
		expect(count(svg, /id="label-\d{4}"/g)).toBe(1);
		expect(svg).toContain('id="label-subsector-A"');
		expect(svg).not.toContain('id="label-subsector-C"');
	});

	it("is a self-contained SVG with a size and viewBox", () => {
		expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="[\d.]+" height="[\d.]+" viewBox="0 0 [\d.]+ [\d.]+"/);
		expect(svg).not.toMatch(/href=|@import|url\(/);
	});
});

describe("subsector and system maps", () => {
	it("draws a subsector's 80 hexes with its systems", () => {
		const svg = renderSubsectorMap(model, "A");
		expect(count(svg, /<g id="hex-\d{4}"/g)).toBe(80);
		const systems = model.systems.filter((s) => s.local.subsector === "A");
		expect(count(svg, /data-star=/g)).toBe(systems.length);
		expect(svg).toContain(">Jewell<");
	});

	it("draws one slot per orbit", () => {
		const svg = renderSystemMap(model, kestrel.hex);
		expect(count(svg, /<g id="orbit-\d+"/g)).toBe(kestrel.orbits.length);
		expect(svg).toContain(">Haven Prime<");
		expect(svg).toContain(`>Orbit 2<`);
		expect(() => renderSystemMap(model, "3240")).toThrow();
	});

	it("wraps long systems onto more rows", () => {
		const orbits = Array.from({ length: 12 }, (_, i) => ({ ...kestrel.orbits[0]!, number: i + 1 }));
		const long = { ...model, systems: [{ ...kestrel, orbits }] };
		const svg = renderSystemMap(long, kestrel.hex);
		const width = Number(/width="([\d.]+)"/.exec(svg)?.[1]);
		const height = Number(/height="([\d.]+)"/.exec(svg)?.[1]);
		expect(width).toBeLessThanOrEqual(720);
		expect(height).toBe(320);
		expect(count(svg, /<g id="orbit-\d+"/g)).toBe(12);
	});
});

describe("map files", () => {
	it("names files by fixed ids", () => {
		const files = mapFiles(model, "Sectors/Alpha/Maps", ALL_MAPS);
		expect(files).toHaveLength(1 + 16 + 207);
		expect(files.map((f) => f.path)).toEqual(plan.mapPaths.slice().sort((a, b) => (a.includes("sector.svg") ? -1 : b.includes("sector.svg") ? 1 : a.localeCompare(b))));
	});

	it("selects the maps that show an item", () => {
		expect(mapsShowing("C")).toEqual({ sector: true, subsectors: ["C"] });
		expect(mapsShowing("1303")).toEqual({ sector: true, subsectors: ["B"], systems: ["1303"], planetsOf: ["1303"] });
		expect(mapsShowing("1303-2")).toEqual({ subsectors: ["B"], systems: ["1303"], planets: ["1303-2"] });
		expect(mapsShowing("1303-2-m1")).toEqual({ systems: ["1303"], planets: ["1303-2"] });
		expect(mapsShowing("1303-2-s1")).toEqual({ systems: ["1303"], planets: ["1303-2"] });
		expect(ownMap("S")).toEqual({ sector: true });
		expect(ownMap("1303-2")).toBeUndefined();
		const paths = mapFiles(model, "M", mapsShowing(kestrel.hex)).map((f) => f.path);
		expect(paths).toEqual(["M/Alpha sector.svg", "M/Alpha subsector A.svg", `M/Alpha system ${kestrel.hex}.svg`]);
	});

	it("escapes XML", () => {
		expect(escapeXml(`a<b>&"c"`)).toBe("a&lt;b&gt;&amp;&quot;c&quot;");
	});
});

import { describe, expect, it } from "vitest";
import { buildModel, type NoteRecord } from "../src/render/model";
import { bodyUnder, mapInfo } from "../src/render/map-hit";
import { renderMoonMap } from "../src/render/moon-map";
import { renderSystemMap } from "../src/render/system-map";
import { mapFiles } from "../src/render/targets";

const record = (spacerType: string, spacerId: string, basename: string, frontmatter: Record<string, unknown> = {}): NoteRecord => ({ basename, spacerType, spacerId, frontmatter });

const records = (): NoteRecord[] => [
	record("system", "0501", "Alpha 0501", { star_kind: "yellow", star: "Yellow Star" }),
	record("orbit", "0501-1", "Alpha 0501 Orbit 1", { kind: "gas", rings: "Bright, Icy", moon_count: 2 }),
	record("orbit", "0501-2", "Alpha 0501 Orbit 2", { kind: "rocky", moon_count: 0 }),
	record("orbit", "0501-3", "Alpha 0501 Orbit 3", { kind: "belt" }),
	record("moon", "0501-1-m1", "Alpha 0501 Orbit 1 Moon 1", { kind: "ice" }),
	record("moon", "0501-1-m2", "Selene", { kind: "habitable" }),
	record("station", "0501-1-s1", "Alpha 0501 Orbit 1 Station 1", { role: "Shipyard" }),
	record("station", "0501-1-s2", "Comms", { role: "Communications network", count: 40 }),
];

describe("moon maps", () => {
	const model = buildModel("Alpha", records());

	it("exist for planets with moons or stations, or whose moons were rolled", () => {
		expect([...model.planets.keys()]).toEqual(["0501-1", "0501-2"]);
		const planet = model.planets.get("0501-1")!;
		expect(planet.moons.map((m) => [m.key, m.label, m.name])).toEqual([
			["m1", "Alpha 0501 Orbit 1 Moon 1", undefined],
			["m2", "Selene", "Selene"],
		]);
		expect(planet.stations.map((s) => [s.key, s.role, s.count])).toEqual([
			["s1", "Shipyard", undefined],
			["s2", "Communications network", "40"],
		]);
		expect(mapFiles(model, "M", { planetsOf: ["0501"] }).map((f) => f.path)).toEqual(["M/Alpha moons 0501-1.svg", "M/Alpha moons 0501-2.svg"]);
	});

	it("say what they show and where each body is, so clicks find them", () => {
		const svg = renderMoonMap(model, "0501-1");
		const info = mapInfo(svg);
		if (info?.kind !== "moons") throw new Error("not a moon map");
		expect(info.planet).toBe("0501-1");
		expect(info.bodies.map((b) => b.key).sort()).toEqual(["m1", "m2", "planet", "s1", "s2"]);
		for (const b of info.bodies.filter((b) => !b.ring)) expect(bodyUnder(info.bodies, b.cx + 2, b.cy - 2)).toBe(b.key);
		const network = info.bodies.find((b) => b.key === "s2")!;
		expect(network.ring).toBe(true);
		expect(bodyUnder(info.bodies, network.cx + network.r, network.cy)).toBe("s2");
		expect(bodyUnder(info.bodies, 5, info.bodies[0]!.cy)).toBeUndefined();
		expect(svg).toContain("2 moons · 2 stations · rings: Bright, Icy");
	});

	it("show a planet with none as having no moons", () => {
		expect(renderMoonMap(model, "0501-2")).toContain(">No moons<");
	});

	it("put dots for moons and stations under the planet on the system map", () => {
		const svg = renderSystemMap(model, "0501");
		expect(svg).toContain('data-moons="2" data-stations="2"');
		expect(svg.match(/class="satellites"/g)).toHaveLength(1);
	});
});

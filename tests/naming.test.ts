import { describe, expect, it } from "vitest";
import {
	isMapFileOf,
	isNamed,
	mapFileName,
	moonPlaceholder,
	noteName,
	orbitPlaceholder,
	sanitizeName,
	subsectorPlaceholder,
	systemPlaceholder,
} from "../src/model/naming";

describe("placeholders", () => {
	it("follow the plan's naming table", () => {
		expect(subsectorPlaceholder("Alpha", "A")).toBe("Alpha Subsector A");
		expect(systemPlaceholder("Alpha", "1303")).toBe("Alpha 1303");
		expect(orbitPlaceholder("Alpha 1303", 3)).toBe("Alpha 1303 Orbit 3");
		expect(orbitPlaceholder("Kestrel", 4)).toBe("Kestrel Orbit 4");
		expect(moonPlaceholder("Alpha 1303 Orbit 3", 1)).toBe("Alpha 1303 Orbit 3 Moon 1");
	});

	it("tell named items from unnamed ones", () => {
		expect(isNamed("Alpha 1303", "Alpha 1303")).toBe(false);
		expect(isNamed("Kestrel", "Alpha 1303")).toBe(true);
	});
});

describe("sanitizeName", () => {
	it("leaves ordinary names alone", () => {
		expect(sanitizeName("Sword Worlds")).toBe("Sword Worlds");
		expect(sanitizeName("Kestrel's Rest")).toBe("Kestrel's Rest");
	});

	it("replaces characters that break files or links", () => {
		expect(sanitizeName("Haven: Prime")).toBe("Haven Prime");
		expect(sanitizeName("A/B\\C*D?E\"F<G>H|I")).toBe("A B C D E F G H I");
		expect(sanitizeName("Hub #1 [old] ^x")).toBe("Hub 1 old x");
	});

	it("drops leading dots and trailing dots or spaces", () => {
		expect(sanitizeName("..hidden")).toBe("hidden");
		expect(sanitizeName("End... ")).toBe("End");
	});

	it("returns empty when nothing usable is left", () => {
		expect(sanitizeName(" ?/: ")).toBe("");
	});
});

describe("noteName", () => {
	it("uses the placeholder when there is no usable name", () => {
		expect(noteName(undefined, "Alpha 1303")).toEqual({ basename: "Alpha 1303" });
		expect(noteName("  ", "Alpha 1303")).toEqual({ basename: "Alpha 1303" });
		expect(noteName("??", "Alpha 1303")).toEqual({ basename: "Alpha 1303" });
	});

	it("keeps the original as an alias when sanitizing changed it", () => {
		expect(noteName("Kestrel", "Alpha 1303")).toEqual({ basename: "Kestrel" });
		expect(noteName("Haven: Prime", "Alpha 1303 Orbit 3")).toEqual({ basename: "Haven Prime", alias: "Haven: Prime" });
	});
});

describe("mapFileName", () => {
	it("uses fixed identifiers", () => {
		expect(mapFileName("Alpha", "sector")).toBe("Alpha sector.svg");
		expect(mapFileName("Alpha", "subsector", "A")).toBe("Alpha subsector A.svg");
		expect(mapFileName("Alpha", "system", "1303")).toBe("Alpha system 1303.svg");
		expect(mapFileName("Alpha", "world", "1303-3")).toBe("Alpha world 1303-3.svg");
		expect(() => mapFileName("Alpha", "system")).toThrow();
	});
});

describe("isMapFileOf", () => {
	it("knows a sector's map files", () => {
		for (const name of ["Alpha sector.svg", "Alpha subsector P.svg", "Alpha system 1303.svg", "Alpha world 1303-12.svg"]) expect(isMapFileOf("Alpha", name)).toBe(true);
		for (const name of ["Alpha Beta sector.svg", "Alphabet sector.svg", "Alpha sector.png", "Alpha notes.svg", "Beta world 1303-1.svg"]) expect(isMapFileOf("Alpha", name)).toBe(false);
	});
});

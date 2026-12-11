import { describe, expect, it } from "vitest";
import { rewriteLinks, type LinkTarget } from "../src/vault/links";

const kestrel: LinkTarget = { newTarget: "Sectors/Alpha/Systems/Kestrel", oldBasename: "Alpha 0501", basename: "Kestrel" };
const lookup = (t: string) => (["Kestrel", "Sectors/Alpha/Systems/Alpha 0501"].includes(t) ? kestrel : undefined);

describe("rewriteLinks", () => {
	it("restores full paths and shows the new name where the old one was shown", () => {
		expect(rewriteLinks("[[Kestrel|Kestrel]]", lookup)).toBe("[[Sectors/Alpha/Systems/Kestrel|Kestrel]]");
		expect(rewriteLinks("[[Sectors/Alpha/Systems/Alpha 0501|Alpha 0501]]", lookup)).toBe("[[Sectors/Alpha/Systems/Kestrel|Kestrel]]");
		expect(rewriteLinks("[[Kestrel]]", lookup)).toBe("[[Sectors/Alpha/Systems/Kestrel|Kestrel]]");
	});

	it("keeps display text the user chose, and headings", () => {
		expect(rewriteLinks("[[Kestrel#Notes|the pirate system]]", lookup)).toBe("[[Sectors/Alpha/Systems/Kestrel#Notes|the pirate system]]");
	});

	it("keeps an embed's size and adds no display text", () => {
		const svg: LinkTarget = { newTarget: "Sectors/Beta/Maps/Beta sector.svg", oldBasename: "Alpha sector", basename: "Beta sector" };
		const find = (t: string) => (t === "Sectors/Alpha/Maps/Alpha sector.svg" ? svg : undefined);
		expect(rewriteLinks("![[Sectors/Alpha/Maps/Alpha sector.svg]]", find)).toBe("![[Sectors/Beta/Maps/Beta sector.svg]]");
		expect(rewriteLinks("![[Sectors/Alpha/Maps/Alpha sector.svg|400]]", find)).toBe("![[Sectors/Beta/Maps/Beta sector.svg|400]]");
	});

	it("leaves unknown links alone, except for prefix rewrites", () => {
		expect(rewriteLinks("[[Somewhere else|x]]", lookup)).toBe("[[Somewhere else|x]]");
		const rewrites: [string, string][] = [
			["Sectors/Alpha/", "Sectors/Beta/"],
			["Sectors/Beta/Maps/Alpha ", "Sectors/Beta/Maps/Beta "],
		];
		expect(rewriteLinks("![[Sectors/Alpha/Maps/Alpha system 0501.svg]]", () => undefined, rewrites)).toBe(
			"![[Sectors/Beta/Maps/Beta system 0501.svg]]",
		);
		expect(rewriteLinks("![[Sectors/Alpha/Alpha.base#Orbits here]]", () => undefined, rewrites)).toBe("![[Sectors/Beta/Alpha.base#Orbits here]]");
	});
});

import { OldPathIndex } from "../src/vault/links";

describe("OldPathIndex", () => {
	it("finds files by full path or any tail of it", () => {
		const index = new OldPathIndex<string>();
		index.add("Sectors/Alpha/Systems/Alpha 0101", "system");
		index.add("Sectors/Delta/Systems/Alpha 0101", "system");
		index.add("Sectors/Alpha/Alpha.base", "base");
		expect(index.find("Alpha 0101")).toBe("system");
		expect(index.find("Systems/Alpha 0101")).toBe("system");
		expect(index.find("Sectors/Alpha/Systems/Alpha 0101")).toBe("system");
		expect(index.find("Alpha.base")).toBe("base");
		expect(index.find("Other")).toBeUndefined();
	});

	it("ignores tails shared by different files", () => {
		const index = new OldPathIndex<string>();
		index.add("Sectors/Alpha/Systems/Haven", "system");
		index.add("Sectors/Alpha/Orbits/Haven", "orbit");
		expect(index.find("Haven")).toBeUndefined();
		expect(index.find("Systems/Haven")).toBe("system");
		expect(index.find("Orbits/Haven")).toBe("orbit");
	});
});

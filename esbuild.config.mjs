// Builds main.js. `npm run dev` watches and rebuilds; `npm run build` makes a
// minified production build. If a .dev-vault file holds a vault path, each
// build is also copied into that vault's plugin folder.
import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const production = process.argv[2] === "production";
const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
const releaseFiles = ["main.js", "manifest.json", "styles.css"];

function devVaultPluginDir() {
	if (!existsSync(".dev-vault")) return null;
	const vault = readFileSync(".dev-vault", "utf8").trim();
	if (!vault) return null;
	if (!existsSync(join(vault, ".obsidian"))) {
		console.warn(`.dev-vault: ${vault} is not an Obsidian vault; not copying.`);
		return null;
	}
	return join(vault, ".obsidian", "plugins", manifest.id);
}

const copyToVault = {
	name: "copy-to-vault",
	setup(build) {
		build.onEnd((result) => {
			if (result.errors.length > 0) return;
			const dir = devVaultPluginDir();
			if (!dir) return;
			mkdirSync(dir, { recursive: true });
			for (const file of releaseFiles) copyFileSync(file, join(dir, file));
			console.log(`Copied build to ${dir}`);
		});
	},
};

const context = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: [
		"obsidian",
		"electron",
		"@codemirror/*",
		"@lezer/*",
		...builtinModules,
		...builtinModules.map((m) => `node:${m}`),
	],
	format: "cjs",
	target: "es2021",
	logLevel: "info",
	sourcemap: production ? false : "inline",
	treeShaking: true,
	minify: production,
	outfile: "main.js",
	plugins: [copyToVault],
});

if (production) {
	await context.rebuild();
	await context.dispose();
} else {
	await context.watch();
}

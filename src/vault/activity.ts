// While the plugin writes many notes at once, the property sync leaves them alone.
let quiet = 0;

export function isQuiet(): boolean {
	return quiet > 0;
}

export async function quietly<T>(work: () => Promise<T>): Promise<T> {
	quiet++;
	try {
		return await work();
	} finally {
		// Obsidian indexes the files just written a little later.
		window.setTimeout(() => quiet--, 2000);
	}
}

export interface SpacerSettings {
	/** Folder that holds one folder per sector. */
	sectorsFolder: string;
	/** Shared folder for map files; empty keeps maps inside each sector. */
	mapsFolder: string;
	/** Shared folder for .base files; empty keeps them inside each sector. */
	basesFolder: string;
	/** Starting point of the import file picker. */
	importFolder: string;
}

export const DEFAULT_SETTINGS: SpacerSettings = {
	sectorsFolder: "Sectors",
	mapsFolder: "",
	basesFolder: "",
	importFolder: "",
};

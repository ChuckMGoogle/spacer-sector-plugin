export type SpacerType = "sector" | "subsector" | "system" | "orbit" | "moon" | "station";

/** How an item came to exist: rolled by the plugin, read from a JSON export, or made during play. */
export type Origin = "generated" | "imported" | "discovered" | "custom";

export type MapKind = "sector" | "subsector" | "system" | "world" | "moons";

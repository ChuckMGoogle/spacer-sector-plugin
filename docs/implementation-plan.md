# LonerRPG Spacer — Obsidian Plugin Implementation Plan

Status: draft, revised 2026-12-11. Supersedes the "converter" framing in [concept.md](concept.md); the goals there still apply.

## 1. What we are building

An Obsidian plugin for running a LonerRPG Spacer sector inside a vault:

- **Generate** a new sector, using the same tables and dice as the web generator.
- **Import** a sector JSON saved by the web generator (`format: "loner-spacer-sector"`, `version: 1`). This is one way only.
- **Grow the sector during play:** discovered systems, extra orbits and hand-made content. A sector can also start empty and be explored hex by hex (§8.1).
- **Draw maps** of sectors, subsectors, systems and worlds as SVG files.
- **Query** the sector with Obsidian Bases.

The plugin and the web generator are separate tools that share their dice tables. The plugin does not export back to the generator's JSON format. That may come later as a best-effort feature (see §14).

Why a plugin: browsers cannot write folder trees. An Obsidian plugin has vault access, costs nothing to publish and needs no code signing. Renames made through Obsidian keep links intact. It also runs on mobile as long as all file access goes through the vault API.

## 2. Core rules

1. **The vault is the source of truth.** After a sector is generated or imported, the plugin never changes what you wrote. It only creates notes, renames them on request, and changes the specific properties, map labels and plugin-owned sections described below. The `## Summary` section belongs to the plugin and is rewritten from the note's properties; `## Notes` and any text outside the plugin's sections are never touched.
2. **Maps are deterministic.** Every random map comes from a seed derived from `sector_seed` and the item's `spacer_id`, so drawing a map again gives the same result. The map is drawn from the note's current properties, so an edited `size` or `world_type` shows up the next time the map is drawn.
3. **Maps are drawn on request.** The sector, subsector and system maps are created along with the sector. World, gas giant and belt maps are drawn the first time you ask for one, or all at once with **Generate all maps**, which asks first when it would draw more than 20 world maps. Drawing a world map sets the orbit's `map` property and adds the map embed after its Up line. An existing map is replaced only through an explicit command with confirmation. Renaming a world changes only the title on its map.
4. **Emergent play comes first.** Anything can be added during play, whether rolled on the generator tables or made by hand. Nothing in the vault has to fit the generator's file format.

## 3. Source data and code reuse

Web generator: sibling repo `LonerSpacerSystemGenerator`, file `js/generator.js`.

- 16 subsectors A–P in a 4×4 grid (A–D on the top row). Each is 8×10 hexes, with local coordinates `0101`–`0810`.
- Each location has a `systemRoll` (d6). A system exists when the roll is ≥ `sectorThreshold`.
- System rolls:
  - star (d6)
  - `orbitDice` (2d6), which sets the number of orbits
  - one d6 per orbit for its kind: rocky, gas, habitable, belt or derelict
  - event (d6)
  - a habitable orbit also rolls planet type, civilization and feature
- Editable text in the export: `subsector.name`, `system.name`, `orbit.customName`, `location.notes` and `orbit.notes`. There is no sector name field.

**Reuse:** `generator.js` is a CommonJS module. The plugin keeps a verbatim copy at `src/vendor/generator.js` and uses `generateSector`, `generateSystem` and `restoreSectorFile` directly. A test reports when the copy differs from the generator repo. Updating the copy is a deliberate choice, since the two tools may evolve separately.

- The generator doesn't export its tables, so the plugin reads them by rolling systems with chosen dice. The generator stays the only source of table names and tags, and the copy stays unedited.
- `src/vendor/package.json` marks the folder as CommonJS, so esbuild bundles the copy correctly inside this ES-module package.
- `src/vendor/generator.d.ts` declares its types, and is updated together with the copy.

**Sector-wide hex number:** `col = index % 4`, `row = floor(index / 4)`, `X = x + 8·col`, `Y = y + 10·row`, written `XXYY`. For example, subsector B local `0503` becomes `1303`. Notes use the sector-wide number. The generator's local form (`B 0503`) is kept as a property for cross-reference.

## 4. Vault layout

The layout follows the hierarchy (changed 2026-12-11, replacing the earlier one-folder-per-type layout). A note's path, and so Obsidian's breadcrumbs, say where it belongs. Finding a note quickly matters most: through the clickable maps, the **Up:** line and child lists, and search. The file explorer is the last resort, but it should still make sense.

```
<Sectors folder>/Alpha/
  Alpha.md                        sector note
  Alpha.base                      Bases views (Systems, Worlds, Unnamed, ...)
  Maps/
    Alpha sector.svg
    Alpha subsector A.svg
    Alpha system 1303.svg
    Alpha world 1303-3.svg        (drawn on request)
  Sword Worlds/                   subsector folder (16)
    Sword Worlds.md               subsector folder note
    Alpha 1303/                   system folder (one per system)
      Alpha 1303.md               system folder note
      Alpha 1303 Orbit 3.md       (one per orbit; moons: §14)
```

- Subsector and system notes are folder notes: a note inside a folder of the same name. Renaming either renames the other; a system's unnamed orbits follow its name.
- Clicking a breadcrumb for a sector, subsector or system folder opens its note. Obsidian has no breadcrumb API, so this reads the view header's markup and falls back to Obsidian's default (reveal in the file explorer) if the markup changes.
- There are no intermediate `Systems/` or `Orbits/` folders: they would add a breadcrumb level without adding information. Folder paths are built in one place (`src/vault/layout.ts`), so adding them later is a small change.
- Names are unique per folder, compared ignoring case. Two systems in different subsectors may share a name. A subsector can't be called `Maps`.
- Sectors created with the earlier layout are not migrated. Their notes keep working; a subsector or system note counts as a folder note only when it sits in a folder of its own name, so renames there never rename the shared type folders. Systems added to such a sector get the nested layout.

Settings, with defaults in brackets:
- Sectors folder [`Sectors`]
- Maps location: inside each sector [default], or a shared folder such as `09 - Assets/Maps`. Changing it offers to move the existing maps, with their links.
- `.base` file location: inside each sector [default], or a shared folder such as `10 - Bases`
- Import folder, used as the starting point of the file picker
- Roll your own dice [off]: Explore hex and Discover system here ask for the player's rolls (§8.2)

### Naming

| Item | Placeholder note name | Named |
|---|---|---|
| Sector | `Alpha` (required at creation) | — |
| Subsector | `Alpha Subsector A` | `Sword Worlds` |
| System | `Alpha 1303` | `Kestrel` |
| Orbit | `Alpha 1303 Orbit 3` | `Haven` |
| Moon (later) | `Alpha 1303 Orbit 3 Moon 1` | `Selene` |

- Placeholders include the sector name, so they are unique across a vault that holds several sectors.
- An item is **named** when its note's file name differs from its placeholder. Bases can find unnamed items by comparing the two.
- **Renaming means renaming one note,** whether in Obsidian or with the plugin's **Rename** command (for a folder note, its folder too, in either order). Obsidian updates the links. When a system is named, its unnamed orbits' placeholders follow (`Kestrel Orbit 4`), and the plugin renames those notes with `fileManager.renameFile()`.
- If two items would get the same note name in one folder (compared ignoring case), the later one keeps its placeholder, its wanted name goes into `aliases`, and the import lists a warning. Placeholders are reserved before names are handed out, so a name can never take another item's placeholder.
- File names are sanitized: characters not allowed in file names (`/ \ : * ? " < > |`) and characters that break links (`# ^ [ ]`) become spaces, and leading dots and trailing dots or spaces are removed. The original name goes into `aliases`. A name with nothing usable left keeps its placeholder.
- Renames go through `fileManager.renameFile()`, so Obsidian's own link setting applies. If Obsidian is set to ask about updating links and more than one note will be renamed, the plugin first offers to turn on automatic updates, so the user isn't asked once per note. The plugin then rewrites its own links inside the sector with the new name as display text, which Obsidian doesn't update.
- **Map files are named by fixed identifiers** (`<sector> <kind> <id>.svg`) and never change when items are named. Only the **Rename sector** command renames them, along with every remaining placeholder.
- After a rename, the plugin redraws the maps that show the item: its own map plus its parents' maps; for example, naming a system redraws its system, subsector and sector maps. Sector, subsector and system maps have no randomness and aren't edited by hand, so redrawing is simpler than editing labels and can't drift. Labels still have stable IDs for map plugins.

## 5. Front matter

Properties are flat and consistently typed, because Bases and the Properties panel work best that way. Links are used where grouping is useful.

Common to every note: `spacer_type`, `spacer_id`, `sector` (link; not on the sector note itself), `origin`, `aliases` (only when there is an alias).

- `spacer_type`: `sector | subsector | system | orbit | moon`
- `origin`: `generated | imported | discovered | custom`
- `spacer_id`: sector `S`, subsector `A`, system `1303`, orbit `1303-3`, moon `1303-3-m1`. These are unique within a sector, and they never change.

| Note | Extra properties |
|---|---|
| sector | `sector_seed`, `threshold`, `exploration` (`revealed` or `live` for a sector explored hex by hex; §8.1) |
| subsector | `empty_hexes` (exploration sectors: list of sector hexes explored and found empty) |
| system | `subsector` (link), `hex`, `subsector_hex` (`B 0503`), `star`, `star_kind`, `event`, `orbit_count` |
| orbit | `system` (link), `hex`, `orbit`, `kind` (`rocky \| gas \| habitable \| belt \| derelict`), `map` (link, once drawn) |
| habitable orbit | `civilization`, `feature` (either may also be added to any orbit) |
| mapped body (rocky or habitable) | `world_type`, `size`, `diameter_km`, `hexes_per_edge`, `hex_km` |

Obsidian gives each property name one type across the vault, so a name never changes type between notes. That is why subsector notes have no `subsector` property: on system notes it is a link. `hex` and `subsector_hex` are text, so `0101` keeps its leading zero.

Links in properties use full vault paths with the note's name as display text, e.g. `[[Sectors/Alpha/Sword Worlds/Alpha 1303/Alpha 1303|Alpha 1303]]`. Renames must keep that display text current (checked in the renames step).

All values are ordinary editable properties. Changing `kind` or `world_type` during play is allowed, and it applies the next time the map is drawn.

- `kind` says what the body is and whether it has a world map (rocky and habitable do). `world_type` decides the terrain: a habitable world's rolled planet type, or `Barren` for a rocky world, which may be changed to any type (a Frozen rocky world, say).
- After a hand edit, the plugin keeps the note consistent: `diameter_km`, `hexes_per_edge` and `hex_km` follow `size`; a mapped world missing `size` or `world_type` gets them; the Summary is rewritten; the sector, subsector and system maps that show the item are redrawn. World maps are not redrawn; use Regenerate map.
- A value the plugin can't use (an unknown `kind`, `world_type`, `feature`, `civilization` or `star_kind`, or a size outside 1–12) gets a notice explaining the valid values. The plugin doesn't guess a replacement.
- A star from the generator's table sets `star_kind`; a star of the user's own keeps the `star_kind` set by hand.
- **Edit orbit** sets kind, world type, size, civilization and feature together from lists of valid values, and can redraw the world map. **Edit system** sets star, star kind and event together.
- **Deleting notes:** a deleted orbit's world map goes to the trash and its system's `orbit_count` drops; a deleted system's map goes to the trash, and the plugin asks before deleting its orbit notes. The maps that showed them are redrawn. Deleting a whole sector folder needs no tidying.

## 6. Note content

Every generated note has:
- a summary built from its properties, rewritten when they change
- its map embed (full vault path)
- navigation: up-links, plus a list of its children
- a final `## Notes` section that belongs to the user

Children lists use an embedded Bases view filtered to the current note. In an embedded view, `this` is the note the view is embedded in (checked at the start of phase 1). The filter compares the child's parent property, as a file, with that note, for example `system.asFile() == this.file`:

- Comparing files rather than link text still matches when a link uses a full vault path or display text.
- `file.hasLink(this.file)` was rejected: it also matches children that merely mention the note.
- A note never needs editing when children are added, and Obsidian keeps the parent links correct through renames.

Generated links and embeds use full vault paths, so items with the same name never resolve to the wrong file.

## 7. Commands

| Command | Phase |
|---|---|
| Generate new sector (asks for name, threshold, and how the sector starts: §8.1) | 1 |
| Explore hex (exploration sectors: reveals or rolls an unexplored hex) | 1 |
| Explore all (revealed sectors: creates every remaining note) | 1 |
| Import sector JSON | 1 |
| Rename (current note; cascades to placeholders and map labels) | 1 |
| Edit system (star, star kind, event) | 1 |
| Edit orbit (kind, world type, size, civilization, feature) | 1 |
| Discover system here (empty hex: rolls on the generator tables) | 1 |
| Add system / Add orbit (by hand, values chosen in a form) | 1 |
| Generate map (current note) | 1 |
| Regenerate map (world maps only, asks to confirm; other maps are simply redrawn) | 1 |
| Generate all maps (sector; draws world maps not drawn yet) | 1 |
| Rename sector | 1 |
| Add moon / map moons | 3 |

### Import

- **New sector:** asks for the sector name (the generator's JSON has none). Creates notes from the JSON with `origin: imported`. Names and notes become note names and `## Notes` text.
  - Notes attached to empty hexes go into the subsector note under `## Location notes`.
- **Into an existing sector:** fill gaps only. A name from the JSON is applied only where the vault still has a placeholder, and notes only where `## Notes` is empty.
  - Anything else that differs is listed in a report note (`Import report YYYY-MM-DD.md`) and left unchanged.
  - If the dice show it is a different sector, the import is refused.
- **Into an exploration sector:** refused. A JSON file can instead start a new revealed sector (§8.1).

## 8. Emergent play

- **Discovered systems:** run **Discover system here** on a subsector note and choose an empty hex. The plugin rolls `generateSystem` and creates the system and orbit notes with `origin: discovered`. Its map seed is fixed, like any other system's.
- **Hand-made content:** **Add system** and **Add orbit** take values from a form and mark the notes `origin: custom`.
- **Changed facts:** editing a property is all it takes, by hand or with Edit orbit. The summary, derived properties and the sector, subsector and system maps follow straight away; a world map follows when it is regenerated.
- The sector, subsector and system maps are updated to show added systems and orbits.

### 8.1 Exploration sectors

A sector can be explored hex by hex instead of having every note created at the start. Notes are then created only for what play reaches. Every kind of sector works the same way once a system exists.

**Generate new sector** and **Import sector JSON** (into a new sector) ask how the sector starts:

| Start | `exploration` | Notes created at the start | Unexplored hexes |
|---|---|---|---|
| Fully rolled | (absent) | every subsector, system and orbit | none |
| Rolled, revealed as explored | `revealed` | the sector and its 16 subsectors | already decided; revealed by Explore hex |
| Empty, rolled as explored | `live` | the sector and its 16 subsectors | nothing exists until Explore hex rolls it |

- **Revealed sectors** keep their hidden contents in one file in the sector folder, `sector-contents.json` (a fixed name, so renaming the sector leaves it alone), in the web generator's export format: the rolled sector, or the imported file itself. The contents are saved rather than rolled again from the seed, so an update to the generator copy can't change what hasn't been revealed yet. Explore all moves the file to the trash once nothing is hidden.
- **Explore hex**, on a subsector note of an exploration sector, offers the hexes not yet explored. Clicking a hex on a subsector map in a note opens a menu with the same actions for that hex (explore, discover, add), or opens its system, so the hex needn't be found in a list. Clicking the sector map opens the subsector clicked: the sector map is for finding your way, the subsector map for acting on hexes:
  - **Revealed:** creates the notes of the system the file holds for that hex, with `origin: generated` or `imported` and the name and notes from the file; or, if the file has no system there, records the hex as empty.
  - **Live:** rolls the occupancy d6 against the sector's `threshold`, as the generator does. A system is rolled with `generateSystem` and gets `origin: discovered`; otherwise the hex is recorded as empty. Live rolls can use your own dice (§8.2).
  - An empty hex is added to the subsector's `empty_hexes`, so it isn't explored again. Removing it from that list by hand makes it unexplored again. Notes from the file attached to an empty hex go into the subsector's `## Location notes`.
- A hex counts as explored when it holds a system or is listed in `empty_hexes`. **Discover system here** and **Add system** still work in any hex not holding a system: the story can always put a system somewhere. In a revealed sector, whatever the file held for that hex is then ignored.
- **Explore all**, on the sector note of a revealed sector, creates every remaining note at once, turning it into a fully rolled sector.
- Fully rolled sectors have no unexplored hexes, so Explore hex isn't offered there. Importing into an existing exploration sector is refused.

### 8.2 Your own dice

In a live sector, Explore hex, and Discover system here in any sector, can take dice the player rolled, instead of rolling for them. A setting, **Roll your own dice**, turns this on; by default the plugin rolls.

- A dice dialog asks for each roll in turn, labelled with what it is for: occupancy, star, orbits (2d6), the kind of each orbit, a habitable world's planet type, civilization and feature, and the event. Each roll has a **Roll for me** button, and **Roll the rest** finishes with the plugin's dice.
- The next label depends on the rolls so far (the orbit dice set the number of orbits; a habitable orbit adds three rolls). The dialog follows the generator's order of rolls, and a test checks that order against the vendored generator, so a generator update can't silently shift the labels.
- Dice feed `generateSystem` through the scripted-dice source the plugin already uses to read the tables, so the generator copy stays unedited.
- World size isn't a generator roll: it stays seeded from `sector_seed` and `spacer_id`, and can be changed with Edit orbit.
- Generating or importing a whole sector always uses the plugin's dice.

## 9. SVG maps

General rules, so a zoom-and-pan map plugin can use the maps later:

- Self-contained files: no external fonts or images, a fixed `viewBox`, and a size in pixels.
- Every hex is an element with a stable `id` (`hex-1303`, `world-hex-f07-012`) and `data-*` attributes holding its terrain, coordinates and so on.
- Labels are real `<text>` elements. Name labels have stable IDs (`label-1303`).

| Map | Created | Content |
|---|---|---|
| Sector | With the sector | 32×40 hex grid, subsector boundaries and labels, system markers coloured by star kind, names where set; in an exploration sector, unexplored hexes shaded apart from explored ones |
| Subsector | With the sector | 8×10 grid, hex numbers, star glyph, system name or hex, world count; unexplored hexes shaded as on the sector map |
| System | With the sector | Linear orbit strip: star on the left, one slot per orbit with a glyph for each kind, orbit number and name |
| World | On request | See §10 |
| Gas giant | On request (phase 2) | Banded disc, colours seeded |
| Belt | On request (phase 2) | Schematic arc of fragments |
| Derelict | On request (phase 3) | Procedurally generated station silhouette |

## 10. World map generator (habitable, rocky, later moons)

**Size.** The generator has no size, so the plugin rolls one (seeded) when it creates the note and stores it in front matter. Proposed starting ranges, to be tuned:
- rocky: 1–7
- habitable: 4–9
- moon: 1–4

`diameter_km = size × 1600`.

**Grid.** An icosahedron unfolded the Traveller way: 20 triangles laid out as in `Assets/Sample-World-Map.jpg`.
- `hexes_per_edge n = max(2, size)`
- hex centres form one triangular lattice over the layout, with a hex at every vertex of every face: `10n² + 2` distinct hexes, of which the 12 at the solid's vertices are pentagons
- `hex_km = π·diameter / (5n)`, about 1,000 km at any size

The hex count grows with surface area.

**Terrain.** Generated on the sphere, not on the flat layout:
1. Map each hex centre on the unfolded triangle to its 3D point on the unit sphere.
2. Sample seeded 3D simplex noise there for elevation, and a second noise field for moisture. Hexes that meet across the cut edges of the layout then line up automatically.
3. Set sea level at the percentile that gives the world type's water fraction.
4. Temperature comes from latitude and elevation, which produces ice caps and tundra.
5. Assign biomes from elevation, moisture and temperature, using the world type's palette.

| World type | Water | Character |
|---|---|---|
| Terrestrial | 50–70% | Full biome range |
| Oceanic | 85–97% | Island chains |
| Arid | 0–20% | Desert, rock and salt flats |
| Frozen | 0–30% (ice-covered) | Ice sheets and tundra |
| Jungle | 30–60% | Jungle-dominated |
| Exotic | 20–60% | Alternate palette: crystal, toxic, volcanic |
| Rocky (barren) | 0% | Plains, craters, mountains, rifts |

| Feature | Effect |
|---|---|
| Massive Mountain Ranges | Raises the mountain share; uses ridged noise |
| Abundant Water Sources | +15% water, plus lakes |
| Extensive Cave Networks | Marks cave hexes |
| Vibrant Alien Flora | Swaps the forest palette |
| Harsh Weather Conditions | Storm-belt overlay |
| Floating Cities or Habitats | City markers over water or air |

**Rendering.**
- Hexes are flat-filled, clipped to their triangle, with triangle outlines drawn on top. A hex on a shared edge is drawn by both faces from the same point on the sphere, so it matches across the cut.
- Each hex reuses one shared shape and takes its fill from its `data-terrain`, which keeps a file to about 30–100 KB.
- The title block shows the name or placeholder, world type, size, diameter and hex scale.
- A legend lists only the terrain types that appear on the map.

**Library.** `simplex-noise` (MIT), plus a small seeded random number generator (e.g. mulberry32 seeded from a hash of `sector_seed` and `spacer_id`).

## 11. Bases

One `.base` file per sector, with these views:

- **Systems:** hex, name, star, event, orbit count, origin
- **Worlds:** system, orbit, kind, world type, civilization, feature, size
- **Unnamed:** items still on their placeholder name
- **Discoveries:** `origin` is `discovered` or `custom`

Users can copy and edit them. This requires an Obsidian version with the Bases core plugin, and `minAppVersion` in `manifest.json` is set to match.

## 12. Project structure and tooling

- Plugin ID `loner-spacer-sector`, display name "LonerRPG Spacer Sector". The repo is `spacer-sector-plugin`. The ID is permanent once the plugin is in the community directory.
- TypeScript and esbuild, starting from the official Obsidian sample plugin template.
- `isDesktopOnly: false`. All file access goes through `app.vault` and `app.fileManager`, with no Node `fs`.
- Source layout:
  - `src/model`: types, coordinates, IDs, naming
  - `src/vendor/generator.js`
  - `src/vault`: layout planning, note writer, renames, import
  - `src/render`: one module per map type
  - `src/worldgen`: sphere, icosahedron, noise, biomes
  - `src/commands`
- Tests use Vitest:
  - Pure logic (coordinates, naming, layout planning, import mapping, world generation) is tested without Obsidian.
  - SVG snapshot tests use fixed seeds.
  - An import test turns `docs/loner-spacer-sector.json` into a simulated vault and checks every system, orbit, name and note.
- Hosting: the primary repo is on a private Gitea server. GitHub is a push mirror set up in Gitea, used only for distribution.
- Distribution:
  - GitHub releases (`main.js`, `manifest.json`, `styles.css`) for the community plugin directory. Push mirrors don't copy releases, so a GitHub Actions workflow builds and publishes a release when a version tag arrives. The workflow is guarded so that it runs only on github.com and not under Gitea Actions.
  - the same files as a zip on the Cloudflare site, as a backup
  - BRAT for early testers before the directory review

## 13. Phases

1. **Foundation**
   - Vendored generator and data model
   - Generate and import
   - Layout, naming and renames
   - Notes and properties, plus the Bases file
   - Discover system, Add system and Add orbit
   - Sector, subsector and system maps
   - World maps on request (habitable and rocky)
   - Exploration sectors, revealed and live, with Explore hex (§8.1), and your own dice (§8.2)
2. **More bodies:** gas giant and belt maps, and tuning of terrain palettes and size ranges.
3. **Extras:**
   - moons
   - derelict silhouettes
   - note templates from the user's templates folder
   - support for an existing zoom-and-pan map plugin (choose the plugin, then emit whatever it needs for markers and coordinates)

## 14. Open questions

- Final ranges for size and water fraction, after seeing the first maps.
- Which zoom-and-pan map plugin to target in phase 3.
- Whether to add a best-effort export to the web generator later.
- **Moons** (decided 2026-12-11). A planet's note lists its moons and stations in a Moons section (a Bases view), and will show an SVG map of the planet with its moons, each clickable to open its note, with breadcrumbs as the complement. The proposed rules are in use as house rules (built 2026-12-11) until the author says otherwise: [moon-rules-proposal.md](moon-rules-proposal.md). Moon and station notes live in the planet's folder; a planet becomes a folder note with its first moon or station. Placeholders follow the planet's name (`Kestrel Orbit 3 Moon 1`, `Haven Station 1`). The moon map (`<sector> moons <orbit id>.svg`) is embedded at the top of the planet's Moons section; its bodies carry their positions (`data-body`, `data-cx`, `data-cy`, `data-r`) for clicks. The system map shows moon and station counts as dots under each planet.
- **Stations and satellites** around a planet (decided 2026-12-11; no rules needed from the author):
  - Added by hand with **Add station** on a planet, never rolled. The dialog suggests roles (orbital station, shipyard, defense platform, elevator anchor, communications network, navigation beacons, surveillance grid, weather/survey satellites) and accepts any text.
  - **Satellite networks are one note each**, not one note per satellite: a communications network is a station with that role and an optional `count` (a number or text such as "about 40"). A single satellite that matters, such as a spy satellite, is a station of its own.
  - Their own series, so adding one never renumbers moons: placeholder `Kestrel Orbit 3 Station 1`, `spacer_id` `1303-3-s1`.
  - Properties: `spacer_type: station`, `kind: station`, `role`, `count` (networks, optional), links `planet`, `system`, `sector`. No world map.
  - They live in the planet's folder, like moons. A planet becomes a folder note with its first moon or station.
  - On the moon map, single stations sit on an inner ring between the planet and Moon 1, with their own glyph. A network (a station with a `count`) is drawn as a dotted ring just outside the planet, labelled with its role. Both open on click.
- **Clickable maps.** The sector map opens a subsector on click, the subsector map a system or a hex menu, the system map an orbit, the moon map a moon or station (done).

## 15. Waiting room

Possible features, not scheduled. Each waits until there is a need for it.

- **Moons in the web generator.** The web generator and its JSON export have no moons. If moons are back-ported to it, the export could carry them on each orbit (`moons: [{ number, kind, size, worldType, civilization, feature, customName, notes }]`, plus `rings` on a gas giant), and Import sector JSON would create and merge moon notes from them. The rules in `src/model/moons.ts` are pure and roll in a fixed, tested order, so the same dice give the same moons in both.

- **Renumber orbits.** Deleting an orbit leaves a gap in the numbering, which is intended: an orbit number is a position around the star. A deliberate **Renumber orbits** command on a system note could close the gaps. It would:
  - rename the orbit notes still on placeholders and their map files;
  - change their `spacer_id`;
  - keep each world's terrain by storing the seed id the world was first drawn with, since the map seed comes from `spacer_id`.

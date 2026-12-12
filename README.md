# LonerRPG Spacer Sector

An Obsidian plugin for running a LonerRPG Spacer sector inside your vault. It generates a sector with the Spacer dice tables, or imports one saved by the web generator. Every subsector, system and orbit becomes a linked note, and the plugin draws SVG maps of the sector, its subsectors, its systems and its worlds.

Once the notes exist, the vault is the source of truth. You name things, add systems and orbits during play, edit properties and write your own notes, and the plugin keeps the notes and maps consistent with what you wrote.

- [Requirements and installation](#requirements-and-installation)
- [Quick start](#quick-start)
- [How a sector is laid out](#how-a-sector-is-laid-out)
- [Commands](#commands)
- [Properties reference](#properties-reference)
- [What the plugin changes, and what it never touches](#what-the-plugin-changes-and-what-it-never-touches)
- [Exploration sectors](#exploration-sectors)
- [Maps](#maps)
- [Names and renames](#names-and-renames)
- [Importing from the web generator](#importing-from-the-web-generator)
- [Corner cases and troubleshooting](#corner-cases-and-troubleshooting)
- [Settings](#settings)

## Requirements and installation

- Obsidian 1.10 or later, with the **Bases** core plugin turned on. The lists of systems and orbits in the notes are Bases views.
- The plugin isn't desktop-only: it reads and writes files only through Obsidian, so it is meant to work on mobile too.

The plugin isn't in the community directory yet. To install it by hand, copy `main.js`, `manifest.json` and `styles.css` from a release into `<your vault>/.obsidian/plugins/loner-spacer-sector/`. Then reload Obsidian and turn the plugin on under **Settings → Community plugins**.

## Quick start

1. Click the **orbit** icon in the left ribbon and choose **Generate new sector**, or run the command from the command palette.
2. Give the sector a name, such as `Alpha`, and choose the system threshold. A hex holds a system when its d6 roll meets the threshold, so a lower threshold gives a busier sector.
3. Choose how the sector starts: fully rolled, or explored hex by hex. See [Exploration sectors](#exploration-sectors).
4. The plugin creates the sector's notes under `Sectors/Alpha/` and opens the sector note, which shows the sector map.
5. Open any note in the sector and click the ribbon icon again. The menu lists what you can do with that note, such as naming it, adding a system or drawing a map.

To bring in a sector you made with the web generator, use **Import sector JSON** instead. See [Importing from the web generator](#importing-from-the-web-generator).

## How a sector is laid out

Each sector gets one folder, with one subfolder per kind of note:

```
Sectors/Alpha/
  Alpha.md                        the sector note
  Alpha.base                      Bases views of the sector
  Maps/
    Alpha sector.svg
    Alpha subsector A.svg
    Alpha system 1303.svg
    Alpha world 1303-3.svg        drawn when you ask for it
  Sword Worlds/                   one folder per subsector, A to P
    Sword Worlds.md               the subsector note
    Alpha 1303/                   one folder per system
      Alpha 1303.md               the system note
      Alpha 1303 Orbit 1.md       one note per orbit
      Alpha 1303 Orbit 3/         a planet with moons or stations
        Alpha 1303 Orbit 3.md     the planet's note
        Alpha 1303 Orbit 3 Moon 1.md
        Alpha 1303 Orbit 3 Station 1.md
```

- The sector is a 4×4 grid of subsectors, A–D on the top row. Each subsector is 8×10 hexes.
- Hexes are numbered across the whole sector, from `0101` to `3240`. For example, hex `0503` in subsector B is sector hex `1303`. The subsector's own number is kept in the system's `subsector_hex` property, written `B 0503`.
- Folders follow the sector's hierarchy, so Obsidian's breadcrumbs and the file explorer show where a note belongs: sector › subsector › system › orbit.
- A planet's note moves into a folder of its own name when it gets its first moon or station, and becomes a folder note too.
- Subsector and system notes are **folder notes**: each sits in a folder of the same name, and the folder holds the notes below it. Renaming the note renames its folder, and renaming the folder renames its note (see [Names and renames](#names-and-renames)).
- Two systems in different subsectors may have the same name, because each subsector has its own folder. Within one folder, names must differ.
- **Breadcrumbs open notes.** Above a note, Obsidian shows its folders. Clicking the sector, a subsector or a system there opens that note, rather than only showing the folder in the file explorer (Cmd-click or Ctrl-click opens a new tab). Other folders behave as usual. On a sector, subsector or system note, the breadcrumb for the note's own folder is hidden, since it would repeat the title beside it.
- The fastest ways to a note are the maps (click a subsector on the sector map, a hex or a system on a subsector map, an orbit on a system map, a moon on a moon map), the **Up:** line, the lists in each note, and search. The folders are there when you want them.

Every note has the same parts, in this order:

1. **Up:** links to the notes above it.
2. The note's map, embedded. A world shows its map only after the map has been drawn.
3. `## Summary`, written by the plugin from the note's properties.
4. A list of the notes below it (`## Systems` in a subsector, `## Orbits` in a system), as an embedded Bases view.
5. `## Notes`, which is yours.

## Commands

Every command is in the command palette and in the ribbon menu. The ribbon menu shows only the commands that apply to the note you have open.

| Command | Use it on | What it does |
|---|---|---|
| Generate new sector | anywhere | Rolls a new sector, fully or to explore hex by hex, and creates its notes and maps. |
| Import sector JSON | anywhere | Creates a sector from a web generator export, fully or to explore hex by hex, or fills gaps in a fully rolled sector you already have. |
| Explore hex | a subsector note of an exploration sector | You choose an unexplored hex. The plugin reveals or rolls what is there. |
| Explore all | the sector note of a revealed sector | Creates every note still hidden, making it a fully rolled sector. |
| Discover system here | a subsector note | You choose an empty hex. The plugin rolls a system there with the generator's tables. The new notes get `origin: discovered`. |
| Add system | a subsector note | Adds a system with the hex, name, star and event you choose. Its notes get `origin: custom`. |
| Add orbit | a system note | Adds an orbit with the number, name, kind and other values you choose. The new note gets `origin: custom`, and the system's `orbit_count` goes up. |
| Roll moons | a gas giant, rocky or habitable planet's note, once | Rolls the planet's moons with the [house rules](#moons-and-stations), and a gas giant's rings. Sets `moon_count`, even when there are none. |
| Add moon | a gas giant, rocky or habitable planet's note | Adds a moon with the number, name, kind and size you choose. |
| Add station | any orbit's note | Adds a station, or a network of satellites, with the role you choose. |
| Edit system | a system note | Changes the star, its star kind and the event together. Choosing a star from the table sets its star kind too. |
| Edit orbit | an orbit note | Changes the orbit's kind, world type, size, civilization and feature together, from lists of valid values. It can also redraw the world map. |
| Generate map | any note with a map | Draws the note's map. For a world whose map already exists, it tells you to use Regenerate map. |
| Regenerate map | an orbit whose map has been drawn | Asks you to confirm, then draws the world map again from the note's current properties, replacing the old file. |
| Generate all maps | any note in the sector | Redraws the sector, subsector and system maps, and draws every world map that doesn't exist yet. If that would be more than 20 world maps, it asks first. |
| Rename | any note in the sector | Asks for a new name. On the sector note it runs Rename sector. Leave it empty to go back to the placeholder name. See [Names and renames](#names-and-renames). |
| Rename sector | any note in the sector | Renames the sector's folder, note, map files, `.base` file and every placeholder name. |

## Properties reference

Every property is an ordinary Obsidian property that you can see in the Properties panel. The tables below show which properties you can change, which values each accepts, and what the plugin does when one changes.

### On every note

| Property | Example | Change it? | Notes |
|---|---|---|---|
| `spacer_type` | `orbit` | **No** | `sector`, `subsector`, `system` or `orbit`. The plugin uses it to recognise its notes. A note without it is ignored. |
| `spacer_id` | `1303-3` | **No** | The note's fixed identity within its sector: `S` for the sector, `A`–`P` for a subsector, `1303` for a system, `1303-3` for orbit 3 of system 1303. Map file names and map seeds come from it. |
| `sector` | `[[Sectors/Alpha/Alpha\|Alpha]]` | **No** | A link to the sector note. The plugin finds a note's sector through this link. Without it, the note drops out of the sector. Not on the sector note itself. |
| `origin` | `generated` | Yes | `generated`, `imported`, `discovered` or `custom`. Informational only. The Discoveries view lists `discovered` and `custom`. |
| `aliases` | `["Kestrel's Rest"]` | Yes | Added when a wanted name couldn't be used as a file name. See [Names and renames](#names-and-renames). |

### Sector note

| Property | Change it? | Notes |
|---|---|---|
| `sector_seed` | **No** | The seed behind every random map in the sector. Changing it changes every world map the next time it is drawn. |
| `threshold` | Yes | The system threshold. In a live exploration sector, Explore hex rolls against it; otherwise it appears in the summary only. |
| `exploration` | Only to remove it | `revealed` or `live` for a sector explored hex by hex; absent for a fully rolled sector. Use Explore all to make a revealed sector fully rolled. |

### Subsector note

| Property | Change it? | Notes |
|---|---|---|
| `empty_hexes` | Yes | Exploration sectors only: the sector hexes explored and found empty, such as `0503`. Removing a hex makes it unexplored again; the maps follow. |

### System note

| Property | Change it? | Notes |
|---|---|---|
| `subsector` | **No** | A link to the subsector note. |
| `hex` | **No** | The sector hex, as text so `0101` keeps its leading zero. |
| `subsector_hex` | **No** | The same hex in the generator's form, `B 0503`. Kept for cross-reference. |
| `star` | Yes | The star's name, shown in the summary. A name from the star table, such as `Yellow Star`, also gets its tags in the summary and sets `star_kind`. Any other name is a star of your own. |
| `star_kind` | Only for a star of your own | The star's colour on the maps: `red`, `yellow`, `blue`, `binary`, `neutron` or `black`. Any other value gets a notice. A star from the table always has its own kind: change `star` to `Blue Giant` and `star_kind` becomes `blue`, and a different `star_kind` set by hand is put back. A star of your own, such as `Kestrel's Eye`, keeps whatever kind you give it. |
| `event` | Yes | Free text, shown in the summary. |
| `orbit_count` | No, it is kept up to date | Set when the system is created, raised by Add orbit and lowered when you delete one of its orbit notes. |

The star table: Red Dwarf (`red`), Yellow Star (`yellow`), Blue Giant (`blue`), Binary System (`binary`), Neutron Star (`neutron`), Black Hole (system edge) (`black`).

### Orbit note

| Property | Change it? | Valid values | Notes |
|---|---|---|---|
| `system` | **No** | | A link to the system note. |
| `hex` | **No** | | The system's hex. |
| `orbit` | **No** | | The orbit number. The maps take the number from `spacer_id`, so changing this property doesn't move the orbit. |
| `kind` | Yes | `rocky`, `gas`, `habitable`, `belt`, `derelict` | What the body is. Only `rocky` and `habitable` have world maps. |
| `world_type` | Yes | `Terrestrial`, `Oceanic`, `Arid`, `Frozen`, `Jungle`, `Exotic`, `Barren` | Rocky and habitable worlds only. Decides the terrain. See [kind and world_type](#kind-and-world_type). |
| `size` | Yes | A whole number from 1 to 12 | Rocky and habitable worlds only. |
| `diameter_km` | No, it is worked out | | `size × 1,600`. |
| `hexes_per_edge` | No, it is worked out | | The number of hexes along each triangle edge of the world map: `size`, but at least 2. |
| `hex_km` | No, it is worked out | | The width of one map hex in km, about 1,000 at any size. |
| `civilization` | Yes | `Pre-Industrial`, `Early Industrial`, `Spacefaring`, `Advanced Spacefaring`, `Post-Civilization`, `Alien Civilization` | Rolled for habitable worlds. You may add it to any orbit. |
| `feature` | Yes | `Massive Mountain Ranges`, `Extensive Cave Networks`, `Vibrant Alien Flora`, `Abundant Water Sources`, `Harsh Weather Conditions`, `Floating Cities or Habitats` | Rolled for habitable worlds. You may add it to any orbit. On a world it changes the map. See [World maps](#world-maps). |
| `map` | **No** | | A link to the world map, set when the map is drawn. |
| `moon_count` | No, it is kept up to date | | Set by Roll moons, raised by Add moon and lowered when you delete a moon note. Missing until moons are rolled or added. |
| `rings` | Yes | Text | A gas giant's rings, as rolled with its moons, e.g. `Bright, Icy`. |

Values are case-sensitive and must be spelled as shown: `Frozen`, not `frozen`. The quickest way to get them right is **Edit orbit**, which offers only valid values.

### Moon note

A moon has `planet`, `system`, `hex` and `orbit` like an orbit, plus:

| Property | Change it? | Valid values | Notes |
|---|---|---|---|
| `planet` | **No** | | A link to the planet's note. |
| `moon` | **No** | | The moon's number, counted outward from the planet. |
| `kind` | Yes | `barren`, `ice`, `volcanic`, `asteroid`, `habitable`, `outpost` | Barren, ice, volcanic and habitable moons have world maps. |
| `world_type` | Yes | as for orbits | Barren moons are `Barren`, ice moons `Frozen`, volcanic moons `Exotic`; habitable moons roll theirs. |
| `size` | Yes | 1 Small, 2 Medium, 3 Large, 4 Major (any whole number up to 12 works) | Moons with world maps only. `diameter_km`, `hexes_per_edge` and `hex_km` follow, as for orbits. |
| `civilization`, `feature` | Yes | as for orbits | Rolled for habitable moons. |

### Station note

| Property | Change it? | Valid values | Notes |
|---|---|---|---|
| `planet` | **No** | | A link to the planet's note. |
| `station` | **No** | | The station's number. Stations are numbered apart from moons and orbit closer in than Moon 1. |
| `kind` | **No** | `station` | |
| `role` | Yes | Any text | What it is: an orbital station, a shipyard, a communications network… |
| `count` | Yes | A number or text | For a network of satellites: how many, such as `40` or `about 40`. |

### kind and world_type

`kind` answers *what is this body?* and `world_type` answers *what is its surface like?*

- `kind` decides whether the body has a world map (rocky and habitable do) and the range its size is rolled from: 1–7 for rocky, 4–9 for habitable.
- `world_type` decides the terrain on the map. A habitable world's `world_type` is the planet type rolled on the generator's table. A rocky world starts as `Barren`: airless rock with plains, highlands, craters and rifts.
- Any world may have any world type. A rocky world with `world_type: Frozen` is an ice-covered rock. A habitable world with `world_type: Barren` is a lifeless one.
- **World types never go in `kind`.** `kind: Frozen` isn't valid. The plugin shows a notice saying the value belongs in `world_type`, and the world has no map until `kind` is fixed. Edit orbit reads a world type it finds in `kind` as `kind: rocky` with that world type, so opening Edit orbit and saving fixes the note.

## What the plugin changes, and what it never touches

The plugin creates notes, renames them when you ask, and keeps a few things in step with your edits. It never changes text you wrote.

**What the plugin owns** (and may rewrite at any time):

- the `## Summary` section
- the **Up:** line, map embeds and the children lists that it generated
- the worked-out properties `diameter_km`, `hexes_per_edge` and `hex_km`
- the `map` property
- the sector, subsector and system map files, which it redraws whenever they change

**What is yours** (and never touched):

- the `## Notes` section
- any section or text you add yourself
- the properties you set, except as described below
- world map files, except their title, once they have been drawn

### After you edit a property

About a second after you change a property in a sector note, the plugin:

1. **Checks the values.** A value it can't use, such as an unknown `kind` or a size of 15, gets a notice listing the valid values. The plugin doesn't guess a replacement, and it shows each notice once rather than on every keystroke.
2. **Fills in and works out values.** On a system, a star from the table sets `star_kind`. On a rocky or habitable world:
   - `diameter_km`, `hexes_per_edge` and `hex_km` follow `size`.
   - A missing `world_type` gets the default: `Barren` for rocky, `Terrestrial` for habitable.
   - A missing `size` is rolled again. The roll is seeded, so it comes back as the size the world was first given.
   - An invalid size is left as it is, with a notice.
3. **Rewrites the Summary** from the note's current properties.
4. **Redraws the maps that show the note.** For an orbit, that means its system, subsector and sector maps; for a system, its subsector and sector maps.

**World maps are not redrawn after an edit.** A world map can be tuned by hand and takes a moment to draw, so it changes only when you ask: use **Regenerate map**, or turn on **Draw the world map again** in Edit orbit.

### The Summary section

The Summary is rebuilt from properties, so edits you make inside it are lost the next time the note's properties change. Write in `## Notes` instead.

To keep a summary as you wrote it, rename its heading (to `## Overview`, say). The plugin looks for a section headed exactly `## Summary`, and when there isn't one it leaves the note's text alone.

Notes created by earlier versions of the plugin get the current summary format the first time their properties change.

## Exploration sectors

A sector doesn't have to be filled in at the start. **Generate new sector** asks how it starts:

| Start | At the start | Unexplored hexes |
|---|---|---|
| **Fully rolled** | every subsector, system and orbit gets its note | none |
| **Rolled, revealed as explored** | the sector note and the 16 subsector notes | already decided, but hidden until explored |
| **Empty, rolled as explored** | the sector note and the 16 subsector notes | nothing exists until explored |

**Import sector JSON** offers the first two for a new sector.

To explore, click an unexplored hex on a subsector map in a note and choose **Explore hex**. You can also run **Explore hex** from a subsector note and pick a hex from a list:

- **In a revealed sector,** the plugin shows what the sector holds there. A system gets its notes, with any names and notes from the generator. An empty hex is recorded as empty, and notes the generator attached to it go into the subsector note's `## Location notes`.
- **In a live sector,** the plugin rolls a d6 against the sector's `threshold`, as the generator does. A system is rolled on the generator's tables and gets `origin: discovered`. Otherwise the notice shows the roll, and the hex is recorded as empty.

Empty hexes go into the subsector note's `empty_hexes` property, so a hex is never explored twice. The sector and subsector maps shade the hexes not yet explored, and the sector map counts the hexes explored so far.

Things to know:

- **Discover system here** and **Add system** still work in any hex without a system: the story can always put a system somewhere. In a revealed sector, whatever was hidden in that hex is then ignored.
- **A revealed sector's hidden contents** are in `sector-contents.json` in the sector folder, in the web generator's export format. Obsidian doesn't list JSON files unless **Settings → Files and links → Detect all file extensions** is on. Don't edit or delete it: Explore hex reads it. Opening it is the same as peeking at the dice.
- **Explore all,** on the sector note of a revealed sector, creates every remaining note in one go, after asking. The sector then counts as fully rolled: `exploration` and `empty_hexes` are removed, and the hidden contents file goes to the trash.
- **Importing into an existing exploration sector** is refused. To use a generator file that way, import it as a new sector and choose **Rolled, revealed as explored**.

## Moons and stations

The game's tables don't cover moons, so the plugin uses **house rules** in the same style, until the game's author decides otherwise. They are in [docs/moon-rules-proposal.md](docs/moon-rules-proposal.md). In short:

- **How many**, on a d6: a gas giant has as many moons as the die shows. A rocky or habitable planet has none on 1–3, one on 4–5, two on 6. Belts and derelicts have none.
- **What each moon is**, on a d6: Barren, Ice, Volcanic, Captured Asteroid, Habitable or Outpost/Artifact. A habitable moon rolls its world type, civilization and feature on the habitable planet tables.
- **How big**, on a d6: Small (1–2), Medium (3–4), Large (5) or Major (6). Captured asteroids are tiny, and outposts have no size.
- **Rings:** a gas giant has rings on a 5–6, with a d6 for what they are like.

Moons are rolled one planet at a time with **Roll moons**, when you want to know. **Add moon** makes one by hand.

**Stations and satellites** are never rolled: **Add station** adds one, with a role such as orbital station, shipyard or communications network. A network of satellites is one station note with a `count`, not one note per satellite.

A planet's first moon or station moves its note into a folder of its own name, beside the other orbits, and gives it a **Moons** section: a **moon map** of the planet with its rings, its stations on an inner ring, satellite networks as dotted circles and each moon on its own orbit, then a list of them all. A planet whose roll found no moons gets the section too, with a map that says so. The map is drawn again whenever its moons or stations change. Moons with a surface (barren, ice, volcanic, habitable) get world maps with **Generate map**, like rocky worlds.

## Maps

Maps are SVG files in the sector's `Maps` folder, or in a shared folder if you set one in [Settings](#settings). Map files are named by fixed identifiers, such as `Alpha system 1303.svg`, so naming a system doesn't rename its map.

| Map | When it's drawn | Shows |
|---|---|---|
| Sector | With the sector, and after changes | the 32×40 hex grid, subsector borders and names, systems coloured by `star_kind`, system names |
| Subsector | With the sector, and after changes | the 8×10 grid, hex numbers, stars, system names, world counts |
| System | With the sector, and after changes | the star, then one slot per orbit with its kind and name. Systems with more than six orbits wrap onto more rows. |
| World | When you ask for it | the world's surface; see below |

Sector, subsector and system maps are redrawn from the notes whenever something they show changes, so **don't edit those map files by hand**: your changes would be lost.

**Click a map** shown in a note to move around the sector. Cmd-click or Ctrl-click opens the note in a new tab, as with links.

- **Sector map:** a click anywhere in a subsector opens that subsector's note, with its map.
- **Subsector map:** a hex with a system opens the system's note. Any other hex gets a menu: explore it, discover a system there or add one by hand.
- **System map:** an orbit opens its note. Anywhere in the orbit's column counts: its number, its symbol or its name. Dots under a planet count its moons, and small squares its stations.
- **Moon map:** a moon or station opens its note; a satellite network is the dotted circle around the planet. Clicking empty space offers **Add moon**, **Add station** and, if its moons haven't been rolled, **Roll moons**.

### World maps

A world map is the surface unfolded the classic way: an icosahedron opened into 20 triangles, covered in hexes. Rocky and habitable worlds have world maps. Gas giant and asteroid belt maps are planned.

- **Drawing.** A world map is drawn only when you ask, with **Generate map** on the orbit note, **Edit orbit**, or **Generate all maps**. Drawing one sets the note's `map` property and adds the embed below the **Up:** line.
- **Size on disk.** World maps are about 30–100 KB each. A large sector can have hundreds of worlds, which is why Generate all maps asks before drawing more than 20.
- **Repeatable.** Every map is seeded from `sector_seed` and the orbit's `spacer_id`. Drawing the same world again with the same `size`, `world_type` and `feature` gives the same map. Changing any of the three gives a different one.
- **Scale.** The number of hexes grows with the world's size, while each hex stays about 1,000 km across. The title block shows the world type, size, diameter, hex width and water cover.
- **Legend.** It lists only the terrain that appears on the map.
- **Hand edits.** You may edit a world map file, for example to add markers. The plugin changes only its title, when the world is renamed. **Regenerate map** replaces the whole file and discards your edits, which is why it asks first.

How the properties shape the terrain:

| World type | Surface |
|---|---|
| Terrestrial | 50–70% water; the full range of land from desert to forest; ice caps |
| Oceanic | 85–97% water; island chains |
| Arid | 0–20% water; desert, scrub, badlands and salt flats |
| Frozen | 0–30% frozen sea; ice sheets and tundra |
| Jungle | 30–60% water; mostly jungle |
| Exotic | 20–60% acid sea; crystal, toxic and volcanic land |
| Barren | no water; plains, highlands, craters and rifts |

| Feature | On the map |
|---|---|
| Massive Mountain Ranges | long ridges of mountains |
| Abundant Water Sources | more water, plus lakes |
| Extensive Cave Networks | cave marks on some land hexes |
| Vibrant Alien Flora | alien colours for meadows, forests and jungle |
| Harsh Weather Conditions | storm belts drawn over the surface |
| Floating Cities or Habitats | a few city marks, mostly over water |

## Names and renames

Every item starts with a placeholder name built from the sector name: `Alpha Subsector A`, `Alpha 1303`, `Alpha 1303 Orbit 3`. An item counts as **named** once its note's name differs from its placeholder. The **Unnamed** Bases view lists the items still on placeholders.

To name something, rename its note. You can use the **Rename** command, or rename the file in Obsidian as usual. Either way:

- Obsidian updates links to the note, and the plugin puts the new name into the display text of its own links, which Obsidian leaves alone.
- The maps that show the item are redrawn with the new name, and a world map's title changes to match. The terrain stays the same.
- **Naming a system renames its orbits that are still on placeholders:** `Alpha 1303 Orbit 3` becomes `Kestrel Orbit 3`. Orbits you've named keep their names.
- **Naming a planet renames its moons and stations that are still on placeholders** in the same way: `Kestrel Orbit 3 Moon 1` becomes `Haven Moon 1`. Naming the system carries all the way down.
- Renaming with the **Rename** command and an empty name returns the note to its placeholder.
- **A subsector or system note and its folder stay together.** Rename either one, in Obsidian or with **Rename**, and the plugin renames the other to match.

Corner cases:

- **Characters that can't be in a file name**, such as `/ \ : * ? " < > |`, and characters that break links (`# ^ [ ]`) become spaces. The name as you typed it is kept in `aliases`, so links and search still find it.
- **Two items with the same name** in one folder (ignoring case), for example two systems in one subsector: the second keeps its placeholder, the wanted name goes into its `aliases`, and you get a notice.
- **Renaming the sector** must use **Rename sector**, because the sector name is part of every placeholder, the folder and the map file names. Renaming the sector note in Obsidian shows a notice saying so. Names you've given are kept.
- **Obsidian's link-update setting.** If Obsidian is set to ask before updating links (**Settings → Files and links → Automatically update internal links** is off), a rename that moves several notes would ask once per note. When that would happen, the plugin offers to turn automatic updates on first. You can also choose to be asked for each note, or cancel. Links inside the sector are updated either way.

## Importing from the web generator

**Import sector JSON** reads a file saved by the LonerRPG Spacer web generator. Put the file in your vault first, since the picker lists JSON files in the vault (or in the import folder, if you set one). The generator's file has no sector name, so the plugin asks for one.

- **A new name** creates a new sector from the file. Its notes get `origin: imported`. Subsector, system and orbit names from the file become note names, and notes from the file go into `## Notes`. Notes attached to empty hexes go into the subsector note under `## Location notes`.
- **The name of an existing sector** fills gaps without overwriting anything:
  - A name from the file is used only where the vault still has a placeholder.
  - Notes from the file are used only where `## Notes` is empty.
  - Every other difference is left as it is, and listed in a report note, `Import report YYYY-MM-DD.md`, which opens when the import finishes.
  - If the file's dice show it is a different sector, the import is refused and nothing changes.

The import works in one direction only. The plugin doesn't write files back for the web generator.

## Corner cases and troubleshooting

**I set `world_type` (or some other value) and nothing happened.**
Check the spelling and capitals against the [properties reference](#properties-reference). A value the plugin can't use shows a notice. The map itself changes only when you regenerate it.

**I changed `size`, `world_type` or `feature` but the world map still looks the same.**
This is by design. World maps are redrawn only by **Regenerate map**, or by Edit orbit with **Draw the world map again** turned on.

**There's no Regenerate map in the menu.**
Regenerate map appears only on an orbit whose map has been drawn. Use **Generate map** for the first one.

**I changed `kind` to `gas`, `belt` or `derelict`.**
Bodies of those kinds have no world maps, and `world_type` and `size` don't apply to them. **Edit orbit** removes those properties for you. If you change `kind` by hand they stay in the note, unused. A world map drawn earlier stays in the Maps folder until you delete it. Regenerate map explains why it can't redraw it.

**I typed a world type into `kind`.**
See [kind and world_type](#kind-and-world_type). Open **Edit orbit** and save, or set `kind` to `rocky` or `habitable` and put the type in `world_type`.

**I deleted `size` or `world_type` from a world.**
`size` is rolled again and comes back the same as before, because the roll is seeded. `world_type` comes back as the default for its kind: `Barren` for rocky, `Terrestrial` for habitable.

**I edited the Summary and my text disappeared.**
The Summary belongs to the plugin. Put your own text in `## Notes`, or rename the heading so the plugin leaves it alone. See [The Summary section](#the-summary-section).

**I moved a note out of the sector folder, or removed its `sector` property.**
The plugin finds a note's sector through its `sector` link, and lists a sector's notes by looking inside its folder. A note outside the folder, or without the link, drops off the maps and out of the commands. Move it back, or restore the link, to bring it back.

**I deleted an orbit, system, moon or station note.**
The plugin tidies up after it:

- **An orbit:** its world map file goes to the trash, its system's `orbit_count` is lowered, and the system, subsector and sector maps are redrawn without it.
- **A system:** its system map goes to the trash and the subsector and sector maps are redrawn. If it had orbit notes, the plugin asks whether to delete them, with their moons and stations and their world maps, too. Notes you keep no longer appear on any map, because they have no system.
- **A planet with moons or stations:** as for an orbit, and the plugin asks whether to delete its moons and stations too. Folders left empty go as well.
- **A moon:** its world map goes to the trash and its planet's `moon_count` is lowered. A station needs no tidying.
- **The whole sector folder:** nothing is tidied up; everything goes with the folder.

Files go to the trash following Obsidian's setting for deleted files (**Settings → Files and links → Deleted files**), so you can restore them from there. Restoring a note doesn't restore its map or orbit count: run **Generate map** on it, and the next Add orbit or edit puts the count right. Subsector and sector notes are part of the sector's structure: don't delete them on their own.

**A map image in an open note didn't update.**
The plugin refreshes open map images after it writes a map. If one still looks stale, close and reopen the note.

**I edited notes outside Obsidian (in another editor, or by syncing from another device).**
The plugin reacts to changes while Obsidian is open. A change made while Obsidian was closed may not be picked up until the note changes again. Opening Edit orbit and saving brings an orbit up to date.

**Two sectors share a maps folder.**
Map file names start with the sector name (`Alpha world 1303-3.svg`), so they never clash.

## Settings

| Setting | Default | What it does |
|---|---|---|
| Sectors folder | `Sectors` | Holds one folder per sector. |
| Maps folder | empty: each sector's own `Maps` folder | Set a folder, such as `Assets/Maps`, to keep every sector's maps together. |
| Bases folder | empty: inside each sector | Set a folder to keep every sector's `.base` file together. |
| Import folder | empty: the whole vault | The folder whose JSON files Import sector JSON lists first. |

**Changing the Maps folder** offers to move every sector's existing map files to the new folder; the change applies when you leave the field. Map embeds and `map` properties follow the files. A file is left where it was if the new folder already holds one of the same name, and you get a list of those. A sector's own `Maps` folder that ends up empty goes to the trash. If you choose **Don't move**, new maps are drawn in the new folder while your notes still show the old files, and Regenerate map won't find world maps in the old folder.

**Changing the Sectors folder** doesn't move existing sectors. Importing into a sector that is still in the old folder creates a new sector instead of filling gaps in the old one.

## License

MIT. See [LICENSE](LICENSE).

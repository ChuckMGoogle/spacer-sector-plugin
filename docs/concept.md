# Spacer Map Converter

> **Update (2026-12-10):** this is now being built as an Obsidian plugin that can also generate sectors. Generator JSON can be imported (one way), the vault is the source of truth, and sectors use a type-based folder layout rather than nested folders. See [implementation-plan.md](implementation-plan.md).

## Overview

This application takes the output from the LonerRPG Spacer Sector Generator as its input and creates a file structure to represent the sector in a hierarchical manner.

The top-level of the folder structure is a folder with the name of the sector. This level contains a Markdown file with the name of the sector and an SVG image representing the sector.

This level also contains 16 folders that are named for the subsectors in the sector.

Each subsector folder contains a Markdown file of the same name, and an SVG image of the subsector. If the subsector has not been named, then a placeholder name (Subsector A - Subsector P) shall be used as the name of the Markdown file and the SVG image.

Each subsector level contains folders of the locations that are identified as having a star system. If the star system has not been named, then a placeholder name consisting of the location.

Each star system folder shall contain a Markdown file and an SVG image to depict the system based on its orbits. These files shall use the star system name if available or the location if not as the base filename. The star system folder will also have a collection of folders for each orbit. The naming practice shall be "Orbit n - Planet name" with the planet name being used if available and not displayed otherwise (resulting in a label of 'Orbit n').

Each planet folder shall contain a Markdown file with the planet name (if known or the Orbit if not) and an SVG file that is randomly generated representing the terrestrial geography along the same lines as that of the Traveller RPG, e.g., an unfolded icosahedral projection with a hexagonal overlay (see [Example](Assets/Sample-World-Map.jpg)). The map should include a legend that describes the terrain types as depicted. This is not intended to be a highly detailed planetary formation simulation but rather a plausible layout for the planet. Asteroid belts and gas giants will likely prove to be exceptions although moons may require some level of mapping if the player so desires (offer as an option). Also note that the example provided above likely has some data that is not available, specifically the UPP, an 8-digit field that is Traveller-specific. We will need to handle defining the hexagon scale in kilometers based on the actual world size.

There must be a mechanism in place to prevent the player from accidentally overwriting sector data. This is vital due to the need to allow players to manually edit the Markdown files and to prevent a constantly fluctuating series of maps.
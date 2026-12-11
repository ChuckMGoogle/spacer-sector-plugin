(() => {
  'use strict';

  const dimensions = Object.freeze({ sectorColumns: 4, sectorRows: 4, columns: 8, rows: 10 });
  const locationsPerSubsector = dimensions.columns * dimensions.rows;
  const defaultOccupancyThreshold = 6;

  const starTable = [
    ['Red Dwarf', ['Dim', 'Cool', 'Long-Lived'], 'red'],
    ['Yellow Star', ['Stable', 'Moderate Heat'], 'yellow'],
    ['Blue Giant', ['Hot', 'Bright', 'Short-Lived'], 'blue'],
    ['Binary System', ['Complex', 'High Gravitational Pull'], 'binary'],
    ['Neutron Star', ['Dense', 'Hazardous Radiation'], 'neutron'],
    ['Black Hole (system edge)', ['Invisible', 'High Gravity'], 'black'],
  ];
  const rocky = ['Rocky Planet', ['Resource-Rich', 'Dense Atmosphere'], 'rocky'];
  const orbitTable = [
    rocky, rocky,
    ['Gas Giant', ['Massive', 'Host to Moons'], 'gas'],
    ['Habitable Planet', ['Fertile', 'Alien Ecosystem'], 'habitable'],
    ['Asteroid Belt', ['Hazardous', 'Rich in Minerals'], 'belt'],
    ['Derelict Space Station/Artifact', ['Ancient', 'Mysterious'], 'derelict'],
  ];
  const planetTypes = [
    ['Terrestrial', 'Earth-like world with diverse ecosystems.'],
    ['Oceanic', 'Vast oceans dominate the surface, with scattered islands or submerged cities.'],
    ['Arid', 'Dry deserts and rocky terrain; limited water and vegetation.'],
    ['Frozen', 'Covered in ice and snow; possible sub-surface oceans or geothermal activity.'],
    ['Jungle', 'Dense forests and extreme biodiversity; often dangerous for outsiders.'],
    ['Exotic', 'Alien landscapes with unique atmospheric or geological features.'],
  ];
  const civilizations = [
    ['Pre-Industrial', ['Primitive', 'Resourceful']],
    ['Early Industrial', ['Mechanized', 'Rapidly Expanding']],
    ['Spacefaring', ['Efficient', 'Connected']],
    ['Advanced Spacefaring', ['Innovative', 'Symbiotic with Technology']],
    ['Post-Civilization', ['Collapsed', 'Scattered Survivors']],
    ['Alien Civilization', ['Mysterious', 'Culturally Complex']],
  ];
  const planetFeatures = [
    ['Massive Mountain Ranges', ['Hazardous', 'Rich in Minerals']],
    ['Extensive Cave Networks', ['Hidden', 'Mysterious']],
    ['Vibrant Alien Flora', ['Fertile', 'Potentially Dangerous']],
    ['Abundant Water Sources', ['Fertile', 'Promotes Biodiversity']],
    ['Harsh Weather Conditions', ['Dangerous', 'Difficult to Navigate']],
    ['Floating Cities or Habitats', ['Advanced', 'Limited Access']],
  ];
  const events = [
    'Hostile Faction Presence', 'Dangerous Radiation Storm', 'Alien Ruins',
    'Trade Hub or Spaceport', 'Civil War or Conflict Zone', 'Rare Resource Cluster',
  ];

  const die = random => Math.floor(random() * 6) + 1;

  function rollEntry(table, random) {
    const roll = die(random);
    const [name, tags, kind] = table[roll - 1];
    return { name, tags, kind, roll };
  }

  function generateSystem(random = Math.random) {
    const star = rollEntry(starTable, random);
    const orbitDice = [die(random), die(random)];
    const orbits = Array.from({ length: orbitDice[0] + orbitDice[1] }, (_, index) => {
      const orbit = { number: index + 1, ...rollEntry(orbitTable, random) };
      if (orbit.kind === 'habitable') {
        const roll = die(random);
        const [name, description] = planetTypes[roll - 1];
        orbit.planet = {
          name, description, roll,
          civilization: rollEntry(civilizations, random),
          feature: rollEntry(planetFeatures, random),
        };
      }
      return orbit;
    });
    const eventRoll = die(random);
    return { star, orbitDice, orbits, event: { name: events[eventRoll - 1], roll: eventRoll } };
  }

  function generateSector(random = Math.random, threshold = defaultOccupancyThreshold) {
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > 6) {
      throw new RangeError('Occupancy threshold must be an integer from 1 to 6.');
    }
    return Array.from({ length: dimensions.sectorColumns * dimensions.sectorRows }, (_, index) => {
      const id = String.fromCharCode(65 + index);
      const locations = Array.from({ length: locationsPerSubsector }, (_, position) => {
        const systemRoll = die(random);
        const x = position % dimensions.columns + 1;
        const y = Math.floor(position / dimensions.columns) + 1;
        const coordinate = String(x).padStart(2, '0') + String(y).padStart(2, '0');
        const system = systemRoll >= threshold ? generateSystem(random) : undefined;
        return { x, y, coordinate, systemRoll, system };
      });
      return { id, locations };
    });
  }

  function invalidSector() {
    throw new Error('Choose a valid LonerRPG Spacer sector JSON file.');
  }

  function readDie(value) {
    if (!Number.isInteger(value) || value < 1 || value > 6) invalidSector();
    return value;
  }

  function copyText(target, source, property) {
    const value = source[property];
    if (value === undefined) return;
    if (typeof value !== 'string') invalidSector();
    target[property] = value;
  }

  function restoreSystem(source) {
    if (!source?.star || !source.event || !Array.isArray(source.orbitDice)
        || source.orbitDice.length !== 2 || !Array.isArray(source.orbits)) invalidSector();
    const [first, second] = source.orbitDice.map(readDie);
    if (source.orbits.length !== first + second) invalidSector();
    const dice = [readDie(source.star.roll), first, second];
    for (const orbit of source.orbits) {
      dice.push(readDie(orbit?.roll));
      if (orbit.roll === 4) {
        dice.push(readDie(orbit.planet?.roll), readDie(orbit.planet?.civilization?.roll), readDie(orbit.planet?.feature?.roll));
      }
    }
    dice.push(readDie(source.event.roll));

    // Rebuild generated content from its dice so imported text never becomes generated markup.
    const system = generateSystem(() => (dice.shift() - 1) / 6);
    copyText(system, source, 'name');
    system.orbits.forEach((orbit, index) => {
      const savedOrbit = source.orbits[index];
      copyText(orbit, savedOrbit, 'customName');
      if (orbit.customName === undefined && typeof savedOrbit.name === 'string' && savedOrbit.name !== orbit.name) {
        orbit.customName = savedOrbit.name;
      }
      copyText(orbit, savedOrbit, 'notes');
    });
    return system;
  }

  function restoreSectorFile(file) {
    if (file?.format !== 'loner-spacer-sector' || file.version !== 1
        || !Array.isArray(file.sector)
        || file.sector.length !== dimensions.sectorColumns * dimensions.sectorRows) invalidSector();

    const sectorThreshold = file.sectorThreshold === undefined ? undefined : readDie(file.sectorThreshold);
    const sector = file.sector.map((entry, index) => {
      const id = String.fromCharCode(65 + index);
      if (entry?.id !== id || !Array.isArray(entry.locations)
          || entry.locations.length !== locationsPerSubsector) invalidSector();

      const locations = entry.locations.map((source, position) => {
        const x = position % dimensions.columns + 1;
        const y = Math.floor(position / dimensions.columns) + 1;
        const coordinate = String(x).padStart(2, '0') + String(y).padStart(2, '0');
        if (source?.coordinate !== coordinate) invalidSector();
        const systemRoll = source.systemRoll === undefined ? undefined : readDie(source.systemRoll);
        if (sectorThreshold !== undefined
            && (systemRoll === undefined || Boolean(source.system) !== (systemRoll >= sectorThreshold))) invalidSector();
        const system = source.system === undefined ? undefined : restoreSystem(source.system);
        const location = { x, y, coordinate, systemRoll, system };
        copyText(location, source, 'notes');
        return location;
      });
      const subsector = { id, locations };
      copyText(subsector, entry, 'name');
      return subsector;
    });
    return { sector, sectorThreshold };
  }

  function subsectorLabel({ id, name }) {
    const title = name?.trim();
    return title ? `Subsector ${id} · ${title}` : `Subsector ${id}`;
  }

  const generator = { defaultOccupancyThreshold, dimensions, generateSector, generateSystem, restoreSectorFile, subsectorLabel };
  if (typeof module === 'object') {
    module.exports = generator;
  } else {
    globalThis.LonerSpacerGenerator = generator;
  }
})();

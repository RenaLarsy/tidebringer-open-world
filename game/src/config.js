// AURORA POST — world data: 9 districts, 28 landmarks, 30 folk, 36 quests, 18 badges.
// Deliver star-mail across a frozen open world (4800 x 3600) by foot, dog sled,
// iceboat and hot-air balloon, with a companion owl, ice-fishing, 24 caches,
// 12 frost wolves/wisps and the Aurora Warden boss at the shrine.
export const WORLD_W = 4800;
export const WORLD_H = 3600;
export const SAVE_KEY = 'aurora-post-save-v1';
export const TITLE = 'AURORA POST';
export const TAGLINE = '9 districts · 28 landmarks · 36 quests · 30 folk · 18 badges';

// 3x3 district grid, each 1600x1200, distinct palette + prop family.
export const DISTRICTS = [
  { name: 'Pineveil Forest', base: '#dce9dd', deep: '#b9d2bd', accent: '#2e5d4b', prop: 'pine', note: 'Lantern pines and the old mail road' },
  { name: 'Glassmere Lake', base: '#cfe8f2', deep: '#a8d2e8', accent: '#2b6f8e', prop: 'ice', note: 'A frozen lake you can sail across' },
  { name: 'Observatory Hill', base: '#e3e0f0', deep: '#c4bce0', accent: '#4b3f7d', prop: 'rock', note: 'Star charts, telescopes, balloon mooring' },
  { name: 'Reindeer Plains', base: '#eef0dc', deep: '#d8dcb4', accent: '#7a6a35', prop: 'grass', note: 'Herds, fences and wide white grass' },
  { name: 'Posthaven Village', base: '#f2e8d8', deep: '#e0cdaa', accent: '#8e4b2b', prop: 'house', note: 'The Star Post Office and warm windows' },
  { name: 'Steamvale Springs', base: '#d9ece6', deep: '#aed6c8', accent: '#1f7a6d', prop: 'spring', note: 'Hot springs breathing through the snow' },
  { name: 'Crystal Hollow', base: '#e6dcf2', deep: '#c9b3e6', accent: '#6d3fa0', prop: 'crystal', note: 'Amethyst caves humming under the drifts' },
  { name: 'Frostharbor', base: '#d8e6ee', deep: '#aec9da', accent: '#31597a', prop: 'harbor', note: 'Ice-locked ships and the harbour post' },
  { name: 'Aurora Shrine', base: '#dfe6f5', deep: '#b3c2e6', accent: '#274b8f', prop: 'shrine', note: 'Where the sky ribbons touch the snow' },
];
export function districtAt(x, y) {
  const col = Math.min(2, Math.max(0, Math.floor(x / 1600)));
  const row = Math.min(2, Math.max(0, Math.floor(y / 1200)));
  return DISTRICTS[row * 3 + col];
}

// 28 named landmarks: discovery toasts, journal, photo quests, map pins.
export const LANDMARKS = [
  ['Lantern Pine', 420, 380, 'pine'], ['Whispering Hollow', 980, 760, 'pine'],
  ['Old Mail Stone', 1320, 300, 'stone'], ['Glassmere Ice Arch', 2050, 420, 'arch'],
  ['Fishing Village Huts', 2620, 820, 'hut'], ['Mirror Crack', 2380, 300, 'ice'],
  ['Grand Observatory', 3980, 360, 'dome'], ['Balloon Mooring', 3560, 700, 'balloon'],
  ['Comet Telescope', 4400, 820, 'scope'], ['Reindeer Gate', 620, 1520, 'gate'],
  ['Herdwatch Tower', 1180, 1980, 'tower'], ['Golden Grass Circle', 420, 2280, 'circle'],
  ['Star Post Office', 2400, 1780, 'post'], ['Posthaven Market', 2760, 2050, 'market'],
  ['Cocoa Bakery', 2080, 2080, 'bakery'], ['Village Clocktower', 2400, 1420, 'clock'],
  ['Steamvale Baths', 3920, 1620, 'spring'], ['Geyser Steps', 4380, 2050, 'geyser'],
  ['Mineral Pools', 3560, 2260, 'pool'], ['Crystal Cave Mouth', 640, 2880, 'cave'],
  ['Amethyst Choir', 1180, 3220, 'crystal'], ['Frozen Waterfall', 1320, 2620, 'falls'],
  ['Frostharbor Lighthouse', 1980, 3180, 'lighthouse'], ['Ice-Locked Fleet', 2620, 3320, 'ship'],
  ['Harbour Post Station', 2400, 2920, 'post'], ['Aurora Shrine Gate', 3980, 2920, 'gate'],
  ['Warden’s Circle', 4240, 3220, 'circle'], ['Sky Ribbon Cairn', 3560, 3320, 'cairn'],
].map(([name, x, y, kind], i) => ({ id: i, name, x, y, kind }));

// 5 post stations: fast-travel once discovered (open map near one, click another).
export const STATIONS = [
  { name: 'Posthaven Station', x: 2400, y: 1860 }, { name: 'Glassmere Station', x: 2620, y: 900 },
  { name: 'Observatory Station', x: 3980, y: 470 }, { name: 'Harbour Station', x: 2400, y: 2920 },
  { name: 'Shrine Station', x: 3980, y: 3000 },
];

// 5 aurora beacons to light on the main chain.
export const BEACONS = [
  { name: 'Pineveil Beacon', x: 760, y: 560 }, { name: 'Glassmere Beacon', x: 2240, y: 620 },
  { name: 'Plains Beacon', x: 820, y: 1820 }, { name: 'Steamvale Beacon', x: 4080, y: 1880 },
  { name: 'Crystal Beacon', x: 920, y: 3060 },
];

// 30 named folk with roles + dialogue. Positions anchor to landmarks/village.
const FOLK_RAW = [
  ['Postmaster Wren', 'Star Postmaster', 2400, 1840, '#c0392b', 'Seven star-letters, courier. The sky is counting on you.'],
  ['Mabel Cocoa', 'Bakery keeper', 2080, 2140, '#e67e22', 'Hot cocoa fixes cold fingers and colder moods.'],
  ['Tomas Clock', 'Clocktower keeper', 2460, 1480, '#7d5ba6', 'The aurora keeps better time than I do.'],
  ['Ines Market', 'Market trader', 2760, 2110, '#1f7a6d', 'Stamps, mittens, maps — fair prices, warm gossip.'],
  ['Old Bram', 'Pineveil ranger', 460, 440, '#2e5d4b', 'Follow the lantern pines when the snow lies.'],
  ['Sella Fisher', 'Ice-fisher', 2620, 880, '#2b6f8e', 'The glassmere sings before a fish bites.'],
  ['Piotr Sailmaker', 'Iceboat builder', 2520, 760, '#31597a', 'A good sail beats a strong leg on ice.'],
  ['Dr. Nova Lind', 'Astronomer', 3980, 430, '#4b3f7d', 'Tonight the ribbons will write whole sentences.'],
  ['Captain Gale', 'Balloon pilot', 3560, 760, '#b3541e', 'Slow is fine. The sky shows you everything.'],
  ['Yuki Herder', 'Reindeer herder', 640, 1580, '#7a6a35', 'The herd knows every warm hollow.'],
  ['Fenna Fence', 'Plains farmer', 1180, 2040, '#8a7a2b', 'Golden grass under snow — that is our harvest.'],
  ['Mira Steam', 'Spring keeper', 3920, 1680, '#1f7a6d', 'Mind the geyser steps, courier. They breathe.'],
  ['Otto Mineral', 'Pool chemist', 3560, 2320, '#2b8a7a', 'These pools cure everything except impatience.'],
  ['Vesper Crystal', 'Cave singer', 660, 2940, '#6d3fa0', 'The amethyst choir hums in B-flat.'],
  ['Rune Miner', 'Crystal miner', 1180, 3280, '#5b3a8e', 'Careful: pretty crystals, slippery floors.'],
  ['Harbor Master Ilya', 'Harbour master', 2400, 2980, '#31597a', 'Ice-locked, not idle. We mend, we wait, we sing.'],
  ['Lena Lighthouse', 'Lighthouse keeper', 1980, 3240, '#c98a1b', 'My lamp is a small, stubborn star.'],
  ['Shrine Keeper Aila', 'Shrine keeper', 3980, 2980, '#274b8f', 'The Warden tests couriers who carry light.'],
  ['Pip the Runner', 'Junior courier', 2320, 1960, '#d35450', 'I delivered a letter to myself once. Fastest ever.'],
  ['Grandma Sol', 'Storyteller', 2560, 1960, '#a0522d', 'Sit. The snow is only weather; stories are shelter.'],
  ['Koda Sledwright', 'Sled builder', 2240, 1700, '#6e4a2f', 'Good runners sing on snow. Bad ones argue.'],
  ['Nils Skater', 'Lake skater', 2200, 500, '#3a7ca5', 'Mirror Crack is the fastest road in winter.'],
  ['Anya Telescope', 'Optics apprentice', 4400, 880, '#5b4a9e', 'I polished the comet lens with my sleeve. Shh.'],
  ['Boris Bathhouse', 'Bath attendant', 4020, 1560, '#2b8a7a', 'Steam first, worries later. House rule.'],
  ['Tilda Herbalist', 'Herbalist', 980, 820, '#3f7a3a', 'Pine tea, juniper salve, courage by the cup.'],
  ['Marco Parcel', 'Parcel sorter', 2480, 1760, '#b3541e', 'Every parcel is a promise with string on it.'],
  ['Sanna Sailor', 'Fleet captain', 2620, 3380, '#274b6d', 'When the ice breaks, we race the gulls home.'],
  ['Elif Cartographer', 'Map maker', 2840, 1880, '#7d5ba6', 'Your route line is my favourite drawing.'],
  ['Hugo Lantern', 'Lamp lighter', 2160, 1560, '#c98a1b', 'A lit lamp is a letter to the dark.'],
  ['Willa Owlkeeper', 'Owl keeper', 2680, 1640, '#5d4a7a', 'Your owl sees caches the snow tries to hide.'],
];
export const FOLK = FOLK_RAW.map(([name, role, x, y, color, line], i) =>
  ({ id: i, name, role, x, y, color, line }));

// 7 star-letter recipients (folk indices) across the districts.
export const LETTER_TO = [4, 5, 7, 9, 11, 13, 17];

// 36 quests: 13 main (7 letters + 5 beacons + Warden) + 23 named errands.
const ERRAND_KINDS = ['deliver', 'gather', 'fish', 'photo', 'wolves', 'escort'];
const ERRAND_TITLES = [
  'Parcel for the Lighthouse', 'Crystals for the Observatory', 'Three Fish for Supper',
  'Photograph the Ice Arch', 'Wolves at the Fence', 'Escort Pip Home',
  'Mittens for the Herder', 'Amethyst for the Choir', 'Fish for the Market',
  'Photograph the Clocktower', 'Wisps over the Pools', 'Escort Grandma Sol',
  'Cocoa for the Ranger', 'Pine Resin Gathering', 'Fish for the Fleet',
  'Photograph the Waterfall', 'Wolves on the Mail Road', 'Escort the Map Maker',
  'Lamp Oil Delivery', 'Golden Grass Bundles', 'Fish for the Bathhouse',
  'Photograph the Shrine Gate', 'Wisps at the Cairn',
];
export const QUESTS = [];
LETTER_TO.forEach((folkId, i) => QUESTS.push({
  id: QUESTS.length, kind: 'letter', main: true, folk: folkId,
  title: `Star-Letter ${i + 1}: ${FOLK[folkId].name}`,
  desc: `Deliver a sealed star-letter to ${FOLK[folkId].name} in ${districtAt(FOLK[folkId].x, FOLK[folkId].y).name}.`,
  reward: 30, stamps: 2,
}));
BEACONS.forEach((b) => QUESTS.push({
  id: QUESTS.length, kind: 'beacon', main: true, x: b.x, y: b.y,
  title: `Light the ${b.name}`, desc: `Reach the ${b.name} and press E to wake its aurora flame.`,
  reward: 40, stamps: 2,
}));
QUESTS.push({
  id: QUESTS.length, kind: 'boss', main: true, x: 4240, y: 3220,
  title: 'Face the Aurora Warden',
  desc: 'At Warden’s Circle, survive the Warden’s phases and flare it down (F).',
  reward: 150, stamps: 5,
});
ERRAND_TITLES.forEach((title, i) => {
  const kind = ERRAND_KINDS[i % ERRAND_KINDS.length];
  const giver = FOLK[(i * 7 + 3) % 30];
  const targetFolk = FOLK[(i * 11 + 8) % 30];
  const landmark = LANDMARKS[(i * 5 + 3) % 28];
  QUESTS.push({
    id: QUESTS.length, kind, main: false, giver: giver.id, folk: targetFolk.id,
    landmark: landmark.id, x: landmark.x, y: landmark.y,
    need: kind === 'gather' || kind === 'fish' ? 3 : kind === 'wolves' ? 2 : 1,
    title, reward: 25 + (i % 5) * 10, stamps: 1,
    desc: {
      deliver: `${giver.name} asks you to carry a parcel to ${targetFolk.name}.`,
      gather: `${giver.name} needs 3 crystals gathered from Crystal Hollow.`,
      fish: `${giver.name} wants 3 fish from the ice holes (E at a hole).`,
      photo: `${giver.name} wants a photograph of ${landmark.name} — stand close.`,
      wolves: `${giver.name} begs you to drive off 2 frost wolves/wisps (F flare).`,
      escort: `Walk ${giver.name} safely to ${landmark.name}. Stay close!`,
    }[kind],
  });
});

// 18 badges / achievements, checked against live stats.
export const BADGES = [
  ['First Delivery', 'Deliver a star-letter'], ['Seven Seals', 'Deliver all 7 star-letters'],
  ['Beacon Lighter', 'Light an aurora beacon'], ['Sky Lit', 'Light all 5 beacons'],
  ['Warden’s Friend', 'Defeat the Aurora Warden'], ['Landmark Scout', 'Discover 7 landmarks'],
  ['Cartographer', 'Discover 18 landmarks'], ['Whole Sky Map', 'Discover all 28 landmarks'],
  ['Errand Runner', 'Finish 5 errands'], ['Post Legend', 'Finish all 36 quests'],
  ['Cache Finder', 'Open 6 hidden caches'], ['Treasure Owl', 'Open all 24 caches'],
  ['Ice Fisher', 'Catch 5 fish'], ['Wolf Scarer', 'Drive off 6 wolves/wisps'],
  ['Sled Dog Friend', 'Travel 3000u by sled'], ['Ice Sailor', 'Travel 3000u by iceboat'],
  ['Balloonist', 'Travel 3000u by balloon'], ['Night Courier', 'Play through a full aurora night'],
].map(([name, desc], i) => ({ id: i, name, desc }));

// Shop upgrades (coins): real speed / capacity / flare effects.
export const UPGRADES = [
  { id: 'boots', name: 'Felt Boots', cost: 60, desc: '+25% on foot' },
  { id: 'runners', name: 'Waxed Runners', cost: 90, desc: '+30% sled & iceboat' },
  { id: 'lantern', name: 'Star Lantern', cost: 80, desc: 'Flare hits harder, wider' },
  { id: 'satchel', name: 'Big Satchel', cost: 50, desc: 'Caches pay double coins' },
];

// 3 vehicles: terrain strengths differ; balloon crosses everything + reveals map.
export const VEHICLES = [
  { id: 'sled', name: 'Dog Sled', key: '1', x: 2280, y: 1900, color: '#a0522d', desc: 'Fast on snow' },
  { id: 'iceboat', name: 'Iceboat', key: '2', x: 2460, y: 700, color: '#2b6f8e', desc: 'Fast on ice' },
  { id: 'balloon', name: 'Hot-Air Balloon', key: '3', x: 3480, y: 780, color: '#c0392b', desc: 'Crosses all, reveals map' },
];
export const COUNTS = { districts: 9, landmarks: 28, quests: 36, folk: 30, badges: 18, caches: 24, wolves: 12, beacons: 5, letters: 7, vehicles: 3, stations: 5 };

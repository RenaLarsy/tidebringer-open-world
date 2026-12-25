// quests.js — the seven-quest chain that teaches the tide, then asks you to master it.
// Each quest is data: who gives it, what they say, where the route line points, and
// the check that completes it. main.js runs the state machine over this table.

export const QUESTS = [
  {
    id: 'q1', giver: 'maren', title: 'The Sea Obeys',
    say: [
      'Maren: "You hear it too, then. The sea is listening to you, Tidebringer."',
      'Maren: "Hold E to raise the tide, Q to lower it. Flood the harbour steps, then drain them dry."',
    ],
    objective: 'Raise the tide past +12, then lower it below 0  (E / Q)',
    target: [585, 1245], reward: 2,
    check: (g) => g.flags.raisedHigh && g.flags.loweredLow,
  },
  {
    id: 'q2', giver: 'tobin', title: 'Walk the Sunken Road',
    say: [
      'Tobin: "At low tide the old king\'s road surfaces, all the way to the Crown."',
      'Tobin: "Drop the sea below +2 and walk the stones to the Whalebone Arch. Mind the storm bell."',
    ],
    objective: 'At low tide, walk the Sunken Road to the Whalebone Arch',
    target: [1050, 1210], reward: 3,
    check: (g) => g.discovered.has('arch'),
  },
  {
    id: 'q3', giver: 'sella', title: 'Pearls of the Marsh',
    say: [
      'Sella: "Tide pearls wash up where the water has been. The marsh keeps five of them."',
      'Sella: "Bring me a satchel of 5 pearls and the marsh will call you friend."',
    ],
    objective: 'Collect 5 tide pearls anywhere on the coast',
    target: [1035, 1295], reward: 3,
    check: (g) => g.pearls >= 5,
  },
  {
    id: 'q4', giver: 'orun', title: 'Sail Over the Reef',
    say: [
      'Orun: "The Reef Gate only opens to a high sea. A boat needs +12 of tide to cross."',
      'Orun: "Board your boat with F, raise the water, and sail through the Reef Gate."',
    ],
    objective: 'Sail your boat through the Reef Gate at high tide',
    target: [1750, 900], reward: 4,
    check: (g) => g.discovered.has('gate') && g.flags.sailedGate,
  },
  {
    id: 'q5', giver: 'pyke', title: 'Emberpeak Ascent',
    say: [
      'Pyke: "Storms roll in off Emberpeak every few minutes. The crater shrine calms them."',
      'Pyke: "Climb to the Emberpeak Crater and light the beacon. Watch your stamina on the slope."',
    ],
    objective: 'Climb on foot to the Emberpeak Crater beacon',
    target: [1985, 1245], reward: 4,
    check: (g) => g.discovered.has('volcano'),
  },
  {
    id: 'q6', giver: 'wren', title: 'Sixteen Names',
    say: [
      'Wren: "Every landmark on this coast has a name, and names are a kind of map."',
      'Wren: "Discover 10 of the 16 landmarks. Press M — your map remembers what you find, and gold landmarks are fast-travel points."',
    ],
    objective: 'Discover 10 of the 16 landmarks (M map · click gold = fast-travel)',
    target: [2010, 560], reward: 5,
    check: (g) => g.discovered.size >= 10,
  },
  {
    id: 'q7', giver: 'orun', title: 'Ring the Great Tide Bell',
    say: [
      'Orun: "The bell was cast to be rung by a hand the sea obeys. That is you."',
      'Orun: "Stand at the Great Tide Bell, raise the tide to its crest, and ring it. End the drowning years."',
    ],
    objective: 'At the Great Tide Bell, raise the tide to +15 or more',
    target: [1505, 1055], reward: 8,
    check: (g) => Math.hypot(g.player.x - 1505, g.player.y - 1055) < 90 && g.tide >= 15,
  },
];

export function questById(id) { return QUESTS.find((q) => q.id === id); }

// Dialogue lines for talking to someone who is not your current quest giver.
export const SMALL_TALK = {
  maren: 'Maren: "Q lowers, E raises. The coast is a door, and you are the key."',
  tobin: 'Tobin: "Boat\'s yours. F to board, F to step ashore. She floats where you can\'t walk."',
  sella: 'Sella: "Pearls glow where the tide has been. Thirty of them, if you\'re counting."',
  orun: 'Orun: "Sixteen landmarks, six regions, one bell. That is the whole of it."',
  pyke: 'Pyke: "When the storm bell rings, get off the water or find a roof."',
  wren: 'Wren: "Click anywhere to set a route. The dashed line never lies."',
};

// 8 villager errands: side tasks beside the 7-quest chain (15 tasks in all).
// Talk to the villager (T) to take one; the tracker and route line point at it,
// and talking to them again once the check passes collects the pearl reward.
// One errand at a time, so the route always means one clear thing.
export const ERRANDS = [
  {
    id: 'e-bex', giver: 'bex', title: "Bex's Warm Rolls",
    say: 'Bex: "Tobin at the harbour never eats. Take him these rolls — he is down by the boats."',
    objective: 'Errand: carry Bex\'s rolls to Tobin at Lowtide Harbour',
    target: [575, 1225], reward: 2,
    check: (g) => Math.hypot(g.player.x - 575, g.player.y - 1225) < 110,
  },
  {
    id: 'e-tam', giver: 'tam', title: "Tam's Lost Net",
    say: 'Tam: "My best net snagged on the Wreck of the Gullwing. Fetch it and the pearls are yours."',
    objective: 'Errand: fetch Tam\'s net from the Wreck of the Gullwing',
    target: [1180, 700], reward: 3,
    check: (g) => g.discovered.has('wreck'),
  },
  {
    id: 'e-ilsa', giver: 'ilsa', title: "Ilsa's Lanterns",
    say: 'Ilsa: "Night is coming and the coast needs its lights. Stand by my lighthouse after dusk so I can see it lit."',
    objective: 'Errand: be at Brine Light Lighthouse after dusk (day/night cycle)',
    target: [300, 1010], reward: 3,
    check: (g) => g.dayPhase > 0.58 && Math.hypot(g.player.x - 300, g.player.y - 1010) < 170,
  },
  {
    id: 'e-roo', giver: 'roo', title: "Roo's Shiny Shards",
    say: 'Roo: "The tide-wisps drop shiny shards when you whack them with your lantern. J! Bring me two!"',
    objective: 'Errand: disperse tide-wisps with J and collect 2 tide shards',
    target: [1050, 1210], reward: 3,
    check: (g) => g.shards >= 2,
  },
  {
    id: 'e-fen', giver: 'fen', title: "Fen's Deep Catch",
    say: 'Fen: "Eels bite when the sea is high over the marsh. Raise the tide past +10 and I will share the catch."',
    objective: 'Errand: raise the tide past +10 over Gullmarsh (E)',
    target: [1050, 1320], reward: 2,
    check: (g) => g.tide >= 10,
  },
  {
    id: 'e-alta', giver: 'alta', title: "Alta's Rubbing",
    say: 'Alta: "The Frostfall stones keep the old tide tables. Go read them for me — north, past Pinewatch."',
    objective: 'Errand: read the Frostfall Standing Stones for Alta',
    target: [1440, 385], reward: 4,
    check: (g) => g.discovered.has('frostfall'),
  },
  {
    id: 'e-jor', giver: 'jor', title: "Jor's Bell Metal",
    say: 'Jor: "Good bell metal sleeps under the Reef Gate. Sail through it at high tide and mark the spot."',
    objective: 'Errand: sail through the Reef Gate at high tide for Jor',
    target: [1750, 900], reward: 4,
    check: (g) => g.flags.sailedGate,
  },
  {
    id: 'e-mira', giver: 'mira', title: "Mira's Flour Run",
    say: 'Mira: "Saltmane the pony loves a run. Ride her (H at the stable) and bring my flour to Brinemarket Square."',
    objective: 'Errand: ride Saltmane the pony (H) to Brinemarket Square',
    target: [450, 1160], reward: 3,
    check: (g) => g.riding && Math.hypot(g.player.x - 450, g.player.y - 1160) < 130,
  },
];

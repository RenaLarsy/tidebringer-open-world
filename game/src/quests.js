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
    id: 'q6', giver: 'wren', title: 'Fourteen Names',
    say: [
      'Wren: "Every landmark on this coast has a name, and names are a kind of map."',
      'Wren: "Discover 10 of the 14 landmarks. Press M — your map remembers what you find."',
    ],
    objective: 'Discover 10 of the 14 landmarks (M opens the map)',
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
  orun: 'Orun: "Fourteen landmarks, six regions, one bell. That is the whole of it."',
  pyke: 'Pyke: "When the storm bell rings, get off the water or find a roof."',
  wren: 'Wren: "Click anywhere to set a route. The dashed line never lies."',
};

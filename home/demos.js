// The demos on this site, grouped by category. The hall and the list below it both read from here.
// `quad` places a wing in the hall: 0 back-left, 1 back-right, 2 front-left, 3 front-right.
export const WINGS = [
  { id: 'retail', name: 'Retail & Science', blurb: 'Products and molecules you can look around.', quad: 0, floor: ['#5a4a3a', '#524334'], accent: '#ffc27a', demos: [
    { id: 'window', name: 'Store Window', tagline: 'Products behind the glass, in 2D or 3D.', desc: 'A store window with real depth: products behind the glass, on a display that switches between 2D and 3D.', url: 'window/', chatter: ['Look at that stitching', 'Walk past, the bag turns', 'Flip it to 2D and back', 'That glass bottle glints'] },
    { id: 'molecule', name: 'Two Medicines, One Protein', tagline: 'See where two drugs bind.', desc: 'Look inside a real protein structure and see where two drugs bind.', url: 'molecule/', chatter: ['There are two pockets!', 'The second one fits behind', 'Look inside the surface', 'That is the real structure'] },
  ] },
  { id: 'sports', name: 'Sports', blurb: 'The game from the best seat.', quad: 1, floor: ['#7d4a26', '#734321'], accent: '#ff9a4d', demos: [
    { id: 'court', name: 'Courtside', tagline: 'Recorded movement and live simulated shots.', desc: 'A regulation half court with recorded player movement and live simulated shots.', url: 'court/', chatter: ['Nothing but net', 'Press space to shoot', 'Watch the arc come at you', 'From way downtown!'] },
  ] },
  { id: 'travel', name: 'Air Travel', blurb: 'Choosing a seat, and enjoying it.', quad: 2, floor: ['#2f4668', '#2a3f5e'], accent: '#7ab8ff', demos: [
    { id: 'air', name: 'Airline Cabin', tagline: 'Choose a seat by looking around the cabin.', desc: 'Choose a seat by looking around the cabin and comparing the legroom.', url: 'air/', chatter: ['Window seat, please', 'More legroom in this row', 'You can see down the aisle', 'Boarding group A'] },
    { id: 'suite', name: 'Seat Display', tagline: 'Film, flight map, game, dining and the suite.', desc: 'A first class screen: 3D film, flight map, a game, dining and the seat itself.', url: 'suite/', chatter: ['The film is in real 3D', 'We are over the Atlantic', 'Dinner looks good', 'One more game'] },
  ] },
  { id: 'cars', name: 'Automotive', blurb: 'Driving information with depth.', quad: 3, floor: ['#4a2a32', '#42252d'], accent: '#ff7a7a', demos: [
    { id: 'drive', name: 'In-Car Display', tagline: 'Driving view, city map and arrows on the road.', desc: 'What the car sees, a city map, and arrows on the road.', url: 'drive/', chatter: ['Turn right at the arrow', 'It sees the cyclist', 'The city map pops up', 'Try it in red'] },
  ] },
];
export const LOBBY_CHATTER = ['Welcome to CES', 'Which room first?', 'The Leia panel is warmed up', 'No glasses needed', 'Open it in the DisplayXR Browser'];

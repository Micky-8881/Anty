// What each silhouette of the map is called: [one, many, in the bar under the map].
export const UNITS = {
  stealth: ['Caza furtivo', 'Cazas furtivos', 'Furtivo'],
  sixth: ['Caza de 6.ª generación', 'Cazas de 6.ª generación', '6.ª generación'],
  seventh: ['Caza de 7.ª generación', 'Cazas de 7.ª generación', '7.ª generación'],
  eighth: ['Caza de 8.ª generación', 'Cazas de 8.ª generación', '8.ª generación'],
  heavy: ['Caza pesado', 'Cazas pesados', 'Caza pesado'],
  light: ['Caza ligero', 'Cazas ligeros', 'Caza ligero'],
  delta: ['Caza de ala delta', 'Cazas de ala delta', 'Ala delta'],
  attack: ['Avión de ataque', 'Aviones de ataque', 'De ataque'],
  bomber: ['Bombardero', 'Bombarderos', 'Bombardero'],
  wing: ['Bombardero furtivo', 'Bombarderos furtivos', 'Bombardero furtivo'],
  radar: ['Avión radar', 'Aviones radar', 'Radar'],
  tanker: ['Avión cisterna', 'Aviones cisterna', 'Cisterna'],
  drone: ['Dron armado', 'Drones armados', 'Dron'],
  heli: ['Helicóptero de ataque', 'Helicópteros de ataque', 'Helicóptero'],
  carrier: ['Portaaviones', 'Portaaviones', 'Portaaviones'],
  destroyer: ['Crucero o destructor', 'Cruceros y destructores', 'Destructor'],
  frigate: ['Fragata o corbeta', 'Fragatas y corbetas', 'Fragata'],
  amphib: ['Buque de asalto anfibio', 'Buques de asalto anfibio', 'Anfibio'],
  sub: ['Submarino de ataque', 'Submarinos de ataque', 'Submarino'],
  missileSub: ['Submarino con misiles nucleares', 'Submarinos con misiles nucleares', 'Con misiles nucleares'],
  cargo: ['Transporte de tropas', 'Transportes de tropas', 'Transporte'],
  tank: ['Tropas con tanques', 'Tropas con tanques', 'Tanques'],
  truck: ['Tropas', 'Tropas', 'Tropas'],
};
// The ones that tell most of a force first: under the map there is not room for all.
export const TELLING = ['eighth', 'seventh', 'sixth', 'stealth', 'carrier', 'sub', 'bomber', 'tank', 'destroyer', 'heavy', 'light', 'drone', 'radar'];
export const BRANCHES = { chief: 'Cuartel general', air: 'Mando aéreo', sea: 'Mando naval', land: 'Mando de tierra' };

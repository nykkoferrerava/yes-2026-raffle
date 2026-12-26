// Made-up names for the tests only, all different up to 50 in each Purok. The website has no way to add them: typed names are the only names.
const F = 'Adelaida Alvin Amelia Andres Annabelle Armando Bernadette Carlito Catherine Danilo Edgardo Eleanor Erlinda Fernando Florence Gerardo Herminia Isagani Janelle Josefina Kenneth Lilibeth Lourdes Marivic Norberto Rosalinda'.split(' ');
const L = 'Abad,Alcantara,Baltazar,Bautista,Cabrera,Castillo,Dela Cruz,Dela Rosa,Del Mundo,Dimaculangan,Enriquez,Evangelista,Fajardo,Gatchalian,Gonzales,Hilario,Javier,Lacsamana,Magbanua,Malabanan,Natividad,Nuñez,Panganiban,Quintos,Villanueva'.split(',');
const id = () => 'test' + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
export const madeUp = (per = 10) => Array.from({ length: 13 * per }, (_, i) => ({ id: id(), name: `${F[i % 26]} ${L[(i % 26 + Math.floor(i / 26)) % 25]}`, purok: 'P' + (1 + Math.floor(i / per)), group: ['BUK', 'KAD', 'BIN', 'PNK'][i % 4], by: 'Test', u: '', at: Date.now() + i }));
// In a browser: straight into the page's own store, the way a typed name goes in. An Admin has to be signed in.
export const addNames = (p, per) => p.evaluate(async list => (await import('/js/store.js')).change(S => { S.people.push(...list); }, 'Test names'), madeUp(per));
export const takeNames = p => p.evaluate(async () => (await import('/js/store.js')).change(S => { S.people = S.people.filter(p => !p.id.startsWith('test')); }, 'Test names out'));

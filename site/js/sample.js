// Made-up names for a rehearsal. Each one is marked as practice, so they can all be taken out again at once.
import { PUROKS, GROUPS, pickIndex } from './rules.js';
import { uid } from './base.js';
const F = 'Adelaida Alma Alvin Amelia Analyn Andres Angelito Annabelle Antonio Arlene Armando Aurora Benigno Bernadette Camille Carlito Catherine Cesar Clarissa Conrado Corazon Cristina Daisy Danilo Dante Delia Dexter Edgardo Eduardo Eleanor Elmer Elvira Erlinda Ernesto Estrella Evangeline Felicidad Fernando Florence Francis Gemma Gerardo Gina Gregorio Harold Helen Henry Herminia Ian Irene Isagani Jaime Janelle Jerome Jessa Joel Josefina Julius Kaye Kenneth Leonora Lilibeth Lito Lourdes Luzviminda Manuel Marilou Marlon Melchor Melissa Myrna Nenita Nicanor Nora Oliver Orlando Pacita Patrick Paulo Perla Raquel Raul Regine Renato Ricardo Rizza Roberto Rogelio Rolando Romeo Rosario Ruben Sheila Sonia Susana Tomas Vicente Victoria Wilma Yolanda Zenaida'.split(' ');
const L = 'Abad,Aguilar,Alcantara,Andrada,Aquino,Arceo,Baltazar,Bautista,Belmonte,Cabrera,Calderon,Castillo,Catacutan,Cordero,Cuevas,Dela Cruz,Dela Rosa,De Leon,Del Mundo,Dimaculangan,Domingo,Enriquez,Escobar,Espino,Estrada,Evangelista,Fajardo,Ferrer,Francisco,Galang,Gatchalian,Gonzales,Guevarra,Hilario,Ilagan,Javier,Lacsamana,Legaspi,Lorenzo,Magbanua,Magsino,Malabanan,Manalastas,Mangahas,Marasigan,Mendoza,Miranda,Natividad,Navarro,Nuñez,Ocampo,Padilla,Panganiban,Pascual,Peralta,Quintos,Ramirez,Rivera,Robles,Salazar,Samonte,Sandoval,Soriano,Sumulong,Tagle,Tolentino,Trinidad,Valdez,Velasco,Villareal,Yap,Zamora'.split(',');
export function practicePeople(taken = () => false, perPurok = 10) {
  const out = [], seen = new Set(), t = Date.now(), any = a => a[pickIndex(a.length)];
  for (const purok of PUROKS) for (let i = 0; i < perPurok; ) {
    const name = `${any(F)}${pickIndex(4) ? '' : ' ' + any([...'ABCDEFGLMNPRSTV']) + '.'} ${any(L)}`; if (seen.has(name) || taken(name)) continue;
    seen.add(name); i++; out.push({ id: 'practice' + uid(), name, purok, group: GROUPS[[0, 0, 0, 1, 1, 2, 2, 3][pickIndex(8)]], by: 'Practice', u: '', at: t, practice: true });
  }
  return out;
}

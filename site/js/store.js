// Saving and reading. The website with the online database has a mark in its page; without it everything stays in this browser.
// Both files offer exactly the same things, so no page needs to know which one is in use.
const E = await import(globalThis.document?.querySelector('meta[name="yes-database"]') ? './net.js' : './local.js');
export const { uid, TAB, fresh, hashPin, get, change, subscribe, replaceAll, isTemporary, me, setMe, isAdmin, signIn, firstAdmin, addMember, newPin, removeMember, wipe, signOut, online, here, watched, net, atDoor, unsent, takeDesk, present, ask, asks, reply, forget, owner } = E;

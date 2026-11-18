import * as Atom from "effect/reactivity/Atom";

/** Read-only renderer projection of the accepted global player assistance preference. */
export const SimpleModePreferenceAtom = Atom.make(false).pipe(Atom.keepAlive);

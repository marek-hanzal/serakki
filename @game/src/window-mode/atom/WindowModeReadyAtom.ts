import * as Atom from "effect/reactivity/Atom";

/** Whether the stored or a natively published window mode has reached the live projection. */
export const WindowModeReadyAtom = Atom.make(false).pipe(Atom.keepAlive);

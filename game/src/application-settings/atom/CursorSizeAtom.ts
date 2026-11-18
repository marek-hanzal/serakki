import * as Atom from "effect/reactivity/Atom";
import { CursorSize } from "~/application-settings/constant/CursorSize";

/** One renderer projection shared by the Settings slider and every mounted Board cursor. */
export const CursorSizeAtom = Atom.make<number>(CursorSize.default).pipe(Atom.keepAlive);

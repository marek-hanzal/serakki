import * as Atom from "effect/reactivity/Atom";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";

/** Accepted player settings projected into every mounted gameplay Board. */
export const GraphicsSettingsAtom = Atom.make(defaultGraphicsSettings).pipe(Atom.keepAlive);

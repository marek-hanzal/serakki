import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import * as Atom from "effect/reactivity/Atom";

/** The renderer-wide accent, hydrated once from its persisted preference. */
export const AccentAtom = Atom.make<AppearanceAccentSchema.Type>("rose").pipe(Atom.keepAlive);

import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { GraphicsSettingsAtom } from "~/application-settings/atom/GraphicsSettingsAtom";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";

/** Restore the player's rendering choices before a Board can acquire its first frame. */
export const bootstrapGraphicsSettingsFx = Effect.fn("bootstrapGraphicsSettingsFx")(function* () {
	const settings = yield* (yield* GraphicsPreferences).readFx;
	yield* Atom.set(GraphicsSettingsAtom, settings);
});

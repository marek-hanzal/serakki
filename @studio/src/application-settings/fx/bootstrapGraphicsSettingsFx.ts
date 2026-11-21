import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { GraphicsSettingsAtom } from "~/application-settings/atom/GraphicsSettingsAtom";
import { GraphicsPreferences } from "~studio/application-settings/service/GraphicsPreferences";

/** Restores the rendering choices before a Studio Board can acquire its first frame. */
export const bootstrapGraphicsSettingsFx = Effect.fn("bootstrapGraphicsSettingsFx")(function* () {
	const settings = yield* (yield* GraphicsPreferences).readFx;
	yield* Atom.set(GraphicsSettingsAtom, settings);
});

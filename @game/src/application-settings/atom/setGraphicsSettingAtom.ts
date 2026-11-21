import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GraphicsSettingsAtom } from "~/application-settings/atom/GraphicsSettingsAtom";
import { Preferences } from "~/application-settings/service/Preferences";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";

/** Accepted writes settle their renderer projection even after the Settings view retires. */
export const setGraphicsSettingAtom = RendererCommandRuntime.fn(
	({
		setting,
		enabled,
	}: {
		readonly setting: keyof GraphicsSettingsSchema.Type;
		readonly enabled: boolean;
	}) =>
		Effect.gen(function* () {
			yield* (yield* Preferences).updateFx({
				graphics: {
					[setting]: enabled,
				},
			});
			yield* Atom.update(GraphicsSettingsAtom, (current) => ({
				...current,
				[setting]: enabled,
			}));
		}).pipe(Effect.uninterruptible),
).pipe(Atom.setIdleTTL(0));

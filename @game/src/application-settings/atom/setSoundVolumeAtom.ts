import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import type { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { Preferences } from "~/application-settings/service/Preferences";
import { SoundSettingsAtom } from "./SoundSettingsAtom";

/** Valid slider commands settle admission and projection together, including after control retirement. */
export const setSoundVolumeAtom = RendererCommandRuntime.fn(
	({ channel, volume }: { readonly channel: SoundChannelSchema.Type; readonly volume: number }) =>
		Effect.gen(function* () {
			const parsed = SoundVolumeSchema.parse(volume);
			yield* (yield* Preferences).updateFx({
				sound: {
					[channel]: parsed,
				},
			});
			const current = yield* Atom.get(SoundSettingsAtom);
			yield* Atom.set(SoundSettingsAtom, {
				...current,
				[channel]: parsed,
			});
		}).pipe(Effect.uninterruptible),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));

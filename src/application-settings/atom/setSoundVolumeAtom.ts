import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import type { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";
import { writeSoundVolumeFx } from "~/application-settings/fx/writeSoundVolumeFx";
import { SoundSettingsAtom } from "./SoundSettingsAtom";

/** Persists one sound bus and publishes it to every live audio consumer. */
export const setSoundVolumeAtom = RendererCommandRuntime.fn(
	({ channel, volume }: { readonly channel: SoundChannelSchema.Type; readonly volume: number }) =>
		Effect.gen(function* () {
			const parsed = SoundVolumeSchema.parse(volume);
			const current = yield* Atom.get(SoundSettingsAtom);
			yield* Atom.set(SoundSettingsAtom, {
				...current,
				[channel]: parsed,
			});
			yield* writeSoundVolumeFx(channel, parsed);
		}),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));

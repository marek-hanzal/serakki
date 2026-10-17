import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { readSoundSettingsFx } from "~/application-settings/fx/readSoundSettingsFx";
import { readCheatAvailabilityFx } from "~/application-settings/fx/readCheatAvailabilityFx";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";

/** Restores shared Game/Studio preferences after hosted product entry, before their consumers mount. */
export const bootstrapHostedGameFx = Effect.fn("bootstrapHostedGameFx")(function* () {
	const sound = yield* readSoundSettingsFx().pipe(
		Effect.catch((cause) =>
			Effect.logWarning("Sound preferences unavailable; using defaults.", cause).pipe(
				Effect.as(defaultSoundSettings),
			),
		),
	);
	yield* Atom.set(SoundSettingsAtom, sound);
	const cheats = yield* readCheatAvailabilityFx().pipe(
		Effect.catch((cause) =>
			Effect.logWarning("Cheat preferences unavailable.", cause).pipe(Effect.as(false)),
		),
	);
	yield* applyCheatAvailabilityFx(cheats);
});

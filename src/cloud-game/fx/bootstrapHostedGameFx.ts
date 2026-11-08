import { bootstrapSimpleModeFx } from "~/application-settings/fx/bootstrapSimpleModeFx";
import { bootstrapGameLanguageFx } from "~/game-language/fx/bootstrapGameLanguageFx";
import { bootstrapCursorSizeFx } from "~/application-settings/fx/bootstrapCursorSizeFx";
import { bootstrapGraphicsSettingsFx } from "~/application-settings/fx/bootstrapGraphicsSettingsFx";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { readSoundSettingsFx } from "~/application-settings/fx/readSoundSettingsFx";
import { readCheatAvailabilityFx } from "~/application-settings/fx/readCheatAvailabilityFx";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";

/** Restores shared Game/Studio preferences after hosted product entry, before their consumers mount. */
export const bootstrapHostedGameFx = Effect.fn("bootstrapHostedGameFx")(function* () {
	// Preference selectors borrow the owner's accepted snapshot before product consumers mount.
	yield* bootstrapGameLanguageFx();
	yield* bootstrapCursorSizeFx();
	yield* bootstrapGraphicsSettingsFx();
	yield* bootstrapSimpleModeFx();
	const sound = yield* readSoundSettingsFx();
	const cheats = yield* readCheatAvailabilityFx();
	yield* Atom.set(SoundSettingsAtom, sound).pipe(
		Effect.andThen(applyCheatAvailabilityFx(cheats)),
		Effect.uninterruptible,
	);
});

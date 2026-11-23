import { Cause, Effect, Option } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import type { GameAudioLease } from "~/game-audio/type/GameAudioLease";
import { SoundSettingsAtom } from "~/settings/atom/SoundSettingsAtom";

/** Audio is best effort: a non-interrupt failure is logged and the Board continues. */
const reportFailureFx = (effect: Effect.Effect<void, unknown>, message: string) =>
	effect.pipe(
		Effect.catchCause((cause) =>
			Cause.hasInterruptsOnly(cause)
				? Effect.void
				: Effect.sync(() => {
						const failure = readExactCauseFailureFn(cause);
						console.error(message, Option.isSome(failure) ? failure.value : cause);
					}),
		),
	);

/**
 * Studio has no native package playback, so each Board session owns its mixer: it follows the
 * sound settings and input unlock until its lease closes, and the sound observer retires first.
 */
export const createStudioGameAudioFx = Effect.fn("createStudioGameAudioFx")(function* (
	game: createGameAudioRuntimeFx.Props["game"],
) {
	const registry = yield* AtomRegistry.AtomRegistry;
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const runForkFn = Effect.runForkWith(context);
	const audio = yield* createGameAudioRuntimeFx({
		game,
		sound: registry.get(SoundSettingsAtom),
	});
	let active = true;
	const unlockFn = () => {
		if (active)
			runForkFn(
				reportFailureFx(
					audio.unlockFx,
					"Studio game audio unlock failed; the Board continues.",
				),
			);
	};
	const applySoundFn = () => {
		if (active)
			runSyncFn(
				reportFailureFx(
					audio.setSoundFx(registry.get(SoundSettingsAtom)),
					"Studio game audio sound update failed; the Board continues.",
				),
			);
	};
	const unsubscribeFn = registry.subscribe(SoundSettingsAtom, applySoundFn);
	// Observe before reading the latest mix; mixer creation may have outlived several changes.
	applySoundFn();
	window.addEventListener("pointerdown", unlockFn, true);
	window.addEventListener("keydown", unlockFn, true);
	return {
		unlockFx: audio.unlockFx,
		playFx: audio.playFx,
		setPlaylistFx: audio.setPlaylistFx,
		closeFx: Effect.suspend(() => {
			active = false;
			unsubscribeFn();
			window.removeEventListener("pointerdown", unlockFn, true);
			window.removeEventListener("keydown", unlockFn, true);
			return audio.closeFx;
		}),
	} satisfies GameAudioLease;
});

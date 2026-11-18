import { Effect } from "effect";
import type { GamePresentation } from "~/playable-game/type/GamePresentation";

/** Joins only renderer readers; accepted Game commands remain outside this child lifetime. */
export const createGamePresentationFx = Effect.fn("createGamePresentationFx")(function* () {
	let retired = false;
	let completed = false;
	const readers = new Set<Effect.Effect<void>>();
	const listeners = new Set<() => void>();
	const retirementExitFx = yield* Effect.cached(
		Effect.gen(function* () {
			retired = true;
			for (const listenerFn of listeners) listenerFn();
		}).pipe(
			Effect.ensuring(
				Effect.suspend(() =>
					Array.from(readers)
						.reverse()
						.reduce<Effect.Effect<void>>(
							(closeFx, readerFx) => closeFx.pipe(Effect.ensuring(readerFx)),
							Effect.void,
						),
				),
			),
			Effect.ensuring(
				Effect.sync(() => {
					completed = true;
					readers.clear();
					for (const listenerFn of listeners) listenerFn();
				}),
			),
			Effect.exit,
			Effect.uninterruptible,
		),
	);
	return {
		isRetiredFn: () => retired,
		isRetirementCompleteFn: () => completed,
		subscribeFn: (listenerFn) => {
			listeners.add(listenerFn);
			return () => {
				listeners.delete(listenerFn);
			};
		},
		registerFx: (closeFx) =>
			Effect.sync(() => {
				if (retired) return null;
				readers.add(closeFx);
				return () => {
					readers.delete(closeFx);
				};
			}),
		retireFx: retirementExitFx.pipe(
			Effect.flatMap((exit) => exit),
			Effect.uninterruptible,
		),
	} satisfies GamePresentation;
});

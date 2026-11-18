import { useMemo } from "react";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Cause, Clock, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { Game } from "~/installed-game/type/Game";

export namespace useGameSaveSlots {
	export interface Props {
		readonly game: Game;
	}

	export interface Output {
		readonly saves: readonly GameSaveStorage.Slot[] | undefined;
		readonly readAtMs: number | undefined;
		readonly error: string | undefined;
		readonly pending: boolean;
		readonly refreshFn: () => void;
	}
}

/** Mounted only by the open picker: each opening owns a fresh read, retired on close or Game replacement. */
export const useGameSaveSlots = ({ game }: useGameSaveSlots.Props): useGameSaveSlots.Output => {
	const lookupAtom = useMemo(
		() =>
			RendererCommandRuntime.atom(
				Effect.gen(function* () {
					// Publish pending before a synchronous storage failure can retire the mounted picker.
					yield* Effect.yieldNow;
					const exit = yield* Effect.exit(game.listSavesFx);
					// Retired reads cannot reach this continuation, even when storage defers interruption.
					if (
						Exit.isFailure(exit) &&
						Option.isNone(readExactCauseFailureFn(exit.cause)) &&
						!Cause.hasInterruptsOnly(exit.cause)
					)
						game.failStopFn("presentation", exit.cause);
					return {
						saves: yield* exit,
						readAtMs: yield* Clock.currentTimeMillis,
					};
				}),
			).pipe(Atom.setIdleTTL(0)),
		[
			game,
		],
	);
	const lookup = useAtomValue(lookupAtom);
	const refreshFn = useAtomRefresh(lookupAtom);
	const snapshot = AsyncResult.isSuccess(lookup) && !lookup.waiting ? lookup.value : undefined;
	let error: string | undefined;
	if (AsyncResult.isFailure(lookup) && !lookup.waiting) {
		const failure = readExactCauseFailureFn(lookup.cause);
		if (Option.isNone(failure)) throw lookup.cause;
		error = failure.value instanceof Error ? failure.value.message : String(failure.value);
	}
	return {
		saves: snapshot?.saves,
		readAtMs: snapshot?.readAtMs,
		error,
		pending: AsyncResult.isInitial(lookup) || lookup.waiting,
		refreshFn,
	};
};

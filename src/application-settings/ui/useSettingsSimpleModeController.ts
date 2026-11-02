import { useAtom } from "@effect/atom-react";
import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useCallback, useMemo } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { useGameStatusSelector } from "~/game-presentation/ui/useGameStatusSelector";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

export namespace useSettingsSimpleModeController {
	export interface Props {
		readonly game: PlayableGame;
		readonly disabled: boolean;
	}
	export interface Output {
		readonly enabled: boolean;
		readonly blocked: boolean;
		readonly pending: boolean;
		readonly failed: boolean;
		readonly setEnabledFn: (enabled: boolean) => void;
	}
}

/** The bound Game owns this option and its saves; application preferences are untouched. */
export const useSettingsSimpleModeController = ({
	game,
	disabled,
}: useSettingsSimpleModeController.Props): useSettingsSimpleModeController.Output => {
	const selectorFn = useCallback(
		(status: GameWorkerProtocolSchema.Session) => status.simpleMode,
		[],
	);
	const enabled = useGameStatusSelector(game, selectorFn);
	const command = useMemo(
		() =>
			RendererCommandRuntime.fn((selected: boolean) =>
				requestGameWorkerFx({
					game,
					request: {
						op: "game.setSimpleMode",
						payload: {
							enabled: selected,
						},
					},
				}).pipe(Effect.uninterruptible),
			).pipe(Atom.setIdleTTL(0)),
		[
			game,
		],
	);
	const [result, runCommandFn] = useAtom(command);
	const pending = result.waiting;
	const failed = AsyncResult.isFailure(result) && !pending;
	if (failed && Option.isNone(readExactCauseFailureFn(result.cause))) throw result.cause;
	return {
		enabled,
		blocked: disabled || pending,
		pending,
		failed,
		setEnabledFn: (selected) => {
			if (!disabled && !pending) runCommandFn(selected);
		},
	};
};

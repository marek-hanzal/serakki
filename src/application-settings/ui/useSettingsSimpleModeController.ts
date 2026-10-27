import { useAtom } from "@effect/atom-react";
import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useCallback, useMemo } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import { setSimpleModeFx } from "~/game-runtime/fx/setSimpleModeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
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
		(runtime: RuntimeSchema.Type) => runtime.simpleMode ?? false,
		[],
	);
	const enabled = useRuntimeSelector(game, selectorFn);
	const command = useMemo(
		() =>
			RendererCommandRuntime.fn((selected: boolean) =>
				game.runFx(setSimpleModeFx(selected)).pipe(Effect.uninterruptible),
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

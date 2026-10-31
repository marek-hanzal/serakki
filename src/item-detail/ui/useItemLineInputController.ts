import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useLayoutEffect, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemLineControlEnabledFx } from "~/item-detail/fx/readItemLineControlEnabledFx";
import { withdrawLineInputFx } from "~/production-input/fx/withdrawLineInputFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useItemLineInputController {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly disabled: boolean;
		readonly defaultOnly?: boolean;
	}
	export interface Output {
		readonly activateFn: (inputIndex: number, action: "autofill" | "withdraw") => void;
		readonly pending: boolean;
	}
}

/** Binds explicit fill/withdraw intent; the transaction rechecks the live slot before acting. */
export const useItemLineInputController = ({
	ownerItemId,
	executionUid,
	disabled,
	defaultOnly = false,
}: useItemLineInputController.Props): useItemLineInputController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const intent = useContext(ItemDetailIntentContext);
	const commandAtom = useMemo(
		() =>
			Atom.fn(
				(
					props: autofillLineInputFx.Props & {
						readonly action: "autofill" | "withdraw";
					},
				) =>
					game.runFx(
						Effect.gen(function* () {
							if (!(yield* readItemLineControlEnabledFx(props))) return;
							if (props.action === "autofill") yield* autofillLineInputFx(props);
							else
								yield* withdrawLineInputFx({
									...props,
									amount: "one",
								});
						}),
					),
			),
		[
			game.committedTransitionAtom,
			ownerItemId,
			executionUid,
		],
	);
	const [result, activateFn] = useAtom(commandAtom);
	// A Tick may commit or expire the material before the click; typed rejection leaves it untouched.
	Effect.runSync(readSettledAsyncResultErrorFx(result));
	// One line-level receipt owns both intents; slot/action changes cannot cancel accepted work.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			commandAtom,
			defaultOnly,
			disabled,
		],
	);
	useLayoutEffect(() => {
		admission.active = true;
		return () => {
			admission.active = false;
		};
	}, [
		admission,
	]);
	return {
		activateFn: (inputIndex, action) => {
			if (!admission.active || disabled || ownerItemId === undefined) return;
			if (
				!intent?.canSubmitFn({
					ownerItemId,
					executionUid,
					defaultOnly,
				})
			)
				return;
			if (registry.get(commandAtom).waiting) return;
			activateFn({
				ownerItemId,
				executionUid,
				inputIndex,
				action,
			});
		},
		pending: result.waiting,
	};
};

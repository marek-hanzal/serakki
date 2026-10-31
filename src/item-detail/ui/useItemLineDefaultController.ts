import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect, Equal } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useContext, useLayoutEffect, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemLineControlEnabledFx } from "~/item-detail/fx/readItemLineControlEnabledFx";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useItemLineDefaultController {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly authoredDefault: boolean;
		readonly disabled: boolean;
	}
	export interface Output {
		readonly pending: boolean;
		readonly selected: boolean;
		readonly disabled: boolean;
		readonly toggleFn: () => void;
	}
}

/** Toggles the exact owner's default role, independently of queue capacity and Clock selection. */
export const useItemLineDefaultController = ({
	ownerItemId,
	executionUid,
	productionUid,
	authoredDefault,
	disabled,
}: useItemLineDefaultController.Props): useItemLineDefaultController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const intent = useContext(ItemDetailIntentContext);
	const selectorFn = useCallback(
		(runtime: RuntimeSchema.Type) => {
			const owner = runtime.items.find((item) => item.id === ownerItemId);
			if (owner === undefined)
				return {
					selected: authoredDefault,
					controllable: false,
				};
			return {
				selected:
					readEffectiveLineFn({
						ownerItemId: owner.id,
						ownerItem: owner.item,
						runtime,
					})?.uid === executionUid,
				controllable: owner.location.scope === "board",
			};
		},
		[
			ownerItemId,
			executionUid,
			authoredDefault,
		],
	);
	const state = useRuntimeSelector(game, selectorFn, Equal.equals);
	const commandAtom = useMemo(
		() =>
			Atom.fn((props: setLineSelectionFx.Props) =>
				game.runFx(
					Effect.gen(function* () {
						if (
							!(yield* readItemLineControlEnabledFx({
								ownerItemId: props.ownerItemId,
								executionUid,
							}))
						)
							return;
						yield* setLineSelectionFx(props);
					}),
				),
			),
		[
			game.committedTransitionAtom,
			ownerItemId,
			executionUid,
		],
	);
	const [result, selectFn] = useAtom(commandAtom);
	Effect.runSync(readSettledAsyncResultErrorFx(result));
	// Retiring controls does not change the accepted exact-selection command's settlement owner.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			commandAtom,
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
	const unavailable = disabled || !state.controllable || result.waiting;
	return {
		pending: result.waiting,
		selected: state.selected,
		disabled: unavailable,
		toggleFn: () => {
			if (!admission.active || disabled || ownerItemId === undefined) return;
			if (
				!intent?.canSubmitFn({
					ownerItemId,
					executionUid,
				})
			)
				return;
			if (registry.get(commandAtom).waiting) return;
			const current = selectorFn(game.getSnapshotFn());
			if (!current.controllable) return;
			selectFn({
				ownerItemId,
				productionUid: current.selected ? null : productionUid,
				selection: "default",
			});
		},
	};
};

import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useLayoutEffect, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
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

/** Submits the displayed Default choice; the Worker checks its exact watch and live control. */
export const useItemLineDefaultController = ({
	ownerItemId,
	executionUid,
	authoredDefault,
	disabled,
}: useItemLineDefaultController.Props): useItemLineDefaultController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const intent = useContext(ItemDetailIntentContext);
	const detail = useContext(ItemDetailProjectionContext);
	const line = detail?.lines.find((line) => line.executionUid === executionUid);
	const commandAtom = useMemo(
		() =>
			Atom.fn(
				(
					payload: Extract<
						GameWorkerProtocolSchema.Operation,
						{
							op: "production.setDefault";
						}
					>["payload"],
				) =>
					requestGameWorkerFx({
						game,
						request: {
							op: "production.setDefault",
							payload,
						},
					}).pipe(Effect.uninterruptible),
			),
		[
			game.sessionId,
			ownerItemId,
			executionUid,
		],
	);
	const [result, selectFn] = useAtom(commandAtom);
	Effect.runSync(readSettledAsyncResultErrorFx(result));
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
	return {
		pending: result.waiting,
		selected: line?.selectedDefault ?? authoredDefault,
		disabled: disabled || !line?.controls.canSelectDefault || result.waiting,
		toggleFn: () => {
			if (!admission.active || disabled || ownerItemId === undefined) return;
			if (
				!intent?.canSubmitFn({
					ownerItemId,
					executionUid,
				}) ||
				registry.get(commandAtom).waiting
			)
				return;
			const current = game
				.getViewFn()
				.view.detail?.lines.find((line) => line.executionUid === executionUid);
			if (!current?.controls.canSelectDefault) return;
			selectFn({
				origin: intent.origin,
				ownerItemId,
				executionUid,
				selected: !current.selectedDefault,
			});
		},
	};
};

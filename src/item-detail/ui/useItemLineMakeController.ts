import { Effect } from "effect";
import { RegistryContext, useAtom } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useLayoutEffect, useMemo } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useItemLineMakeController {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly disabled: boolean;
	}
	export interface Output {
		readonly makeFn: () => void;
		readonly pending: boolean;
	}
}

/** Submits one exact line to the canonical queue; admission remains an engine decision. */
export const useItemLineMakeController = ({
	ownerItemId,
	executionUid,
	disabled,
}: useItemLineMakeController.Props): useItemLineMakeController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const intent = useContext(ItemDetailIntentContext);
	const commandAtom = useMemo(
		() =>
			Atom.fn(
				(
					payload: Extract<
						GameWorkerProtocolSchema.Operation,
						{
							op: "production.enqueue";
						}
					>["payload"],
				) =>
					requestGameWorkerFx({
						game,
						request: {
							op: "production.enqueue",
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
	const [result, enqueueFn] = useAtom(commandAtom);
	// Admission can race a Tick; typed rejection leaves the queue unchanged and shows no message.
	Effect.runSync(readSettledAsyncResultErrorFx(result));
	// Input retirement never changes the accepted exact-line command's settlement owner.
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
		makeFn: () => {
			if (!admission.active || disabled || ownerItemId === undefined) return;
			if (
				!intent?.canSubmitFn({
					ownerItemId,
					executionUid,
				})
			)
				return;
			if (registry.get(commandAtom).waiting) return;
			enqueueFn({
				origin: intent.origin,
				ownerItemId,
				selection: {
					kind: "execution",
					executionUid,
				},
			});
		},
		pending: result.waiting,
	};
};

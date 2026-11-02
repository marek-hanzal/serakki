import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useLayoutEffect, useMemo } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useItemSimpleDefaultController {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly executionUid?: IdSchema.Type;
		readonly disabled: boolean;
		readonly ready: boolean;
	}

	export interface Output {
		readonly startFn: () => void;
		readonly pending: boolean;
	}
}

/** Submits the current effective Default line; engine admission resolves it again on click. */
export const useItemSimpleDefaultController = ({
	ownerItemId,
	executionUid,
	disabled,
	ready,
}: useItemSimpleDefaultController.Props): useItemSimpleDefaultController.Output => {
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
		],
	);
	const [result, enqueueFn] = useAtom(commandAtom);
	RendererRuntime.runSync(readSettledAsyncResultErrorFx(result));
	// Retire old input callbacks without replacing the accepted command's settlement owner.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			commandAtom,
			executionUid,
			disabled,
			ready,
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
		startFn: () => {
			if (!admission.active || disabled || !ready) return;
			if (ownerItemId === undefined || executionUid === undefined) return;
			if (game.getViewFn().view.detail?.activeJob !== undefined) return;
			if (
				!intent?.canSubmitFn({
					ownerItemId,
					executionUid,
					defaultOnly: true,
				})
			)
				return;
			// Atom waiting is authoritative even before React publishes the first click's result.
			if (registry.get(commandAtom).waiting) return;
			enqueueFn({
				origin: intent.origin,
				ownerItemId,
				selection: {
					kind: "default",
				},
			});
		},
		pending: result.waiting,
	};
};

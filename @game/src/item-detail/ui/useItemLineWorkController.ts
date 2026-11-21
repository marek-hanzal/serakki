import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useLayoutEffect, useMemo } from "react";
import { match } from "ts-pattern";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace useItemLineWorkController {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly jobId?: RuntimeIdSchema.Type;
		/** The displayed Line projection admits Stop for this exact Job. */
		readonly canCancel: boolean;
		readonly disabled: boolean;
	}
	export interface Output {
		readonly pending: boolean;
		readonly cancelJobDisabled: boolean;
		readonly cancelJobFn: () => void;
	}
}

type WorkCommand = Extract<
	GameWorkerProtocolSchema.Operation,
	{
		op: "production.cancelJob";
	}
>;

/** Stop addresses the exact displayed paid Job, never a replacement. */
export const useItemLineWorkController = ({
	ownerItemId,
	productionUid,
	jobId,
	canCancel,
	disabled,
}: useItemLineWorkController.Props): useItemLineWorkController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const intent = useContext(ItemDetailIntentContext);
	const commandAtom = useMemo(
		() =>
			Atom.fn((request: WorkCommand) =>
				requestGameWorkerFx({
					game,
					request,
				}).pipe(Effect.uninterruptible),
			),
		[
			game.sessionId,
			ownerItemId,
			productionUid,
		],
	);
	const [result, submitFn] = useAtom(commandAtom);
	Effect.runSync(readSettledAsyncResultErrorFx(result));
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			commandAtom,
			jobId,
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
	// Admission re-reads the latest publication, which can precede React's next render.
	const canCancelFn = (projection: GameViewSchema.Detail | null | undefined) =>
		match(projection)
			.with(
				{
					target: {
						kind: "live",
						itemId: ownerItemId,
					},
				},
				(projection) =>
					jobId !== undefined &&
					projection.lines.some(
						(line) =>
							line.productionUid === productionUid &&
							line.work.jobId === jobId &&
							line.controls.canCancel,
					),
			)
			.otherwise(() => false);
	return {
		pending: result.waiting,
		cancelJobDisabled: disabled || result.waiting || jobId === undefined || !canCancel,
		cancelJobFn: () => {
			if (!admission.active || disabled || jobId === undefined) return;
			const owner = intent?.owner;
			if (
				intent === undefined ||
				owner?.itemId !== ownerItemId ||
				!intent.canSubmitFn({
					ownerItemId,
					productionUid,
					jobId,
				}) ||
				registry.get(commandAtom).waiting
			)
				return;
			if (!canCancelFn(game.getViewFn().view.detail)) return;
			submitFn({
				op: "production.cancelJob",
				payload: {
					origin: intent.origin,
					ownerItemId,
					ownerIdentity: {
						itemUid: owner.itemUid,
						location: owner.location,
					},
					jobId,
				},
			});
		},
	};
};

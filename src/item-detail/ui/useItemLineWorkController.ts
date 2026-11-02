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
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useItemLineWorkController {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly jobId?: IdSchema.Type;
		readonly disabled: boolean;
		readonly defaultOnly?: boolean;
	}
	export interface Output {
		readonly pending: boolean;
		readonly clearDisabled: boolean;
		readonly cancelJobDisabled: boolean;
		readonly clearFn: () => void;
		readonly removeOneFn: () => void;
		readonly cancelJobFn: () => void;
	}
}

type WorkCommand = Extract<
	GameWorkerProtocolSchema.Operation,
	{
		op: "production.clearQueue" | "production.removeQueuedRequest" | "production.cancelJob";
	}
>;

/** Queue removal and Stop address the exact displayed request or job, never a replacement. */
export const useItemLineWorkController = ({
	ownerItemId,
	executionUid,
	jobId,
	disabled,
	defaultOnly = false,
}: useItemLineWorkController.Props): useItemLineWorkController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const intent = useContext(ItemDetailIntentContext);
	const detail = useContext(ItemDetailProjectionContext);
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
			executionUid,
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
			defaultOnly,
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
	const canCancelFn = (projection: GameViewSchema.Detail | null | undefined) =>
		projection?.target.kind === "live" &&
		projection.target.itemId === ownerItemId &&
		jobId !== undefined &&
		(projection.lines.some(
			(line) =>
				line.executionUid === executionUid &&
				line.work.jobId === jobId &&
				line.controls.canCancel,
		) ||
			projection.detachedJobs.some(
				(job) => job.executionUid === executionUid && job.jobId === jobId && job.canCancel,
			));
	const line = detail?.lines.find((line) => line.executionUid === executionUid);
	const clearQueueFn = (one: boolean) => {
		if (!admission.active || disabled || ownerItemId === undefined) return;
		if (
			!intent?.canSubmitFn({
				ownerItemId,
				executionUid,
				defaultOnly,
			}) ||
			registry.get(commandAtom).waiting
		)
			return;
		const current = game
			.getViewFn()
			.view.detail?.lines.find((line) => line.executionUid === executionUid);
		if (current === undefined) return;
		if (one) {
			const queueRequestId = current.work.lastQueueRequestId;
			if (!current.controls.canRemoveLast || queueRequestId === undefined) return;
			submitFn({
				op: "production.removeQueuedRequest",
				payload: {
					origin: intent.origin,
					ownerItemId,
					queueRequestId,
				},
			});
		} else {
			if (!current.controls.canClear) return;
			submitFn({
				op: "production.clearQueue",
				payload: {
					origin: intent.origin,
					ownerItemId,
					executionUid,
				},
			});
		}
	};
	return {
		pending: result.waiting,
		clearDisabled: disabled || result.waiting || !line?.controls.canClear,
		cancelJobDisabled: disabled || result.waiting || !canCancelFn(detail),
		clearFn: () => clearQueueFn(false),
		removeOneFn: () => clearQueueFn(true),
		cancelJobFn: () => {
			if (!admission.active || disabled || ownerItemId === undefined || jobId === undefined)
				return;
			if (
				!intent?.canSubmitFn({
					ownerItemId,
					executionUid,
					defaultOnly,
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
					jobId,
				},
			});
		},
	};
};

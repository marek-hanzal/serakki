import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect, Equal } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useContext, useLayoutEffect, useMemo } from "react";
import { match } from "ts-pattern";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemLineControlEnabledFx } from "~/item-detail/fx/readItemLineControlEnabledFx";
import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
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

type WorkCommand =
	| {
			readonly type: "clear";
			readonly target: clearItemJobQueueFx.Props;
	  }
	| {
			readonly type: "abort";
			readonly target: cancelItemJobFx.Props;
	  };

/** Clears one line's pending work and cancels only the displayed active job identity. */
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
	const selectorFn = useCallback(
		(runtime: RuntimeSchema.Type) => {
			const owner = runtime.items.find((item) => item.id === ownerItemId);
			return {
				lastRequestId: runtime.jobQueue.findLast(
					(request) =>
						request.ownerItemId === ownerItemId &&
						request.executionUid === executionUid,
				)?.id,
				present: runtime.jobs.some(
					(job) =>
						job.id === jobId &&
						job.ownerItemId === ownerItemId &&
						job.executionUid === executionUid,
				),
				controllable: owner !== undefined && owner.location.scope === "board",
			};
		},
		[
			ownerItemId,
			executionUid,
			jobId,
		],
	);
	const state = useRuntimeSelector(game, selectorFn, Equal.equals);
	const commandAtom = useMemo(
		() =>
			Atom.fn((command: WorkCommand) =>
				game.runFx(
					Effect.gen(function* () {
						if (
							!(yield* readItemLineControlEnabledFx({
								ownerItemId: command.target.ownerItemId,
								executionUid,
								jobId: match(command)
									.with(
										{
											type: "abort",
										},
										({ target }) => target.jobId,
									)
									.otherwise(() => undefined),
							}))
						)
							return;
						return yield* match(command)
							.with(
								{
									type: "clear",
								},
								({ target }) => clearItemJobQueueFx(target).pipe(Effect.asVoid),
							)
							.with(
								{
									type: "abort",
								},
								({ target }) => cancelItemJobFx(target).pipe(Effect.asVoid),
							)
							.exhaustive();
					}),
				),
			),
		[
			game.committedTransitionAtom,
			ownerItemId,
			executionUid,
		],
	);
	const [result, submitFn] = useAtom(commandAtom);
	Effect.runSync(readSettledAsyncResultErrorFx(result));
	// Retiring a displayed job's callbacks must not retire an accepted line command's settlement.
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
	const unavailable = disabled || !state.controllable || result.waiting;
	const clearDisabled = unavailable || state.lastRequestId === undefined;
	const cancelJobDisabled = unavailable || !state.present;
	const clearQueueFn = (one: boolean) => {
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
		const current = selectorFn(game.getSnapshotFn());
		if (!current.controllable || current.lastRequestId === undefined) return;
		submitFn({
			type: "clear",
			target: {
				ownerItemId,
				executionUid,
				...(one
					? {
							requestId: current.lastRequestId,
						}
					: {}),
			},
		});
	};
	return {
		pending: result.waiting,
		clearDisabled,
		cancelJobDisabled,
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
				})
			)
				return;
			if (registry.get(commandAtom).waiting) return;
			const current = selectorFn(game.getSnapshotFn());
			if (!current.controllable || !current.present) return;
			submitFn({
				type: "abort",
				target: {
					ownerItemId,
					jobId,
				},
			});
		},
	};
};

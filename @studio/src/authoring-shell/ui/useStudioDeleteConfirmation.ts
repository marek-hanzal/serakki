import { useState } from "react";
import { Cause, Effect, Exit, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";

export namespace useStudioDeleteConfirmation {
	export interface Props<Kind extends string> {
		/** The routed delete visit; a confirmation acts only while it owns the visit. */
		readonly ownsVisitFn: () => boolean;
		/** Why a confirmation of this kind cannot be confirmed against the current project. */
		readonly refusalFn: (confirming: Kind) => string | undefined;
		/** The accepted deletion; its persistence settles even after its visit retires. */
		readonly deleteFx: (confirming: Kind) => Effect.Effect<unknown, unknown, unknown>;
		/** Names a retired deletion in its unexpected-failure diagnostic. */
		readonly label: string;
	}
	export interface Output<Kind extends string> {
		readonly confirming: Kind | null;
		readonly deleting: boolean;
		readonly error: unknown;
		/** Why the open confirmation can no longer be confirmed after a newer publication. */
		readonly refusal: string | undefined;
		readonly openFn: (confirming: Kind) => void;
		readonly cancelFn: () => void;
		readonly confirmFn: () => Promise<void>;
	}
}

/**
 * One delete confirmation: a newer publication refuses it in place, and a deletion that settles after
 * its visit retired (for example one a Refresh drained) closes the dialog instead of keeping it waiting.
 */
export const useStudioDeleteConfirmation = <Kind extends string>({
	ownsVisitFn,
	refusalFn,
	deleteFx,
	label,
}: useStudioDeleteConfirmation.Props<Kind>): useStudioDeleteConfirmation.Output<Kind> => {
	const [state, setStateFn] = useState<{
		readonly confirming: Kind | null;
		readonly result: AsyncResult.AsyncResult<void, unknown>;
	}>({
		confirming: null,
		result: AsyncResult.initial(),
	});
	const refusal = state.confirming === null ? undefined : refusalFn(state.confirming);
	const openFn = (confirming: Kind) => {
		if (!ownsVisitFn() || state.confirming !== null || state.result.waiting) return;
		if (refusalFn(confirming) !== undefined) return;
		setStateFn({
			confirming,
			result: AsyncResult.initial(),
		});
	};
	const cancelFn = () => {
		if (!ownsVisitFn() || state.result.waiting) return;
		setStateFn({
			confirming: null,
			result: AsyncResult.initial(),
		});
	};
	const confirmFn = async () => {
		const { confirming } = state;
		if (!ownsVisitFn() || state.result.waiting) return;
		if (confirming === null || refusal !== undefined) return;
		setStateFn({
			confirming,
			result: AsyncResult.initial(true),
		});
		const exit = await RendererRuntime.runPromiseExit(deleteFx(confirming).pipe(Effect.asVoid));
		if (ownsVisitFn()) {
			setStateFn({
				confirming,
				result: AsyncResult.fromExit(exit),
			});
			return;
		}
		setStateFn({
			confirming: null,
			result: AsyncResult.initial(),
		});
		if (
			Exit.isFailure(exit) &&
			!Cause.hasInterruptsOnly(exit.cause) &&
			Option.isNone(readExactCauseFailureFn(exit.cause))
		)
			console.error(`Retired ${label} deletion failed.`, exit.cause);
	};
	return {
		confirming: state.confirming,
		deleting: state.result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result)),
		refusal,
		openFn,
		cancelFn,
		confirmFn,
	};
};

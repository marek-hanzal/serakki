import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Cause, Effect, Exit, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { deleteEditorResourceFx } from "~/resource-authoring/fx/deleteEditorResourceFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useEditorResourceDeleteController {
	export interface Props {
		readonly projectId: IdSchema.Type;
		readonly expectedRevision: number;
		readonly resourceUid: IdSchema.Type;
		readonly canDelete: boolean;
		readonly onDeletedFn: () => Promise<void>;
	}
	export interface Output {
		readonly confirming: boolean;
		readonly deleting: boolean;
		readonly error: unknown;
		readonly openFn: () => void;
		readonly cancelFn: () => void;
		readonly confirmFn: () => Promise<void>;
	}
}

/** Confirms one resource deletion; accepted persistence survives its detail's retired continuation. */
export const useEditorResourceDeleteController = ({
	projectId,
	expectedRevision,
	resourceUid,
	canDelete,
	onDeletedFn,
}: useEditorResourceDeleteController.Props): useEditorResourceDeleteController.Output => {
	const [confirming, setConfirmingFn] = useState(false);
	const [result, setResultFn] = useState<AsyncResult.AsyncResult<void, unknown>>(
		AsyncResult.initial(),
	);
	const pendingRef = useRef(false);
	const sessionRef = useRef(0);
	useLayoutEffect(
		() => () => {
			sessionRef.current += 1;
		},
		[
			projectId,
			resourceUid,
		],
	);
	const openFn = useCallback(() => {
		if (canDelete && !pendingRef.current) setConfirmingFn(true);
	}, [
		canDelete,
	]);
	const cancelFn = useCallback(() => {
		if (!pendingRef.current) setConfirmingFn(false);
	}, []);
	const confirmFn = useCallback(async () => {
		if (!confirming || !canDelete || pendingRef.current) return;
		const session = sessionRef.current;
		pendingRef.current = true;
		setResultFn(AsyncResult.initial(true));
		try {
			const exit = await RendererRuntime.runPromiseExit(
				deleteEditorResourceFx({
					projectId: projectId,
					expectedRevision: expectedRevision,
					resourceUid,
					onDeletedFn: async () => {
						if (sessionRef.current === session) await onDeletedFn();
					},
				}).pipe(Effect.asVoid),
			);
			if (sessionRef.current === session) setResultFn(AsyncResult.fromExit(exit));
			else if (
				Exit.isFailure(exit) &&
				!Cause.hasInterruptsOnly(exit.cause) &&
				Option.isNone(readExactCauseFailureFn(exit.cause))
			)
				console.error("Retired resource deletion failed.", exit.cause);
		} finally {
			pendingRef.current = false;
		}
	}, [
		canDelete,
		confirming,
		onDeletedFn,
		projectId,
		expectedRevision,
		resourceUid,
	]);
	return {
		confirming,
		deleting: result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		openFn,
		cancelFn,
		confirmFn,
	};
};

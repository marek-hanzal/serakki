import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { deleteEditorResourceFx } from "~/resource-authoring/fx/deleteEditorResourceFx";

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
	const [deleting, setDeletingFn] = useState(false);
	const [error, setErrorFn] = useState<unknown>();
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
		setDeletingFn(true);
		setErrorFn(undefined);
		try {
			await RendererRuntime.runPromise(
				deleteEditorResourceFx({
					projectId: projectId,
					expectedRevision: expectedRevision,
					resourceUid,
					onDeletedFn: async () => {
						if (sessionRef.current === session) await onDeletedFn();
					},
				}),
			);
		} catch (cause) {
			if (sessionRef.current === session) setErrorFn(cause);
		} finally {
			pendingRef.current = false;
			if (sessionRef.current === session) setDeletingFn(false);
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
		deleting,
		error,
		openFn,
		cancelFn,
		confirmFn,
	};
};

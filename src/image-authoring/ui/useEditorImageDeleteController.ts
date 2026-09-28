import { useNavigate } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import { deleteEditorResourceFx } from "~/resource-authoring/fx/deleteEditorResourceFx";

export namespace useEditorImageDeleteController {
	export interface Props {
		readonly filter: ImageCatalogFilterSchema.Type;
		readonly query: string;
		readonly resourceUid: string;
	}
}

/** Owns Image-delete eligibility, confirmation, persistence, and terminal navigation. */
export const useEditorImageDeleteController = ({
	filter,
	query,
	resourceUid,
}: useEditorImageDeleteController.Props) => {
	const project = useEditorProject();
	const navigateFn = useNavigate();
	const sessionRef = useRef(0);
	const pendingRef = useRef(false);
	const [confirming, setConfirmingFn] = useState(false);
	const [deleting, setDeletingFn] = useState(false);
	const [error, setErrorFn] = useState<unknown>();
	useLayoutEffect(
		() => () => {
			sessionRef.current += 1;
		},
		[
			project.projectId,
			resourceUid,
		],
	);
	const blockers = useMemo(
		() =>
			readGameResourceUsagesFn(project.config).filter(
				(usage) => usage.resourceUid === resourceUid && usage.resourceType === "image",
			),
		[
			project.config,
			resourceUid,
		],
	);
	const cancelFn = useCallback(() => {
		if (!pendingRef.current) setConfirmingFn(false);
	}, []);
	const openFn = useCallback(() => {
		if (blockers.length === 0 && !pendingRef.current) setConfirmingFn(true);
	}, [
		blockers.length,
	]);
	const confirmFn = useCallback(async () => {
		if (!confirming || blockers.length > 0 || pendingRef.current) return;
		const session = sessionRef.current;
		pendingRef.current = true;
		setDeletingFn(true);
		setErrorFn(undefined);
		try {
			await RendererRuntime.runPromise(
				deleteEditorResourceFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					resourceUid,
					onDeletedFn: async () => {
						if (sessionRef.current !== session) return;
						await navigateFn({
							to: "/editor/$projectId/images",
							params: {
								projectId: project.projectId,
							},
							search: {
								filter,
								query,
							},
							replace: true,
						});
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
		blockers.length,
		confirming,
		filter,
		navigateFn,
		project.projectId,
		project.revision,
		query,
		resourceUid,
	]);
	return {
		blockers,
		cancelFn,
		confirmFn,
		confirming,
		deleting,
		error,
		openFn,
		project,
	};
};

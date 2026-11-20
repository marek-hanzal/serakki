import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { useCallback, useContext, useLayoutEffect, useMemo } from "react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Cause } from "effect";

import { ProjectCatalogCommandAtom } from "~studio/project-authoring/atom/ProjectCatalogCommandAtom";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { useExclusiveAction } from "~studio/studio-control/ui/useExclusiveAction";

type ValidProject = Extract<
	ProjectCandidateSchema.Type,
	{
		readonly type: "valid";
	}
>;
type DialogTarget =
	| {
			readonly type: "create";
	  }
	| {
			readonly type: "delete";
			readonly candidate: ValidProject;
	  };
type DialogIntent = DialogTarget & {
	readonly identity: object;
	readonly previousRequest: ProjectCatalogCommandAtom.Request | undefined;
};

// A terminal receipt closes only its submitted dialog; later requests cannot revive it.
const isDialogOpenFn = (intent: DialogIntent | null, state: ProjectCatalogCommandAtom.State) =>
	intent !== null &&
	(state.request === intent.previousRequest ||
		(state.request?.identity === intent.identity &&
			(state.result.waiting ||
				!AsyncResult.isSuccess(state.result) ||
				state.result.value !== intent.identity)));

export namespace useProjectCatalogDialogsController {
	export interface Props {
		readonly error?: unknown;
		readonly readProjectBlockedFn: () => boolean;
		readonly createProjectFn: (projectId: string, identity: object) => void;
		readonly deleteProjectFn: (projectId: string, identity: object) => void;
	}
	export interface Output {
		readonly open: boolean;
		readonly readBlockedFn: () => boolean;
		readonly openCreateFn: (readSelectorBlockedFn: () => boolean) => void;
		readonly openDeleteFn: (
			candidate: ValidProject,
			readSelectorBlockedFn: () => boolean,
		) => void;
		readonly createDialog: {
			readonly error?: unknown;
			readonly pending: boolean;
			readonly onCancelFn: () => void;
			readonly onCreateFn: (projectId: string) => void;
		} | null;
		readonly deleteDialog: {
			readonly candidate: ValidProject;
			readonly error?: unknown;
			readonly pending: boolean;
			readonly onCancelFn: () => void;
			readonly onConfirmFn: () => void;
		} | null;
	}
}

/** Owns exact dialog consent; accepted mutations and their receipts stay in the catalog Atom. */
export const useProjectCatalogDialogsController = ({
	error,
	readProjectBlockedFn,
	createProjectFn,
	deleteProjectFn,
}: useProjectCatalogDialogsController.Props): useProjectCatalogDialogsController.Output => {
	const registry = useContext(RegistryContext);
	const state = useAtomValue(ProjectCatalogCommandAtom);
	const dialog = useExclusiveAction<DialogIntent>();
	const intent = dialog.active;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			registry,
			readProjectBlockedFn,
			createProjectFn,
			deleteProjectFn,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const open = isDialogOpenFn(intent, state);
	const readBlockedFn = useCallback(() => {
		if (!owner.active || readProjectBlockedFn()) return true;
		return isDialogOpenFn(dialog.readActiveFn(), registry.get(ProjectCatalogCommandAtom));
	}, [
		owner,
		readProjectBlockedFn,
		dialog.readActiveFn,
		registry,
	]);
	const openFn = (target: DialogTarget, readSelectorBlockedFn: () => boolean) => {
		// The selector consumes dialog blocking, so its own admission is supplied at invocation.
		if (readBlockedFn() || readSelectorBlockedFn()) return;
		const previous = dialog.readActiveFn();
		if (previous !== null) dialog.releaseFn(previous);
		dialog.claimFn({
			...target,
			identity: {},
			previousRequest: registry.get(ProjectCatalogCommandAtom).request,
		});
	};
	const admitsFn = useCallback(
		(expected: DialogIntent) =>
			owner.active &&
			!readProjectBlockedFn() &&
			dialog.readActiveFn() === expected &&
			isDialogOpenFn(expected, registry.get(ProjectCatalogCommandAtom)),
		[
			owner,
			readProjectBlockedFn,
			dialog.readActiveFn,
			registry,
		],
	);
	const onCancelFn = useCallback(() => {
		if (intent !== null && admitsFn(intent)) dialog.releaseFn(intent);
	}, [
		intent,
		admitsFn,
		dialog.releaseFn,
	]);
	const onCreateFn = useCallback(
		(projectId: string) => {
			if (intent?.type !== "create" || !admitsFn(intent)) return;
			createProjectFn(projectId, intent.identity);
		},
		[
			intent,
			admitsFn,
			createProjectFn,
		],
	);
	const onConfirmFn = () => {
		if (intent?.type !== "delete" || !admitsFn(intent)) return;
		deleteProjectFn(intent.candidate.project.projectId, intent.identity);
	};
	const ownsRequest = intent !== null && state.request?.identity === intent.identity;
	const pending =
		ownsRequest &&
		(state.result.waiting ||
			(AsyncResult.isFailure(state.result) && Cause.hasInterruptsOnly(state.result.cause)));
	const dialogError = ownsRequest ? error : undefined;
	return {
		open,
		readBlockedFn,
		openCreateFn: (readSelectorBlockedFn) =>
			openFn(
				{
					type: "create",
				},
				readSelectorBlockedFn,
			),
		openDeleteFn: (candidate, readSelectorBlockedFn) =>
			openFn(
				{
					type: "delete",
					candidate,
				},
				readSelectorBlockedFn,
			),
		createDialog:
			open && intent?.type === "create"
				? {
						error: dialogError,
						pending,
						onCancelFn,
						onCreateFn,
					}
				: null,
		deleteDialog:
			open && intent?.type === "delete"
				? {
						candidate: intent.candidate,
						error: dialogError,
						pending,
						onCancelFn,
						onConfirmFn,
					}
				: null,
	};
};

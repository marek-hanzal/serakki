import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { useCallback, useContext } from "react";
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
		/** The panel admission; it also retires every consent of an unmounted panel. */
		readonly admitsFn: () => boolean;
		readonly createProjectFn: (projectId: string, identity: object) => void;
		readonly deleteProjectFn: (projectId: string, identity: object) => void;
	}
	export interface Output {
		readonly open: boolean;
		readonly readOpenFn: () => boolean;
		readonly openCreateFn: () => void;
		readonly openDeleteFn: (candidate: ValidProject) => void;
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
	admitsFn,
	createProjectFn,
	deleteProjectFn,
}: useProjectCatalogDialogsController.Props): useProjectCatalogDialogsController.Output => {
	const registry = useContext(RegistryContext);
	const state = useAtomValue(ProjectCatalogCommandAtom);
	const dialog = useExclusiveAction<DialogIntent>();
	const intent = dialog.active;
	const open = isDialogOpenFn(intent, state);
	const readOpenFn = () =>
		isDialogOpenFn(dialog.readActiveFn(), registry.get(ProjectCatalogCommandAtom));
	const openFn = (target: DialogTarget) => {
		if (!admitsFn() || readOpenFn()) return;
		const previous = dialog.readActiveFn();
		if (previous !== null) dialog.releaseFn(previous);
		dialog.claimFn({
			...target,
			identity: {},
			previousRequest: registry.get(ProjectCatalogCommandAtom).request,
		});
	};
	const admitsIntentFn = useCallback(
		(expected: DialogIntent) =>
			admitsFn() &&
			dialog.readActiveFn() === expected &&
			isDialogOpenFn(expected, registry.get(ProjectCatalogCommandAtom)),
		[
			admitsFn,
			dialog.readActiveFn,
			registry,
		],
	);
	const onCancelFn = useCallback(() => {
		if (intent !== null && admitsIntentFn(intent)) dialog.releaseFn(intent);
	}, [
		intent,
		admitsIntentFn,
		dialog.releaseFn,
	]);
	const onCreateFn = useCallback(
		(projectId: string) => {
			if (intent?.type !== "create" || !admitsIntentFn(intent)) return;
			createProjectFn(projectId, intent.identity);
		},
		[
			intent,
			admitsIntentFn,
			createProjectFn,
		],
	);
	const onConfirmFn = () => {
		if (intent?.type !== "delete" || !admitsIntentFn(intent)) return;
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
		readOpenFn,
		openCreateFn: () =>
			openFn({
				type: "create",
			}),
		openDeleteFn: (candidate) =>
			openFn({
				type: "delete",
				candidate,
			}),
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

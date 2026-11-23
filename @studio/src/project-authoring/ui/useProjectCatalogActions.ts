import { Cause, Effect, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useAtom, useAtomValue } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useState } from "react";

import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogCommandAtom } from "~studio/project-authoring/atom/ProjectCatalogCommandAtom";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";

type ValidProject = Extract<
	ProjectCandidateSchema.Type,
	{
		readonly type: "valid";
	}
>;
type Dialog = (
	| {
			readonly type: "create";
			/** Seeded once per opened dialog. */
			readonly initialProjectId: string;
	  }
	| {
			readonly type: "delete";
			readonly candidate: ValidProject;
	  }
) & {
	/** A dialog stays open until its own submitted request succeeds. */
	readonly openedAt: ProjectCatalogCommandAtom.Request | undefined;
};

const isDialogOpenFn = (dialog: Dialog | null, state: ProjectCatalogCommandAtom.State) =>
	dialog !== null &&
	(state.request === dialog.openedAt ||
		(state.request?.identity === dialog &&
			(state.result.waiting ||
				!AsyncResult.isSuccess(state.result) ||
				state.result.value !== dialog)));

export namespace useProjectCatalogActions {
	export interface Output {
		readonly blocked: boolean;
		readonly projects: ReadonlyArray<ProjectCandidateSchema.Type>;
		readonly errors: ReadonlyArray<unknown>;
		readonly createDialog: {
			readonly error?: unknown;
			readonly initialProjectId: string;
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
		readonly openCreateFn: () => void;
		readonly openDeleteFn: (candidate: ValidProject) => void;
		readonly requestMainMenuFn: () => void;
		readonly refreshFn: () => void;
		readonly importJsonDirectoryFn?: () => void;
		readonly dismissInvalidProjectFn?: (root: string) => void;
		readonly openProjectFolderFn?: (root: string) => void;
	}
}

/**
 * Binds the catalog panel to the process-owned catalog workflow. ProjectCatalogCommandAtom is the
 * only command admission: it runs one mutation and reread at a time, so the panel only renders it.
 */
export const useProjectCatalogActions = (): useProjectCatalogActions.Output => {
	const host = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioProjectHost)),
	);
	const router = useRouter();
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const [navigationAtom] = useState(() =>
		RendererCommandRuntime.fn((runFx: Effect.Effect<void, unknown>) =>
			runFx.pipe(
				Effect.onExit(() => Effect.yieldNow),
				Effect.forkChild({
					startImmediately: true,
				}),
				Effect.flatMap(Fiber.join),
			),
		).pipe(Atom.setIdleTTL(0)),
	);
	const [navigation, runNavigationFn] = useAtom(navigationAtom);
	const [state, runCommandFn] = useAtom(ProjectCatalogCommandAtom);
	const catalog = useAtomValue(ProjectCatalogAtom);
	const [dialog, setDialogFn] = useState<Dialog | null>(null);
	const snapshot = Option.getOrUndefined(AsyncResult.value(catalog));
	const interrupted =
		AsyncResult.isFailure(state.result) && Cause.hasInterruptsOnly(state.result.cause);
	const error = interrupted
		? undefined
		: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result));
	const open = isDialogOpenFn(dialog, state);
	const ownsRequest = dialog !== null && state.request?.identity === dialog;
	const pending = ownsRequest && (state.result.waiting || interrupted);
	const dialogError = ownsRequest ? error : undefined;
	const closeDialogFn = () => {
		if (!pending) setDialogFn(null);
	};
	return {
		blocked:
			state.result.waiting ||
			interrupted ||
			catalog.waiting ||
			routePending ||
			navigation.waiting ||
			open,
		projects: snapshot?.projects ?? [],
		errors: [
			error,
			RendererRuntime.runSync(readSettledAsyncResultErrorFx(catalog)),
			RendererRuntime.runSync(readSettledAsyncResultErrorFx(navigation)),
		],
		createDialog:
			open && dialog?.type === "create"
				? {
						error: dialogError,
						initialProjectId: dialog.initialProjectId,
						pending,
						onCancelFn: closeDialogFn,
						onCreateFn: (projectId) =>
							runCommandFn({
								action: "create",
								projectId,
								identity: dialog,
							}),
					}
				: null,
		deleteDialog:
			open && dialog?.type === "delete"
				? {
						candidate: dialog.candidate,
						error: dialogError,
						pending,
						onCancelFn: closeDialogFn,
						onConfirmFn: () =>
							runCommandFn({
								action: "delete-project",
								projectId: dialog.candidate.project.projectId,
								identity: dialog,
							}),
					}
				: null,
		openCreateFn: () =>
			setDialogFn({
				type: "create",
				initialProjectId: `project-${RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx))}`,
				openedAt: state.request,
			}),
		openDeleteFn: (candidate) =>
			setDialogFn({
				type: "delete",
				candidate,
				openedAt: state.request,
			}),
		requestMainMenuFn: () =>
			runNavigationFn(
				Effect.tryPromise(() =>
					router.navigate({
						to: "/main-menu",
					}),
				).pipe(Effect.asVoid),
			),
		refreshFn: () =>
			runCommandFn({
				action: "refresh",
			}),
		importJsonDirectoryFn:
			host === undefined
				? undefined
				: () =>
						runCommandFn({
							action: "import-json",
						}),
		dismissInvalidProjectFn:
			host === undefined
				? undefined
				: (root) =>
						runCommandFn({
							action: "dismiss-invalid-project",
							root,
						}),
		openProjectFolderFn:
			host === undefined
				? undefined
				: (root) =>
						runCommandFn({
							action: "open-project-folder",
							root,
						}),
	};
};

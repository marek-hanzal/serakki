import { Cause, Effect, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { RegistryContext, useAtom, useAtomValue } from "@effect/atom-react";
import { useCallback, useContext, useEffect, useRef } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";
import { EditorProjectDirectoryHost } from "~/project-authoring/service/EditorProjectDirectoryHost";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";
import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogRemovalsAtom } from "~/project-authoring/atom/ProjectCatalogRemovalsAtom";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

/** Binds the process-owned catalog workflow to one mounted launcher's controls. */
export const useProjectCatalogActions = () => {
	const transfer = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorProjectTransfer)),
	);
	const directories = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorProjectDirectories)),
	);
	const directoryHost = RendererRuntime.runSync(EditorProjectDirectoryHost);
	const registry = useContext(RegistryContext);
	const mountedRef = useRef(false);
	const [state, runCommandFn] = useAtom(ProjectCatalogCommandAtom);
	const catalog = useAtomValue(ProjectCatalogAtom);
	const removals = useAtomValue(ProjectCatalogRemovalsAtom);
	const catalogSnapshot = AsyncResult.value(catalog);
	const catalogError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(catalog));
	const interrupted =
		AsyncResult.isFailure(state.result) && Cause.hasInterruptsOnly(state.result.cause);
	const active =
		state.result.waiting || interrupted ? (state.request?.command.action ?? null) : null;
	const blocked = state.result.waiting || interrupted || catalog.waiting;
	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

	const readBlockedFn = useCallback(() => {
		if (!mountedRef.current) return true;
		const command = registry.get(ProjectCatalogCommandAtom).result;
		const currentCatalog = registry.get(ProjectCatalogAtom);
		return (
			command.waiting ||
			currentCatalog.waiting ||
			(AsyncResult.isFailure(command) &&
				Option.isNone(readExactCauseFailureFn(command.cause))) ||
			(AsyncResult.isFailure(currentCatalog) &&
				Option.isNone(readExactCauseFailureFn(currentCatalog.cause)))
		);
	}, [
		registry,
	]);
	const requestFn = useCallback(
		(
			command:
				| ProjectCatalogCommandAtom.Command
				| {
						readonly action: "refresh";
				  },
		) => {
			if (!readBlockedFn()) runCommandFn(command);
		},
		[
			readBlockedFn,
			runCommandFn,
		],
	);
	const createProjectFn = useCallback(
		(projectId: string, identity?: object) => {
			requestFn({
				action: "create",
				projectId,
				identity,
			});
		},
		[
			requestFn,
		],
	);
	const deleteProjectFn = useCallback(
		(projectId: string, identity?: object) => {
			requestFn({
				action: "delete-project",
				projectId,
				identity,
			});
		},
		[
			requestFn,
		],
	);
	const dismissInvalidProjectFn = useCallback(
		(root: string) => {
			requestFn({
				action: "dismiss-invalid-project",
				root,
			});
		},
		[
			requestFn,
		],
	);
	const openProjectFolderFn = useCallback(
		(root: string) => {
			requestFn({
				action: "open-project-folder",
				root,
			});
		},
		[
			requestFn,
		],
	);
	const importJsonDirectoryFn = useCallback(
		() =>
			requestFn({
				action: "import-json",
			}),
		[
			requestFn,
		],
	);
	const refreshProjectsFn = useCallback(
		() =>
			requestFn({
				action: "refresh",
			}),
		[
			requestFn,
		],
	);

	return {
		active,
		blocked,
		readBlockedFn,
		request: state.request,
		completedIdentity:
			!state.result.waiting && AsyncResult.isSuccess(state.result)
				? state.result.value
				: undefined,
		projects: Option.getOrUndefined(catalogSnapshot)?.projects ?? [],
		createProjectFn,
		deletedProjectIds: removals.deletedProjectIds,
		deleteProjectFn,
		dismissInvalidProjectFn:
			directories?.dismissInvalidProjectFx === undefined
				? undefined
				: dismissInvalidProjectFn,
		dismissedProjectRoots: removals.dismissedProjectRoots,
		error: interrupted
			? undefined
			: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result)),
		importJsonDirectoryFn:
			transfer?.importJsonDirectoryFx === undefined ? undefined : importJsonDirectoryFn,
		openProjectFolderFn:
			directoryHost.openProjectDirectoryFx === undefined ? undefined : openProjectFolderFn,
		projectCatalogError: Option.isNone(catalogSnapshot) ? catalogError : undefined,
		projectRefreshError: Option.isSome(catalogSnapshot) ? catalogError : undefined,
		refreshingProjects: catalog.waiting,
		refreshProjectsFn,
	};
};

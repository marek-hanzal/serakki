import { Cause, Effect, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { RegistryContext, useAtom, useAtomValue } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useContext, useLayoutEffect, useRef, useState } from "react";

import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import { StudioProjectTransfer } from "~studio/project-authoring/service/StudioProjectTransfer";
import { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { StudioProjectDirectories } from "~studio/project-authoring/service/StudioProjectDirectories";
import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogCommandAtom } from "~studio/project-authoring/atom/ProjectCatalogCommandAtom";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { useProjectCatalogDialogsController } from "~studio/project-authoring/ui/useProjectCatalogDialogsController";

export namespace useProjectCatalogActions {
	export interface Output {
		readonly blocked: boolean;
		readonly readBlockedFn: () => boolean;
		readonly projects: ReadonlyArray<ProjectCandidateSchema.Type>;
		readonly errors: ReadonlyArray<unknown>;
		readonly dialogs: useProjectCatalogDialogsController.Output;
		readonly requestMainMenuFn: () => void;
		readonly refreshFn: () => void;
		readonly importJsonDirectoryFn?: () => void;
		readonly dismissInvalidProjectFn?: (root: string) => void;
		readonly openProjectFolderFn?: (root: string) => void;
	}
}

const isFatalFn = (result: AsyncResult.AsyncResult<unknown, unknown>) =>
	AsyncResult.isFailure(result) && Option.isNone(readExactCauseFailureFn(result.cause));

/** Binds the process-owned catalog workflow to one mounted launcher panel visit. */
export const useProjectCatalogActions = (): useProjectCatalogActions.Output => {
	const transfer = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioProjectTransfer)),
	);
	const directories = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioProjectDirectories)),
	);
	const directoryHost = RendererRuntime.runSync(StudioProjectDirectoryHost);
	const registry = useContext(RegistryContext);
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
	const snapshot = Option.getOrUndefined(AsyncResult.value(catalog));
	const catalogError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(catalog));
	const interrupted =
		AsyncResult.isFailure(state.result) && Cause.hasInterruptsOnly(state.result.cause);
	const mountedRef = useRef(false);
	useLayoutEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

	// Reads live state so a request admitted earlier in the same event turn closes later ones.
	const admitsFn = useCallback(() => {
		if (!mountedRef.current || router.state.status === "pending") return false;
		if (registry.get(navigationAtom).waiting) return false;
		const command = registry.get(ProjectCatalogCommandAtom).result;
		const current = registry.get(ProjectCatalogAtom);
		return !command.waiting && !current.waiting && !isFatalFn(command) && !isFatalFn(current);
	}, [
		registry,
		router,
		navigationAtom,
	]);
	const createProjectFn = useCallback(
		(projectId: string, identity: object) =>
			runCommandFn({
				action: "create",
				projectId,
				identity,
			}),
		[
			runCommandFn,
		],
	);
	const deleteProjectFn = (projectId: string, identity: object) =>
		runCommandFn({
			action: "delete-project",
			projectId,
			identity,
		});
	const error = interrupted
		? undefined
		: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result));
	const dialogs = useProjectCatalogDialogsController({
		error,
		admitsFn,
		createProjectFn,
		deleteProjectFn,
	});
	const admitsPanelFn = () => admitsFn() && !dialogs.readOpenFn();
	const admitsInvalidRowFn = (root: string) => {
		if (!admitsPanelFn() || snapshot === undefined) return false;
		// A rendered row grants consent only for that canonical publication, including after panel round trips.
		const live = Option.getOrUndefined(AsyncResult.value(registry.get(ProjectCatalogAtom)));
		return (
			live === snapshot &&
			snapshot.projects.some(
				(candidate) => candidate.type === "invalid" && candidate.root === root,
			)
		);
	};

	return {
		blocked:
			state.result.waiting ||
			interrupted ||
			catalog.waiting ||
			routePending ||
			navigation.waiting ||
			dialogs.open,
		readBlockedFn: () => !admitsPanelFn(),
		projects: snapshot?.projects ?? [],
		errors: [
			error,
			catalogError,
			RendererRuntime.runSync(readSettledAsyncResultErrorFx(navigation)),
		],
		dialogs,
		requestMainMenuFn: () => {
			if (admitsPanelFn())
				runNavigationFn(
					Effect.tryPromise(() =>
						router.navigate({
							to: "/main-menu",
						}),
					).pipe(Effect.asVoid),
				);
		},
		refreshFn: () => {
			if (admitsPanelFn())
				runCommandFn({
					action: "refresh",
				});
		},
		importJsonDirectoryFn:
			transfer?.importJsonDirectoryFx === undefined
				? undefined
				: () => {
						if (admitsPanelFn())
							runCommandFn({
								action: "import-json",
							});
					},
		dismissInvalidProjectFn:
			directories?.dismissInvalidProjectFx === undefined
				? undefined
				: (root) => {
						if (admitsInvalidRowFn(root))
							runCommandFn({
								action: "dismiss-invalid-project",
								root,
							});
					},
		openProjectFolderFn:
			directoryHost.openProjectDirectoryFx === undefined
				? undefined
				: (root) => {
						if (admitsInvalidRowFn(root))
							runCommandFn({
								action: "open-project-folder",
								root,
							});
					},
	};
};

import { RegistryContext, useAtom, useAtomValue } from "@effect/atom-react";
import { Effect, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readSettledAsyncResultErrorFx } from "~studio/ui/fx/readSettledAsyncResultErrorFx";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useContext, useState, useLayoutEffect, useMemo } from "react";

import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogRemovalsAtom } from "~studio/project-authoring/atom/ProjectCatalogRemovalsAtom";

export namespace useProjectCatalogControls {
	export interface Props {
		readonly readBlockedFn: () => boolean;
		readonly refreshProjectsFn: () => void;
		readonly importJsonDirectoryFn?: () => void;
		readonly dismissInvalidProjectFn?: (root: string) => void;
		readonly openProjectFolderFn?: (root: string) => void;
	}
	export interface Output {
		readonly blocked: boolean;
		readonly error?: unknown;
		readonly requestMainMenuFn: () => void;
		readonly readBlockedFn: () => boolean;
		readonly refreshFn: () => void;
		readonly importJsonDirectoryFn?: () => void;
		readonly dismissInvalidProjectFn?: (root: string) => void;
		readonly openProjectFolderFn?: (root: string) => void;
	}
}

/** Owns one panel visit's controls; accepted catalog operations retain their existing owners. */
export const useProjectCatalogControls = ({
	readBlockedFn,
	refreshProjectsFn,
	importJsonDirectoryFn,
	dismissInvalidProjectFn,
	openProjectFolderFn,
}: useProjectCatalogControls.Props): useProjectCatalogControls.Output => {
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
	const catalog = useAtomValue(ProjectCatalogAtom);
	const snapshot = Option.getOrUndefined(AsyncResult.value(catalog));
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			readBlockedFn,
			router,
			navigationAtom,
			refreshProjectsFn,
			importJsonDirectoryFn,
			dismissInvalidProjectFn,
			openProjectFolderFn,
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
	const admitsFn = () =>
		owner.active &&
		!readBlockedFn() &&
		router.state.status !== "pending" &&
		!registry.get(navigationAtom).waiting;
	const admitsInvalidRowFn = (root: string) => {
		if (!admitsFn() || snapshot === undefined) return false;
		// A rendered row grants consent only for that canonical publication, including after panel round trips.
		const live = Option.getOrUndefined(AsyncResult.value(registry.get(ProjectCatalogAtom)));
		return (
			live === snapshot &&
			!registry.get(ProjectCatalogRemovalsAtom).dismissedProjectRoots.has(root) &&
			snapshot.projects.some(
				(candidate) => candidate.type === "invalid" && candidate.root === root,
			)
		);
	};
	return {
		blocked: routePending || navigation.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(navigation)),
		requestMainMenuFn: () => {
			if (admitsFn())
				runNavigationFn(
					Effect.tryPromise(() =>
						router.navigate({
							to: "/desktop/main-menu",
						}),
					).pipe(Effect.asVoid),
				);
		},
		readBlockedFn: () => !admitsFn(),
		refreshFn: () => {
			if (admitsFn()) refreshProjectsFn();
		},
		importJsonDirectoryFn:
			importJsonDirectoryFn === undefined
				? undefined
				: () => {
						if (admitsFn()) importJsonDirectoryFn();
					},
		dismissInvalidProjectFn:
			dismissInvalidProjectFn === undefined
				? undefined
				: (root) => {
						if (admitsInvalidRowFn(root)) dismissInvalidProjectFn(root);
					},
		openProjectFolderFn:
			openProjectFolderFn === undefined
				? undefined
				: (root) => {
						if (admitsInvalidRowFn(root)) openProjectFolderFn(root);
					},
	};
};

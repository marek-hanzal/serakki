import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useCallback, useLayoutEffect, useRef } from "react";
import { DiagnosticsFilesAvailabilityAtom } from "~/diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import { ExportDiagnosticsAtom } from "~/diagnostics/atom/ExportDiagnosticsAtom";
import { RendererLifecycleOwnerAtom } from "~/renderer/atom/RendererLifecycleOwnerAtom";
import { MainMenuExitCommandAtom } from "~/launcher/atom/MainMenuExitCommandAtom";

export namespace useMainMenuNavigationController {
	export interface Output {
		readonly canExit: boolean;
		readonly exitState: MainMenuExitCommandAtom.State;
		readonly blocked: boolean;
		readonly canNavigateFn: () => boolean;
		readonly requestExitFn: () => boolean;
		readonly requestDiagnosticsExportFn: () => void;
	}
}

/** Owns one menu visit's admission; Router, Exit and diagnostics Atoms retain accepted settlement. */
export const useMainMenuNavigationController = (): useMainMenuNavigationController.Output => {
	const router = useRouter();
	const registry = use(RegistryContext);
	const lifecycle = useAtomValue(RendererLifecycleOwnerAtom);
	const exitState = useAtomValue(MainMenuExitCommandAtom);
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	// Callbacks retained past this visit are rejected; a later visit mounts a fresh flag.
	const active = useRef(false);
	useLayoutEffect(() => {
		active.current = true;
		return () => {
			active.current = false;
		};
	}, []);
	const canNavigateFn = useCallback(() => {
		if (!active.current) return false;
		const exit = registry.get(MainMenuExitCommandAtom);
		return (
			registry.get(RendererLifecycleOwnerAtom) === lifecycle &&
			exit.kind !== "pending" &&
			exit.kind !== "requested" &&
			router.state.status !== "pending" &&
			router
				.matchRoutes(router.state.location)
				.some((route) => route.routeId === "/_app/_launcher/main-menu")
		);
	}, [
		registry,
		lifecycle,
		router,
	]);
	const requestExitFn = useCallback(() => {
		if (!canNavigateFn() || lifecycle?.requestCloseFx === undefined) return false;
		registry.set(MainMenuExitCommandAtom, undefined);
		return true;
	}, [
		canNavigateFn,
		lifecycle,
		registry,
	]);
	const requestDiagnosticsExportFn = useCallback(() => {
		if (!canNavigateFn()) return;
		const availability = registry.get(DiagnosticsFilesAvailabilityAtom);
		if (
			!AsyncResult.isSuccess(availability) ||
			availability.waiting ||
			!availability.value.canExport
		)
			return;
		registry.set(ExportDiagnosticsAtom, undefined);
	}, [
		canNavigateFn,
		registry,
	]);
	return {
		canExit: lifecycle?.requestCloseFx !== undefined,
		exitState,
		blocked: routePending || exitState.kind === "pending" || exitState.kind === "requested",
		canNavigateFn,
		requestExitFn,
		requestDiagnosticsExportFn,
	};
};

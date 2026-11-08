import { RegistryContext, useAtomRef, useAtomValue } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRef from "effect/reactivity/AtomRef";
import { use, useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { match, P } from "ts-pattern";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { DiagnosticsFilesAvailabilityAtom } from "~/application-diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import { ExportDiagnosticsAtom } from "~/application-diagnostics/atom/ExportDiagnosticsAtom";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { MainMenuExitCommandAtom } from "~/launcher/atom/MainMenuExitCommandAtom";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

export namespace useMainMenuNavigationController {
	export interface Props {
		readonly packageId: string | null;
		readonly saves: readonly GameSaveStorage.Slot[];
	}
	export interface Output {
		readonly canExit: boolean;
		readonly exitState: MainMenuExitCommandAtom.State;
		readonly blocked: boolean;
		readonly error: string | undefined;
		readonly canNavigateFn: () => boolean;
		readonly requestExitFn: () => boolean;
		readonly requestDiagnosticsExportFn: () => void;
	}
}

const errorMessageFn = (error: unknown): string => {
	try {
		return match(error)
			.with(P.instanceOf(Error), (error) => error.message)
			.otherwise((error) => String(error));
	} catch {
		return "Unknown navigation error";
	}
};

/** Owns one menu visit's admission; Router, Exit and diagnostics Atoms retain accepted settlement. */
export const useMainMenuNavigationController = ({
	packageId,
	saves,
}: useMainMenuNavigationController.Props): useMainMenuNavigationController.Output => {
	const router = useRouter();
	const registry = use(RegistryContext);
	const lifecycle = useAtomValue(RendererLifecycleOwnerAtom);
	const exitState = useAtomValue(MainMenuExitCommandAtom);
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const currentSavedAt = saves.find((save) => save.slot === "current")?.savedAt ?? null;
	const owner = useMemo(
		() => ({
			active: false,
			result: AtomRef.make<AsyncResult.AsyncResult<void, unknown>>(AsyncResult.initial()),
		}),
		[
			router,
			registry,
			lifecycle,
			packageId,
			currentSavedAt,
		],
	);
	const result = useAtomRef(owner.result);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const canNavigateFn = useCallback(() => {
		if (!owner.active) return false;
		const exit = registry.get(MainMenuExitCommandAtom);
		return (
			registry.get(RendererLifecycleOwnerAtom) === lifecycle &&
			!owner.result.value.waiting &&
			exit.kind !== "pending" &&
			exit.kind !== "requested" &&
			router.state.status !== "pending" &&
			router
				.matchRoutes(router.state.location)
				.some((route) => route.routeId === "/desktop/_launcher/main-menu")
		);
	}, [
		owner,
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
	const startNavigationFn = useCallback(
		async (event: KeyboardEvent, navigateFn: () => Promise<void>) => {
			if (!canNavigateFn()) return;
			event.preventDefault();
			const source = router.state.location;
			const pending = AsyncResult.initial<void, unknown>(true);
			owner.result.set(pending);
			let settled: AsyncResult.AsyncResult<void, unknown>;
			try {
				await navigateFn();
				settled = AsyncResult.success(undefined);
			} catch (error) {
				settled = AsyncResult.fail(error);
			}
			if (!owner.active || owner.result.value !== pending) return;
			// An overlapping route still settles, but its old error cannot publish into the visible menu.
			owner.result.set(router.state.location === source ? settled : AsyncResult.initial());
		},
		[
			canNavigateFn,
			owner,
			router,
		],
	);
	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (!owner.active) return;
			if (event.defaultPrevented || event.repeat || event.isComposing) return;
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			if (
				event.target instanceof HTMLElement &&
				(event.target.isContentEditable ||
					event.target.closest("input, textarea, select") !== null)
			)
				return;
			match(event.key)
				.with("c", () => {
					if (packageId === null || currentSavedAt === null) return;
					const catalog = registry.get(CatalogAtom);
					if (
						!match(catalog)
							.with(
								{
									type: "ready",
								},
								({ games }) => games.some((game) => game.packageId === packageId),
							)
							.otherwise(() => false)
					)
						return;
					void startNavigationFn(event, () =>
						router.navigate({
							to: "/desktop/enter-game/$packageId",
							params: {
								packageId,
							},
						}),
					);
				})
				.with("g", () => {
					if (SerakkiBuild.mode === "mini") return;
					void startNavigationFn(event, () =>
						router.navigate({
							to: "/desktop/games",
						}),
					);
				})
				.with("s", () => {
					void startNavigationFn(event, () =>
						router.navigate({
							to: "/desktop/settings",
						}),
					);
				})
				.with("a", () => {
					void startNavigationFn(event, () =>
						router.navigate({
							to: "/desktop/about",
						}),
					);
				})
				.with("e", () => {
					if (requestExitFn()) event.preventDefault();
				})
				.otherwise(() => undefined);
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		owner,
		registry,
		router,
		packageId,
		currentSavedAt,
		startNavigationFn,
		requestExitFn,
	]);
	return {
		canExit: lifecycle?.requestCloseFx !== undefined,
		exitState,
		blocked:
			result.waiting ||
			routePending ||
			exitState.kind === "pending" ||
			exitState.kind === "requested",
		error: AsyncResult.isFailure(result)
			? errorMessageFn(Option.getOrUndefined(readExactCauseFailureFn(result.cause)))
			: undefined,
		canNavigateFn,
		requestExitFn,
		requestDiagnosticsExportFn,
	};
};

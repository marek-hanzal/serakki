import { RegistryContext, useAtom, useAtomValue } from "@effect/atom-react";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Effect, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { GameDirectorySelectionAvailableAtom } from "~/game-selector/atom/GameDirectorySelectionAvailableAtom";
import { useGames } from "~/game-selector/ui/useGames";

type SelectorCommandFx = Effect.Effect<void, unknown, GameDirectoryCatalog>;

/** Owns one mounted selector's complete commands; catalog mutation settlement stays canonical. */
export const useGameDirectorySelectorActions = ({
	externallyBlocked = false,
	readExternallyBlockedFn,
}: useGameDirectorySelectorActions.Props = {}): useGameDirectorySelectorActions.Output => {
	const { state } = useGames();
	const registry = useContext(RegistryContext);
	const directorySelection = useAtomValue(GameDirectorySelectionAvailableAtom);
	const canImport = AsyncResult.isSuccess(directorySelection) && directorySelection.value;
	const navigateFn = useNavigate();
	const router = useRouter();
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const mountedRef = useRef(false);
	const importSequenceRef = useRef(0);
	const [importCard, setImportCardFn] =
		useState<useGameDirectorySelectorActions.ImportCard>(null);
	const [commandAtom] = useState(() =>
		RendererCommandRuntime.fn((runFx: SelectorCommandFx) =>
			runFx.pipe(
				// A synchronous native result still retains this turn's selector admission.
				Effect.onExit(() => Effect.yieldNow),
				Effect.forkChild({
					startImmediately: true,
				}),
				Effect.flatMap(Fiber.join),
			),
		).pipe(Atom.setIdleTTL(0)),
	);
	const [result, runCommandFn] = useAtom(commandAtom);
	let actionError: unknown;
	if (!result.waiting && AsyncResult.isFailure(result)) {
		const failure = readExactCauseFailureFn(result.cause);
		if (Option.isNone(failure)) throw result.cause;
		actionError = failure.value;
	}

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

	const readBlockedFn = useCallback(() => {
		// A card's accepted navigation closes catalog admission before React can disable its controls.
		if (!mountedRef.current || externallyBlocked || router.state.status === "pending")
			return true;
		if (readExternallyBlockedFn?.() === true) return true;
		const current = registry.get(commandAtom);
		if (current.waiting) return true;
		if (AsyncResult.isFailure(current) && Option.isNone(readExactCauseFailureFn(current.cause)))
			return true;
		const catalogState = registry.get(CatalogAtom);
		return catalogState.type === "loading" || catalogState.type === "fatal";
	}, [
		externallyBlocked,
		readExternallyBlockedFn,
		registry,
		commandAtom,
		router,
	]);
	const requestFn = useCallback(
		(runFx: SelectorCommandFx) => {
			if (readBlockedFn()) return;
			runCommandFn(runFx);
		},
		[
			readBlockedFn,
			runCommandFn,
		],
	);
	const requestMainMenuFn = useCallback(() => {
		requestFn(
			Effect.tryPromise({
				try: () =>
					navigateFn({
						to: "/desktop/main-menu",
					}),
				catch: (cause) => cause,
			}),
		);
	}, [
		requestFn,
		navigateFn,
	]);

	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			requestMainMenuFn();
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		requestMainMenuFn,
	]);

	const uploadFn = useCallback(() => {
		requestFn(
			Effect.gen(function* () {
				const selection = yield* GameDirectorySelection;
				if (selection.selectImportDirectoryFx === undefined)
					return yield* Effect.fail(
						new Error("GameDirectory file selection is unavailable."),
					);
				const sourcePath = yield* selection.selectImportDirectoryFx;
				if (sourcePath === null || !mountedRef.current) return;
				const sequence = ++importSequenceRef.current;
				setImportCardFn({
					type: "pending",
					sequence,
					existingPackageIds:
						state.type === "ready"
							? state.games.map((directory) => directory.packageId)
							: [],
				});
				const catalog = yield* GameDirectoryCatalog;
				const directory = yield* catalog.importFileFx(sourcePath);
				if (mountedRef.current)
					setImportCardFn({
						type: "complete",
						sequence,
						packageId: directory.packageId,
					});
			}).pipe(
				Effect.ensuring(
					Effect.sync(() => {
						if (mountedRef.current)
							setImportCardFn((current) =>
								current?.type === "pending" ? null : current,
							);
					}),
				),
			),
		);
	}, [
		requestFn,
		state,
	]);
	const removeGameDirectoryFn = useCallback(
		(packageId: string) => {
			requestFn(
				GameDirectoryCatalog.pipe(Effect.flatMap((catalog) => catalog.removeFx(packageId))),
			);
		},
		[
			requestFn,
		],
	);
	const refreshGamesFn = useCallback(() => {
		requestFn(
			Effect.gen(function* () {
				const catalog = yield* GameDirectoryCatalog;
				yield* catalog.refreshFx;
				yield* Effect.tryPromise({
					try: () => router.invalidate(),
					catch: (cause) => cause,
				});
			}),
		);
	}, [
		requestFn,
		router,
	]);

	return {
		state,
		canImport,
		importCard,
		blocked: externallyBlocked || routePending || result.waiting || state.type === "loading",
		readBlockedFn,
		actionError,
		uploadFn,
		removeGameDirectoryFn,
		refreshGamesFn,
		requestMainMenuFn,
	};
};

export namespace useGameDirectorySelectorActions {
	export interface Props {
		readonly externallyBlocked?: boolean;
		readonly readExternallyBlockedFn?: () => boolean;
	}

	export interface Output {
		readonly state: GameDirectoryCatalog.State;
		readonly canImport: boolean;
		readonly importCard: ImportCard;
		readonly blocked: boolean;
		readonly readBlockedFn: () => boolean;
		readonly actionError?: unknown;
		readonly uploadFn: () => void;
		readonly removeGameDirectoryFn: (packageId: string) => void;
		readonly refreshGamesFn: () => void;
		readonly requestMainMenuFn: () => void;
	}

	/** Presentation identity only; package data stays in the authoritative catalog. */
	export type ImportCard =
		| {
				readonly type: "pending";
				readonly sequence: number;
				readonly existingPackageIds: readonly string[];
		  }
		| {
				readonly type: "complete";
				readonly sequence: number;
				readonly packageId: string;
		  }
		| null;
}

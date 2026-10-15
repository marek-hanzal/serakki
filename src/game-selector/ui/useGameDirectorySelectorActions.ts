import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Exit, Option, type Cause } from "effect";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import {
	GameDirectorySelectionAvailableAtom,
	selectGameDirectoryImportFileAtom,
} from "~/game-selector/atom/selectGameDirectoryImportFileAtom";
import { importGameDirectoryFileAtom } from "~/game-selector/atom/importGameDirectoryFileAtom";
import { refreshGameDirectoryCatalogAtom } from "~/game-selector/atom/refreshGameDirectoryCatalogAtom";
import { removeGameDirectoryAtom } from "~/game-selector/atom/removeGameDirectoryAtom";
import { useGames } from "~/game-selector/ui/useGames";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

type BusyAction = "import" | "refresh" | "remove";
type ActiveAction = BusyAction | "exit";

/** Owns selector actions, exit navigation, mounted guards, and Escape lifecycle. */
export const useGameDirectorySelectorActions = ({ externallyBlocked = false } = {}) => {
	const { state } = useGames();
	const directorySelection = useAtomValue(GameDirectorySelectionAvailableAtom);
	const canImport = AsyncResult.isSuccess(directorySelection) && directorySelection.value;
	// Promise-mode command results are atom-wide, so the selector claims one exclusive action
	// before invoking a setter and owns the complete awaited catalog or storage action.
	const selectFileFn = useAtomSet(selectGameDirectoryImportFileAtom, {
		mode: "promiseExit",
	});
	const importFileFn = useAtomSet(importGameDirectoryFileAtom, {
		mode: "promise",
	});
	const removeFn = useAtomSet(removeGameDirectoryAtom, {
		mode: "promise",
	});
	const refreshFn = useAtomSet(refreshGameDirectoryCatalogAtom, {
		mode: "promise",
	});
	const navigateFn = useNavigate();
	const router = useRouter();
	const mountedRef = useRef(false);
	const importSequenceRef = useRef(0);
	const [importCard, setImportCardFn] =
		useState<useGameDirectorySelectorActions.ImportCard>(null);
	const [actionError, setActionErrorFn] = useState<unknown>();
	const [actionCause, setActionCauseFn] = useState<Cause.Cause<unknown>>();
	const { active, claimFn, releaseFn } = useExclusiveAction<ActiveAction>();
	if (actionCause !== undefined) throw actionCause;

	const settleAuxiliaryFailureFn = useCallback((cause: Cause.Cause<unknown>) => {
		if (!mountedRef.current) return;
		const failure = readExactCauseFailureFn(cause);
		if (Option.isSome(failure)) setActionErrorFn(failure.value);
		else setActionCauseFn(cause);
	}, []);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

	const requestMainMenuFn = useCallback(() => {
		if (externallyBlocked || state.type === "loading" || !claimFn("exit")) return;
		setActionErrorFn(undefined);
		void (async () => {
			try {
				await navigateFn({
					to: "/desktop/main-menu",
				});
			} catch (error) {
				if (mountedRef.current) setActionErrorFn(error);
			} finally {
				releaseFn("exit");
			}
		})();
	}, [
		claimFn,
		externallyBlocked,
		navigateFn,
		releaseFn,
		state.type,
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

	const uploadFn = useCallback(async () => {
		if (externallyBlocked || state.type === "loading" || !claimFn("import")) {
			return;
		}
		setActionErrorFn(undefined);
		try {
			const selection = await selectFileFn(undefined);
			if (Exit.isFailure(selection)) {
				settleAuxiliaryFailureFn(selection.cause);
				return;
			}
			const sourcePath = selection.value;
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
			const directory = await importFileFn(sourcePath);
			if (mountedRef.current) {
				setImportCardFn({
					type: "complete",
					sequence,
					packageId: directory.packageId,
				});
			}
		} catch (error) {
			if (mountedRef.current) setActionErrorFn(error);
		} finally {
			if (mountedRef.current) {
				setImportCardFn((current) => (current?.type === "pending" ? null : current));
			}
			releaseFn("import");
		}
	}, [
		claimFn,
		externallyBlocked,
		importFileFn,
		selectFileFn,
		settleAuxiliaryFailureFn,
		releaseFn,
		state,
	]);

	const runBusyActionFn = useCallback(
		(action: Exclude<BusyAction, "import">, operationFn: () => Promise<unknown>) => {
			if (externallyBlocked || state.type === "loading" || !claimFn(action)) return;
			setActionErrorFn(undefined);
			void operationFn()
				.catch((error: unknown) => {
					if (mountedRef.current) setActionErrorFn(error);
				})
				.finally(() => releaseFn(action));
		},
		[
			claimFn,
			externallyBlocked,
			releaseFn,
			state.type,
		],
	);

	const removeGameDirectoryFn = useCallback(
		(packageId: string) => runBusyActionFn("remove", () => removeFn(packageId)),
		[
			removeFn,
			runBusyActionFn,
		],
	);

	const refreshGamesFn = useCallback(
		() =>
			runBusyActionFn("refresh", async () => {
				await refreshFn();
				await router.invalidate();
			}),
		[
			refreshFn,
			router,
			runBusyActionFn,
		],
	);

	return {
		state,
		canImport,
		importCard,
		blocked: externallyBlocked || active !== null || state.type === "loading",
		actionError,
		uploadFn,
		removeGameDirectoryFn,
		refreshGamesFn,
		requestMainMenuFn,
	};
};

export namespace useGameDirectorySelectorActions {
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

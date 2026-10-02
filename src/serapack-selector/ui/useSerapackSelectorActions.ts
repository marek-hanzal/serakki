import { useAtomSet } from "@effect/atom-react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { selectSerapackImportFileAtom } from "~/serapack-selector/atom/selectSerapackImportFileAtom";
import { importSerapackFileAtom } from "~/serapack-selector/atom/importSerapackFileAtom";
import { openUserSerapackDirectoryAtom } from "~/serapack-selector/atom/openUserSerapackDirectoryAtom";
import { refreshSerapackCatalogAtom } from "~/serapack-selector/atom/refreshSerapackCatalogAtom";
import { removeSerapackAtom } from "~/serapack-selector/atom/removeSerapackAtom";
import { useSerapacks } from "~/serapack-selector/ui/useSerapacks";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

type BusyAction = "import" | "open-directory" | "refresh" | "remove";
type ActiveAction = BusyAction | "exit";

/** Owns selector actions, exit navigation, mounted guards, and Escape lifecycle. */
export const useSerapackSelectorActions = ({ externallyBlocked = false } = {}) => {
	const { state } = useSerapacks();
	// TODO(#397): Revalidate stable promise-mode ownership, rejection, and interruption
	// semantics; keep it only while this mounted selector owns the complete async action.
	// Promise-mode command results are atom-wide, so the selector claims one exclusive action
	// before invoking a setter and never overlaps awaited catalog or storage calls.
	const selectFileFn = useAtomSet(selectSerapackImportFileAtom, {
		mode: "promise",
	});
	const importFileFn = useAtomSet(importSerapackFileAtom, {
		mode: "promise",
	});
	const removeFn = useAtomSet(removeSerapackAtom, {
		mode: "promise",
	});
	const refreshFn = useAtomSet(refreshSerapackCatalogAtom, {
		mode: "promise",
	});
	const openUserDirectoryFn = useAtomSet(openUserSerapackDirectoryAtom, {
		mode: "promise",
	});
	const navigateFn = useNavigate();
	const router = useRouter();
	const mountedRef = useRef(false);
	const importSequenceRef = useRef(0);
	const [importCard, setImportCardFn] = useState<useSerapackSelectorActions.ImportCard>(null);
	const [actionError, setActionErrorFn] = useState<unknown>();
	const { active, claimFn, releaseFn } = useExclusiveAction<ActiveAction>();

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
					to: "/main-menu",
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
			const sourcePath = await selectFileFn(undefined);
			if (sourcePath === null || !mountedRef.current) return;
			const sequence = ++importSequenceRef.current;
			setImportCardFn({
				type: "pending",
				sequence,
				existingPackageIds:
					state.type === "ready"
						? state.serapacks.map((serapack) => serapack.packageId)
						: [],
			});
			const serapack = await importFileFn(sourcePath);
			if (mountedRef.current) {
				setImportCardFn({
					type: "complete",
					sequence,
					packageId: serapack.packageId,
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

	const removeSerapackFn = useCallback(
		(packageId: string) => runBusyActionFn("remove", () => removeFn(packageId)),
		[
			removeFn,
			runBusyActionFn,
		],
	);

	const refreshSerapacksFn = useCallback(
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

	const openSerapackDirectoryFn = useCallback(
		() => runBusyActionFn("open-directory", () => openUserDirectoryFn()),
		[
			openUserDirectoryFn,
			runBusyActionFn,
		],
	);

	return {
		state,
		importCard,
		blocked: externallyBlocked || active !== null || state.type === "loading",
		actionError,
		uploadFn,
		removeSerapackFn,
		refreshSerapacksFn,
		openSerapackDirectoryFn,
		requestMainMenuFn,
	};
};

export namespace useSerapackSelectorActions {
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

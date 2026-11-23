import {
	type PropsWithChildren,
	useCallback,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import * as AtomRef from "effect/reactivity/AtomRef";

import { GameMenuContext } from "~/game-menu/context/GameMenuContext";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";

interface GameMenuState {
	readonly phase: GameMenuControl.Phase;
	readonly activeAction: GameMenuControl.Action | null;
	readonly transition: object;
}

const initialState = {
	phase: "closed",
	activeAction: null,
	transition: {},
} as const satisfies GameMenuState;

/** Owns menu presentation transitions and the synchronous UI action claim for one game shell. */
export const GameMenuProvider = ({
	children,
	keyboardEnabled,
}: PropsWithChildren<{
	/** Escape toggles the menu only where the shell renders one. */
	readonly keyboardEnabled: boolean;
}>) => {
	const [owner] = useState(() => AtomRef.make<GameMenuState>(initialState));
	const readStateFn = useCallback(
		() => owner.value,
		[
			owner,
		],
	);
	const subscribeFn = useCallback(
		(notifyFn: () => void) => owner.subscribe(notifyFn),
		[
			owner,
		],
	);
	const readPhaseFn = useCallback(
		() => owner.value.phase,
		[
			owner,
		],
	);
	const isInteractionBlockedFn = useCallback(
		() => owner.value.phase !== "closed" || owner.value.activeAction !== null,
		[
			owner,
		],
	);
	const state = useSyncExternalStore(subscribeFn, readStateFn, readStateFn);
	const publishFn = useCallback(
		(next: GameMenuState) => {
			const current = owner.value;
			if (current.phase === next.phase && current.activeAction === next.activeAction) return;
			owner.set({
				...next,
				// Action settlement cannot replace the identity of an animation still in flight.
				transition: current.phase === next.phase ? current.transition : {},
			});
		},
		[
			owner,
		],
	);
	const closeFn = useCallback(() => {
		const current = owner.value;
		if (
			current.activeAction !== null ||
			current.phase === "closed" ||
			current.phase === "exiting"
		) {
			return;
		}
		publishFn({
			...current,
			phase: "exiting",
		});
	}, [
		owner,
		publishFn,
	]);
	const openForSystemPauseFn = useCallback(() => {
		const current = owner.value;
		if (current.phase !== "closed" && current.phase !== "exiting") return;
		publishFn({
			...current,
			phase: "entering",
		});
	}, [
		owner,
		publishFn,
	]);
	const toggleFn = useCallback(() => {
		const current = owner.value;
		if (current.activeAction !== null || current.phase === "exiting") return;
		publishFn({
			...current,
			phase: current.phase === "closed" ? "entering" : "exiting",
		});
	}, [
		owner,
		publishFn,
	]);
	const beginActionFn = useCallback(
		(action: GameMenuControl.Action) => {
			const current = owner.value;
			if (current.activeAction !== null) return false;
			if (
				current.phase !== "open" &&
				!(current.phase === "closed" && (action === "save" || action === "load"))
			)
				return false;
			publishFn({
				...current,
				activeAction: action,
			});
			return true;
		},
		[
			owner,
			publishFn,
		],
	);
	const completeActionFn = useCallback(
		(action: GameMenuControl.Action) => {
			const current = owner.value;
			if (current.activeAction !== action) return;
			publishFn({
				...current,
				activeAction: null,
			});
		},
		[
			owner,
			publishFn,
		],
	);
	const completeEnterFn = useCallback(() => {
		const current = owner.value;
		if (current.phase !== "entering" || current.transition !== state.transition) return false;
		publishFn({
			...current,
			phase: "open",
		});
		return true;
	}, [
		owner,
		publishFn,
		state.transition,
	]);
	const completeExitFn = useCallback(() => {
		const current = owner.value;
		if (current.phase !== "exiting" || current.transition !== state.transition) return false;
		publishFn(initialState);
		return true;
	}, [
		owner,
		publishFn,
		state.transition,
	]);

	useEffect(() => {
		if (!keyboardEnabled) return;
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			const current = owner.value;
			if (current.activeAction !== null || current.phase === "exiting") {
				event.preventDefault();
				return;
			}
			event.preventDefault();
			toggleFn();
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		owner,
		keyboardEnabled,
		toggleFn,
	]);

	const control = useMemo<GameMenuControl>(
		() => ({
			phase: state.phase,
			activeAction: state.activeAction,
			readPhaseFn,
			isInteractionBlockedFn,
			subscribeFn,
			openForSystemPauseFn,
			closeFn,
			beginActionFn,
			completeActionFn,
			completeEnterFn,
			completeExitFn,
		}),
		[
			beginActionFn,
			closeFn,
			completeActionFn,
			completeEnterFn,
			completeExitFn,
			openForSystemPauseFn,
			state,
			readPhaseFn,
			isInteractionBlockedFn,
			subscribeFn,
		],
	);

	return <GameMenuContext.Provider value={control}>{children}</GameMenuContext.Provider>;
};

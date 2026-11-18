import * as AtomRef from "effect/reactivity/AtomRef";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";

/** Owns one mounted presentation action claim with same-tick admission. */
export const useExclusiveAction = <Action extends string | object>() => {
	const [owner] = useState(() => AtomRef.make<Action | null>(null));
	const readActiveFn = useCallback(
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
	const active = useSyncExternalStore(subscribeFn, readActiveFn, readActiveFn);
	const claimFn = useCallback(
		(action: Action) => {
			if (owner.value !== null) return false;
			owner.set(action);
			return true;
		},
		[
			owner,
		],
	);
	const releaseFn = useCallback(
		(action: Action) => {
			if (owner.value !== action) return;
			owner.set(null);
		},
		[
			owner,
		],
	);
	return useMemo(
		() => ({
			active,
			readActiveFn,
			claimFn,
			releaseFn,
		}),
		[
			active,
			readActiveFn,
			claimFn,
			releaseFn,
		],
	);
};

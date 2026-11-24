import { type CommitLocationOptions, type ParsedLocation, useRouter } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useMemo } from "react";

export namespace useStudioReturnNavigation {
	/** A built destination; `resetScroll: false` keeps the scroll a search-only replacement must not reset. */
	export type Target = ParsedLocation & Pick<CommitLocationOptions, "resetScroll">;

	export interface Props {
		/** Identifies the routed owner; replacing it releases its waiting native blocker. */
		readonly owner: object;
		/** Live ownership of the source location, read at call time and by the native blocker. */
		readonly ownsSourceFn: () => boolean;
	}
	export interface Output {
		readonly returnFn: (target: Target, replace?: boolean) => Promise<void>;
	}
}

/** Returns one routed owner without allowing delayed native history to overwrite a successor. */
export const useStudioReturnNavigation = ({
	owner,
	ownsSourceFn,
}: useStudioReturnNavigation.Props): useStudioReturnNavigation.Output => {
	const router = useRouter();
	const lease = useMemo(
		() => ({
			releaseFn: (): void => undefined,
		}),
		[
			owner,
			router,
		],
	);
	// A retired owner stops its native blocker at once instead of after the waiting commit settles.
	useLayoutEffect(
		() => () => lease.releaseFn(),
		[
			lease,
		],
	);
	const returnFn = useCallback(
		async (target: useStudioReturnNavigation.Target, replace = false) => {
			if (!ownsSourceFn()) return;
			// Router commits chain, so a waiting predecessor blocker would otherwise veto a later return to its target.
			lease.releaseFn();
			const origin = router.history.location;
			let active = true;
			const stopFn = router.history.block({
				enableBeforeUnload: false,
				blockerFn: ({ nextLocation }) =>
					nextLocation.href === target.publicHref &&
					(!active || !ownsSourceFn() || router.history.location !== origin),
			});
			const releaseFn = () => {
				// Native history may already hold this blocker across an awaited leave decision.
				active = false;
				stopFn();
			};
			lease.releaseFn = releaseFn;
			try {
				await router.commitLocation({
					...target,
					replace,
				});
			} finally {
				releaseFn();
			}
		},
		[
			lease,
			ownsSourceFn,
			router,
		],
	);
	return {
		returnFn,
	};
};

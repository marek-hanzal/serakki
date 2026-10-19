import { type ParsedLocation, useRouter } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useMemo } from "react";

export namespace useEditorReturnNavigation {
	export interface Props {
		readonly owner: object;
		readonly ownsSourceFn: () => boolean;
	}
	export interface Output {
		readonly isCurrentFn: () => boolean;
		readonly returnFn: (target: ParsedLocation, replace?: boolean) => Promise<void>;
	}
}

/** Returns one routed owner without allowing delayed native history to overwrite a successor. */
export const useEditorReturnNavigation = ({
	owner,
	ownsSourceFn,
}: useEditorReturnNavigation.Props): useEditorReturnNavigation.Output => {
	const router = useRouter();
	const lease = useMemo(
		() => ({
			active: false,
			releaseFn: (): void => undefined,
		}),
		[
			owner,
			router,
		],
	);
	useLayoutEffect(() => {
		lease.active = true;
		return () => {
			lease.active = false;
			lease.releaseFn();
		};
	}, [
		lease,
	]);
	const isCurrentFn = useCallback(
		() => lease.active && ownsSourceFn(),
		[
			lease,
			ownsSourceFn,
		],
	);
	const returnFn = useCallback(
		async (target: ParsedLocation, replace = false) => {
			if (!isCurrentFn()) return;
			const origin = router.history.location;
			let active = true;
			const stopFn = router.history.block({
				enableBeforeUnload: false,
				blockerFn: ({ nextLocation }) =>
					nextLocation.href === target.publicHref &&
					(!active || !isCurrentFn() || router.history.location !== origin),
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
			isCurrentFn,
			router,
		],
	);
	return {
		isCurrentFn,
		returnFn,
	};
};

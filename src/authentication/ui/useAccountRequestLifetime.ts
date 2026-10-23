import { useLayoutEffect, useMemo } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

/** Login and registration own one code request for their mounted return target and native navigation. */
export const useAccountRequestLifetime = ({
	returnTo,
}: useAccountRequestLifetime.Props): useAccountRequestLifetime.Output => {
	const router = useRouter();
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const { active, readActiveFn, claimFn, releaseFn } = useExclusiveAction<AbortController>();
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			returnTo,
		],
	);
	// Retire observation without remounting the native email or Terms drafts, including during hydration.
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
			const request = readActiveFn();
			if (request === null) return;
			request.abort();
			releaseFn(request);
		};
	}, [
		owner,
		readActiveFn,
		releaseFn,
	]);
	const readNavigationAdmittedFn = () => owner.active && router.state.status !== "pending";
	return {
		owner,
		pending: active !== null || routePending,
		readActiveFn,
		claimFn,
		releaseFn,
		readNavigationAdmittedFn,
	};
};

export namespace useAccountRequestLifetime {
	export interface Props {
		readonly returnTo: string | undefined;
	}
	export interface Output {
		readonly owner: {
			readonly active: boolean;
		};
		readonly pending: boolean;
		readonly readActiveFn: () => AbortController | null;
		readonly claimFn: (request: AbortController) => boolean;
		readonly releaseFn: (request: AbortController) => void;
		readonly readNavigationAdmittedFn: () => boolean;
	}
}

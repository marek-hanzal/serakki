import { useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useState } from "react";

export namespace useMyVisitNavigation {
	export interface Output {
		readonly blocked: boolean;
		readonly readAdmittedFn: () => boolean;
	}
}

/** A mounted account page borrows its native history entry; Back restores that visit without another owner. */
export const useMyVisitNavigation = (): useMyVisitNavigation.Output => {
	const router = useRouter();
	const [visit] = useState(() => ({
		key: router.state.location.state.__TSR_key,
		active: false,
	}));
	useLayoutEffect(() => {
		visit.active = true;
		return () => {
			visit.active = false;
		};
	}, [
		visit,
	]);
	const blocked = useRouterState({
		select: (state) =>
			state.status === "pending" || state.location.state.__TSR_key !== visit.key,
	});
	const readAdmittedFn = useCallback(
		() =>
			visit.active &&
			router.state.status !== "pending" &&
			router.state.location.state.__TSR_key === visit.key,
		[
			router,
			visit,
		],
	);
	return {
		blocked,
		readAdmittedFn,
	};
};

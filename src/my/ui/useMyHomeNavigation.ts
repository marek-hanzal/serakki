import { useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useState } from "react";

export namespace useMyHomeNavigation {
	export interface Output {
		readonly blocked: boolean;
		readonly readAdmittedFn: () => boolean;
	}
}

/** A Home borrows its native history entry; Back restores that visit without another navigation owner. */
export const useMyHomeNavigation = (): useMyHomeNavigation.Output => {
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

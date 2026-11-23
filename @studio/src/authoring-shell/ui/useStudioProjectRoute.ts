import { useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback } from "react";
import { isMatching } from "ts-pattern";

export namespace useStudioProjectRoute {
	export interface Output {
		/** Rendered projection of `ownsFn` for disabling project controls during a departure. */
		readonly current: boolean;
		/** Read at call time: a pending navigation to another project or outside Studio already disowns it. */
		readonly ownsFn: () => boolean;
	}
}

/** Owns whether the Router's current or pending location still belongs to one Studio project. */
export const useStudioProjectRoute = (projectId: string): useStudioProjectRoute.Output => {
	const router = useRouter();
	const ownsFn = useCallback(
		() =>
			router.matchRoutes(router.state.location).some(
				isMatching({
					fullPath: "/studio/$projectId",
					params: {
						projectId,
					},
				}),
			),
		[
			router,
			projectId,
		],
	);
	const current = useRouterState({
		select: () => ownsFn(),
	});
	return {
		current,
		ownsFn,
	};
};

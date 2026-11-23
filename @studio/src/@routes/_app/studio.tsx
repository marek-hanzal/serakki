import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, Outlet, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { StudioHostNavigationContext } from "~studio/authoring-shell/ui/StudioHostNavigationContext";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";

import { refreshStudioServiceStatusFx } from "~studio/project-authoring/fx/refreshStudioServiceStatusFx";

const useDesktopStudioHostNavigation = (): StudioHostNavigation => {
	const router = useRouter();
	return useMemo<StudioHostNavigation>(
		() => ({
			leaveFn: () =>
				router.navigate({
					to: "/projects",
				}),
		}),
		[
			router,
		],
	);
};

const DesktopStudioContainer = () => {
	const navigation = useDesktopStudioHostNavigation();
	return (
		<div className="h-dvh min-h-0">
			<StudioHostNavigationContext value={navigation}>
				<Outlet />
			</StudioHostNavigationContext>
		</div>
	);
};

/** Studio admits only its own project host; its menu never acquires an installed Game. */
export const Route = createFileRoute("/_app/studio")({
	component: createClientOnlyFn(DesktopStudioContainer),
	beforeLoad: async ({ abortController, context, preload }) => {
		if (preload) return;
		const studioStatus = await context.rendererRuntime.runPromise(
			refreshStudioServiceStatusFx,
			{
				signal: abortController.signal,
			},
		);
		if (studioStatus.type === "unavailable") {
			throw redirect({
				to: "/main-menu",
				replace: true,
			});
		}
	},
});

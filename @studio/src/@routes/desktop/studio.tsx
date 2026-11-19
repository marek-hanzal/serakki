import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, Outlet, useRouter } from "@tanstack/react-router";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";
import { useMemo } from "react";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";
import { Effect } from "effect";

import { refreshStudioServiceStatusFx } from "~studio/project-authoring/fx/refreshStudioServiceStatusFx";

const useDesktopStudioHostNavigation = (): StudioHostNavigation => {
	const router = useRouter();
	return useMemo<StudioHostNavigation>(
		() => ({
			leaveFn: (_reason, signal) =>
				router.options.context.rendererRuntime.runPromise(
					Effect.gen(function* () {
						yield* Effect.promise(() =>
							router.navigate({
								to: "/desktop/projects",
							}),
						);
					}),
					{
						signal,
					},
				),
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
			<StudioEntryProvider value="/desktop/studio/$projectId">
				<StudioHostNavigationProvider value={navigation}>
					<Outlet />
				</StudioHostNavigationProvider>
			</StudioEntryProvider>
		</div>
	);
};

/** Studio admits only its own project host; its menu never acquires an installed Game. */
export const Route = createFileRoute("/desktop/studio")({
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
				to: "/desktop/main-menu",
				replace: true,
			});
		}
	},
});

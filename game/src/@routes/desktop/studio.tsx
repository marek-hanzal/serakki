import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, Outlet, useRouter } from "@tanstack/react-router";
import { StudioEntryProvider } from "~/studio-entry/ui/StudioEntryProvider";
import { useMemo } from "react";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import type { StudioHostNavigation } from "~/authoring-shell/type/StudioHostNavigation";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { Effect } from "effect";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { refreshStudioServiceStatusFx } from "~/project-authoring/fx/refreshStudioServiceStatusFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

const useDesktopStudioHostNavigation = (): StudioHostNavigation => {
	const router = useRouter();
	return useMemo<StudioHostNavigation>(
		() => ({
			leaveFn: (_reason, signal) =>
				router.options.context.rendererRuntime.runPromise(
					Effect.gen(function* () {
						const catalog = yield* GameDirectoryCatalog;
						// Retirement interrupts this waiter, never the accepted catalog mutation.
						yield* catalog.awaitIdleFx;
						yield* Effect.promise(() =>
							router.navigate({
								to: "/desktop/games",
								search: {
									initialCollection: "projects",
								},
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

/** Desktop entry joins installed ownership; active Games still leave through their final-save route. */
export const Route = createFileRoute("/desktop/studio")({
	component: createClientOnlyFn(DesktopStudioContainer),
	beforeLoad: async ({ abortController, context, preload }) => {
		if (SerakkiBuild.mode === "mini") {
			throw redirect({
				to: "/desktop/main-menu",
				replace: true,
			});
		}
		if (preload) return;
		const resource = await context.rendererRuntime.runPromise(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.prepareStudioHandoffFx)),
			{
				signal: abortController.signal,
			},
		);
		if (resource !== null) {
			throw redirect({
				to: "/desktop/game/$packageId/action/leave",
				params: {
					packageId: resource.game.directory.packageId,
				},
				search: {
					destination: "games",
				},
				replace: true,
			});
		}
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

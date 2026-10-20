import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, Outlet, useRouter } from "@tanstack/react-router";
import { StudioEntryProvider } from "~/editor-entry/ui/StudioEntryProvider";
import { useMemo } from "react";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import type { EditorHostNavigation } from "~/authoring-shell/type/EditorHostNavigation";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { Effect } from "effect";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { refreshEditorServiceStatusFx } from "~/project-authoring/fx/refreshEditorServiceStatusFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

const useDesktopEditorHostNavigation = (): EditorHostNavigation => {
	const router = useRouter();
	return useMemo<EditorHostNavigation>(
		() => ({
			leaveFn: (reason, signal) =>
				router.options.context.rendererRuntime.runPromise(
					Effect.gen(function* () {
						const catalog = yield* GameDirectoryCatalog;
						// Retirement interrupts this waiter, never the accepted catalog mutation.
						yield* catalog.awaitIdleFx;
						yield* Effect.promise(() =>
							router.navigate({
								to: reason === "back" ? "/desktop/games" : "/desktop/main-menu",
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

const DesktopEditorContainer = () => {
	const navigation = useDesktopEditorHostNavigation();
	return (
		<div className="h-dvh min-h-0">
			<StudioEntryProvider value="/desktop/studio/$projectId">
				<EditorHostNavigationProvider value={navigation}>
					<Outlet />
				</EditorHostNavigationProvider>
			</StudioEntryProvider>
		</div>
	);
};

/** Desktop entry joins installed ownership; active Games still leave through their final-save route. */
export const Route = createFileRoute("/desktop/studio")({
	component: createClientOnlyFn(DesktopEditorContainer),
	beforeLoad: async ({ abortController, context, preload }) => {
		if (SerakkiBuild.mode === "mini") {
			throw redirect({
				to: "/desktop/main-menu",
				replace: true,
			});
		}
		if (preload) return;
		const resource = await context.rendererRuntime.runPromise(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.prepareEditorHandoffFx)),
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
		const editorStatus = await context.rendererRuntime.runPromise(
			refreshEditorServiceStatusFx,
			{
				signal: abortController.signal,
			},
		);
		if (editorStatus.type === "unavailable") {
			throw redirect({
				to: "/desktop/main-menu",
				replace: true,
			});
		}
	},
});

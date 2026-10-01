import { createFileRoute, redirect, Outlet, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigation";
import { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import { Effect } from "effect";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { refreshEditorServiceStatusFx } from "~/project-authoring/fx/refreshEditorServiceStatusFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

const DesktopEditorContainer = () => {
	const router = useRouter();
	const navigation = useMemo(
		() => ({
			leaveFn: async (reason: "exit" | "back") => {
				await router.options.context.rendererRuntime.runPromise(
					SerapackCatalog.pipe(Effect.flatMap((catalog) => catalog.awaitIdleFx)),
				);
				await router.navigate({
					to: reason === "back" ? "/serapacks" : "/main-menu",
				});
			},
		}),
		[
			router,
		],
	);
	return (
		<div className="h-dvh min-h-0">
			<EditorHostNavigationProvider value={navigation}>
				<Outlet />
			</EditorHostNavigationProvider>
		</div>
	);
};

/** Desktop entry joins installed ownership; active Games still leave through their final-save route. */
export const Route = createFileRoute("/editor")({
	component: DesktopEditorContainer,
	beforeLoad: async ({ abortController, context, preload }) => {
		if (SerakkiBuild.SERAKKI_MODE === "campaign") {
			throw redirect({
				to: "/main-menu",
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
				to: "/game/$packageId/action/leave",
				params: {
					packageId: resource.game.serapack.packageId,
				},
				search: {
					destination: "serapacks",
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
				to: "/main-menu",
				replace: true,
			});
		}
	},
});

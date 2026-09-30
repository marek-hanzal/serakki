import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { refreshEditorServiceStatusFx } from "~/project-authoring/fx/refreshEditorServiceStatusFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

/** Joins installed ownership; active Games still leave through their final-save route. */
export const Route = createFileRoute("/editor")({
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

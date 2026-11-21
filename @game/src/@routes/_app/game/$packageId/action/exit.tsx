import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";

import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/**
 * Terminal renderer side of the native controlled-close handshake. This route
 * owns or joins one best-effort final save/disposal attempt and then exposes the
 * completed Hero frame. It never requests native close itself; the application
 * lifecycle owner waits for that frame while visible and alone reports readiness to
 * Electron.
 */
export const Route = createFileRoute("/_app/game/$packageId/action/exit")({
	loader: async ({ abortController: { signal }, context }) => {
		// The exact terminal route may revoke preflight; accepted finalization retains its service Scope.
		const result = await context.rendererRuntime.runPromise(
			waitForActiveViewTransitionFx().pipe(
				Effect.andThen(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) => service.closeFx(context.gameEngineResource)),
					),
				),
			),
			{
				signal,
			},
		);
		if (result.type === "finalization-failed") {
			console.error(
				"Serakki controlled close finalization failed; closing anyway.",
				result.cause,
			);
		}
		return context.gameEngineResource;
	},
	pendingMs: Infinity,
	component: createClientOnlyFn(() => (
		<div
			className="size-full bg-canvas"
			data-ui="GameExitFrame"
		/>
	)),
});

import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";

import { waitForActiveViewTransitionFx } from "~/routing/fx/waitForActiveViewTransitionFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/**
 * Terminal renderer frame of the native controlled-close handshake. It joins the
 * owner's one idempotent close and exposes that exact result as its loader
 * receipt. It never requests native close itself; the application lifecycle
 * owner waits for this frame while visible and alone reports readiness to Electron.
 */
export const Route = createFileRoute("/_app/action/exit")({
	loader: async ({ abortController: { signal }, context }) => {
		const result = await context.rendererRuntime.runPromise(
			waitForActiveViewTransitionFx().pipe(
				Effect.andThen(
					GameEngineResourceFx.pipe(Effect.flatMap((service) => service.closeFx)),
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
		return result;
	},
	pendingMs: Infinity,
	component: createClientOnlyFn(() => (
		<div
			className="size-full bg-canvas"
			data-ui="GameExitFrame"
		/>
	)),
});

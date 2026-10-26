import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";

import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";

/**
 * Terminal renderer side of the native controlled-close handshake. This route
 * owns or joins one best-effort final save/disposal attempt and then exposes the
 * completed Hero frame. It never requests native close itself; the application
 * lifecycle owner waits for that frame while visible and alone reports readiness to
 * Electron.
 */
export const Route = createFileRoute("/desktop/game/$packageId/action/exit")({
	loader: async ({ context }) => {
		const result = await context.rendererRuntime.runPromise(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) => service.closeFx(context.gameEngineResource)),
				),
			),
		);
		if (result.type === "finalization-failed") {
			console.error(
				"Serakki controlled close finalization failed; closing anyway.",
				result.cause,
			);
		}
	},
	pendingMs: 0,
	// runActionRouteFx owns the visible hold; a second router timer would delay hidden shutdown.
	pendingMinMs: 0,
	pendingComponent: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();
		return <ActionLoadingScreen label={translate("Saving and exiting Serakki…")} />;
	}),
	component: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();
		return (
			<ActionLoadingScreen
				completed
				label={translate("Saving and exiting Serakki…")}
			/>
		);
	}),
});

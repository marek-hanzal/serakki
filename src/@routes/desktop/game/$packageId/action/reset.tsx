import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";

import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";

export const Route = createFileRoute("/desktop/game/$packageId/action/reset")({
	loader: async ({ context, params }) => {
		try {
			await context.rendererRuntime.runPromise(
				runActionRouteFx(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.resetFx({
								resource: context.gameEngineResource,
							}),
						),
					),
				),
			);
		} catch (cause) {
			throw context.gameEngineResource.markCriticalFailureFn("game-reset", cause);
		}
		throw redirect({
			to: "/desktop/action/load-game/$packageId",
			params,
			replace: true,
		});
	},
	pendingMs: 0,
	pendingMinMs: 2_500,
	pendingComponent: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();
		return <ActionLoadingScreen label={translate("Starting a new game…")} />;
	}),
});

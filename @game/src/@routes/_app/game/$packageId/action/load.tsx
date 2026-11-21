import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";
import { z } from "zod";

import { waitForActiveViewTransitionFx } from "~/routing/fx/waitForActiveViewTransitionFx";
import { readActionRouteFailureFn } from "~/routing/fn/readActionRouteFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { holdWhileClosingFx } from "~/installed-game/fx/holdWhileClosingFx";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { useGameSaveReturnController } from "~/installed-game/ui/useGameSaveReturnController";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";

export const Route = createFileRoute("/_app/game/$packageId/action/load")({
	validateSearch: z
		.object({
			slot: GameSaveSlotSchema,
		})
		.strict(),
	loaderDeps: ({ search }) => search,
	loader: async ({ abortController: { signal }, context, params, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			waitForActiveViewTransitionFx().pipe(
				Effect.andThen(
					holdWhileClosingFx(
						GameEngineResourceFx.pipe(
							Effect.flatMap((service) =>
								service.restoreFx({
									resource: context.gameEngineResource,
									slot: deps.slot,
								}),
							),
						),
					),
				),
			),
			{
				signal,
			},
		);
		const failure = readActionRouteFailureFn(completed, signal.aborted, signal.reason);
		if (failure !== null) throw failure.error;
		throw redirect({
			to: "/action/load-game/$packageId",
			params,
			replace: true,
		});
	},
	pendingMs: Infinity,
	errorComponent: createClientOnlyFn(({ error }) => {
		const { translate } = useGameTranslation();

		const controller = useGameSaveReturnController({
			error,
		});
		return (
			<ActionErrorPage
				title={translate("This save could not be loaded")}
				description={translate(
					"Your current game is unchanged. You can return to it and try another save.",
				)}
			>
				<PrimaryButtonLink
					data-action="return to game"
					to="/game/$packageId/board"
					params={{
						packageId: controller.packageId,
					}}
					preload={false}
					replace
					disabled={controller.blocked}
					onClick={(event) => {
						if (!controller.canReturnFn()) event.preventDefault();
					}}
				>
					{translate("Return to game")}
				</PrimaryButtonLink>
			</ActionErrorPage>
		);
	}),
});

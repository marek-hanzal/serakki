import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect, Exit, Option } from "effect";
import { z } from "zod";

import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";
import { useGameSaveReturnController } from "~/installed-game/ui/useGameSaveReturnController";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";

export const Route = createFileRoute("/desktop/game/$packageId/action/load")({
	validateSearch: z
		.object({
			slot: GameSaveSlotSchema,
		})
		.strict(),
	loaderDeps: ({ search }) => search,
	loader: async ({ context, params, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.restoreFx({
							resource: context.gameEngineResource,
							slot: deps.slot,
						}),
					),
				),
			),
		);
		if (Exit.isFailure(completed)) {
			const failure = readExactCauseFailureFn(completed.cause);
			if (Option.isSome(failure)) throw failure.value;
			throw completed.cause;
		}
		throw redirect({
			to: "/desktop/action/load-game/$packageId",
			params,
			replace: true,
		});
	},
	pendingMs: 0,
	pendingMinMs: 2_500,
	pendingComponent: createClientOnlyFn(() => <ActionLoadingScreen label="Loading your save…" />),
	errorComponent: createClientOnlyFn(({ error }) => {
		const controller = useGameSaveReturnController({
			error,
		});
		return (
			<ActionErrorPage
				error={error}
				title="This save could not be loaded"
				description="Your current game is unchanged. You can return to it and try another save."
			>
				<PrimaryButtonLink
					data-action="return to game"
					to="/desktop/game/$packageId/board"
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
					Return to game
				</PrimaryButtonLink>
			</ActionErrorPage>
		);
	}),
});

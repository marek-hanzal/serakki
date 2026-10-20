import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { useFailedGameActionController } from "~/installed-game/ui/useFailedGameActionController";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";

const GameSaveRecoverySearchSchema = z
	.object({
		packageId: IdSchema,
	})
	.strict();

export const Route = createFileRoute("/desktop/action/recover-game-save")({
	validateSearch: GameSaveRecoverySearchSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ context, deps }) => {
		await context.rendererRuntime.runPromise(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.recoverFailedSaveFx({
							packageId: deps.packageId,
						}),
					),
				),
			),
		);
		throw redirect({
			to: "/desktop/main-menu",
			replace: true,
		});
	},
	pendingMs: 0,
	pendingMinMs: 2_500,
	pendingComponent: createClientOnlyFn(() => (
		<ActionLoadingScreen label="Clearing failed save…" />
	)),
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => {
		const controller = useFailedGameActionController({
			error: props.error,
			from: "/desktop/action/recover-game-save",
		});
		return (
			<ActionErrorPage
				{...props}
				description="Serakki could not delete the exact verified save. No other save was changed, and automatic Game loading will not resume."
				resetDisabled={controller.blocked}
				resetFn={controller.retryFn}
				resetLabel="Retry cleanup"
				title="Save recovery failed"
			/>
		);
	}),
});

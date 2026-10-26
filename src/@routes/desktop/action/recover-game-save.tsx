import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { Effect, Exit, Option } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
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
		const completed = await context.rendererRuntime.runPromiseExit(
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
		if (Exit.isFailure(completed)) {
			const failure = readExactCauseFailureFn(completed.cause);
			if (Option.isSome(failure)) throw failure.value;
			throw completed.cause;
		}
		throw redirect({
			to: "/desktop/main-menu",
			replace: true,
		});
	},
	pendingMs: 0,
	pendingMinMs: 2_500,
	pendingComponent: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();
		return <ActionLoadingScreen label={translate("Clearing failed save…")} />;
	}),
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => {
		const { translate } = useGameTranslation();

		const controller = useFailedGameActionController({
			error: props.error,
			from: "/desktop/action/recover-game-save",
		});
		return (
			<ActionErrorPage
				{...props}
				description={translate(
					"Serakki could not delete the exact verified save. No other save was changed, and automatic Game loading will not resume.",
				)}
				resetDisabled={controller.blocked}
				resetFn={controller.retryFn}
				resetLabel="Retry cleanup"
				title={translate("Save recovery failed")}
			/>
		);
	}),
});

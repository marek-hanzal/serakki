import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { Effect, Exit } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { useFailedGameActionController } from "~/installed-game/ui/useFailedGameActionController";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";

const FailedGameDiscardSearchSchema = z
	.object({
		packageId: IdSchema,
	})
	.strict();

export const Route = createFileRoute("/desktop/action/discard-failed-game")({
	validateSearch: FailedGameDiscardSearchSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ context, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) => service.discardFailedFx(deps.packageId)),
				),
			),
		);
		if (Exit.isFailure(completed)) {
			const failure = readExactCauseFailureFn(completed.cause);
			throw failure._tag === "Some" ? failure.value : completed.cause;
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
		return <ActionLoadingScreen label={translate("Leaving failed game…")} />;
	}),
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => {
		const { translate } = useGameTranslation();

		const controller = useFailedGameActionController({
			error: props.error,
			from: "/desktop/action/discard-failed-game",
		});
		return (
			<ActionErrorPage
				{...props}
				description={translate(
					"Serakki could not discard the exact failed Game bootstrap state. No save was deleted and no replacement Game was removed.",
				)}
				resetDisabled={controller.blocked}
				resetFn={controller.retryFn}
				resetLabel="Retry exit"
				title={translate("Game exit failed")}
			/>
		);
	}),
});

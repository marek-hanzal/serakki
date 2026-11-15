import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { Effect } from "effect";
import { z } from "zod";

import { readActionRouteFailureFn } from "~/application-shell/fn/readActionRouteFailureFn";
import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { FailedGameActionErrorPage } from "~/installed-game/ui/FailedGameActionErrorPage";

const FailedGameDiscardSearchSchema = z
	.object({
		packageId: OpaqueIdSchema,
	})
	.strict();

export const Route = createFileRoute("/desktop/action/discard-failed-game")({
	validateSearch: FailedGameDiscardSearchSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ abortController: { signal }, context, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) => service.discardFailedFx(deps.packageId)),
				),
			),
			{
				signal,
			},
		);
		const failure = readActionRouteFailureFn(completed, signal.aborted, signal.reason);
		if (failure !== null) throw failure.error;
		throw redirect({
			to: "/desktop/main-menu",
			replace: true,
		});
	},
	pendingMs: Infinity,
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => (
		<FailedGameActionErrorPage
			from="/desktop/action/discard-failed-game"
			error={props.error}
		/>
	)),
});

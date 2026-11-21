import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { Effect } from "effect";
import { z } from "zod";

import { readActionRouteFailureFn } from "~/application-shell/fn/readActionRouteFailureFn";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { FailedGameActionErrorPage } from "~/installed-game/ui/FailedGameActionErrorPage";

const GameSaveRecoverySearchSchema = z
	.object({
		packageId: OpaqueIdSchema,
	})
	.strict();

export const Route = createFileRoute("/_app/action/recover-game-save")({
	validateSearch: GameSaveRecoverySearchSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ abortController: { signal }, context, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			waitForActiveViewTransitionFx().pipe(
				Effect.andThen(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.recoverFailedSaveFx({
								packageId: deps.packageId,
							}),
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
			to: "/main-menu",
			replace: true,
		});
	},
	pendingMs: Infinity,
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => (
		<FailedGameActionErrorPage
			from="/_app/action/recover-game-save"
			error={props.error}
		/>
	)),
});

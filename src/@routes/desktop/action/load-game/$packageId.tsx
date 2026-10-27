import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";

import { z } from "zod";
import { Cause, Effect, Exit, Option } from "effect";
import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { releaseCurrentStudioBoardGameFx } from "~/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { GameEngineErrorView } from "~/game-presentation/ui/GameEngineErrorView";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";

const loadGameRouteFx = Effect.fn("loadGameRouteFx")((packageId: string, newGame = false) =>
	Effect.scoped(
		Effect.gen(function* () {
			const resourceService = yield* GameEngineResourceFx;
			yield* releaseCurrentStudioBoardGameFx;
			const lease = yield* runActionRouteFx(
				resourceService.acquireLeaseFx({
					packageId,
				}),
			);
			const resource = yield* resourceService.adoptLeaseFx(lease);
			if (!newGame) return resource;
			// Enter already acknowledged this package; reset stays inside the accepted load flow.
			yield* resourceService
				.resetFx({
					resource,
				})
				.pipe(
					Effect.catchCause((cause) =>
						Effect.fail(resource.markCriticalFailureFn("game-reset", cause)),
					),
				);
			const freshLease = yield* resourceService.acquireLeaseFx({
				packageId,
			});
			return yield* resourceService.adoptLeaseFx(freshLease);
		}),
	),
);

/**
 * This action route is the only route-level Game acquisition owner. A newly
 * acquired lease survives the scoped loader only when adoption publishes it;
 * interruption otherwise releases it. Package switches first traverse the
 * current Game's leave route, while Studio handoff joins its ephemeral disposal
 * here, preventing two live resources from overlapping.
 */
export const Route = createFileRoute("/desktop/action/load-game/$packageId")({
	params: {
		parse: ({ packageId }) => ({
			packageId: Result.getOrThrowWith(
				decodeRouteIdFn(packageId),
				(message) => new Error(message),
			),
		}),
		stringify: ({ packageId }) => ({
			packageId: encodeRouteIdFn(packageId),
		}),
	},
	validateSearch: z.object({
		newGame: z.boolean().optional(),
	}),
	loaderDeps: ({ search }) => search,
	beforeLoad: ({ context, params, search }) => {
		const resource = context.rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
		);
		if (resource === null) return;
		resource.assertUsableFn();
		if (resource.game.directory.packageId === params.packageId) return;
		throw redirect({
			to: "/desktop/game/$packageId/action/leave",
			params: {
				packageId: resource.game.directory.packageId,
			},
			search: {
				destination: "game",
				packageId: params.packageId,
				newGame: search.newGame,
			},
			replace: true,
		});
	},
	loader: async ({ abortController, context, params, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			loadGameRouteFx(params.packageId, deps.newGame),
			{
				signal: abortController.signal,
			},
		);
		if (Exit.isFailure(completed)) {
			const failure = readExactCauseFailureFn(completed.cause);
			if (Option.isSome(failure)) {
				if (deps.newGame && failure.value instanceof GameSaveBootstrapError) {
					// Confirmed new-game intent may discard this verified save failure,
					// but package/bootstrap failures never authorize deleting player data.
					const cleanup = await context.rendererRuntime.runPromiseExit(
						runActionRouteFx(
							GameEngineResourceFx.pipe(
								Effect.flatMap((service) =>
									service.recoverFailedSaveFx({
										packageId: params.packageId,
									}),
								),
							),
						),
					);
					if (Exit.isFailure(cleanup)) {
						const failure = readExactCauseFailureFn(cleanup.cause);
						if (Option.isSome(failure)) throw failure.value;
						throw cleanup.cause;
					}

					throw redirect({
						to: "/desktop/action/load-game/$packageId",
						params,
						search: {},
						replace: true,
					});
				}
				throw failure.value;
			}
			if (Cause.hasInterruptsOnly(completed.cause) && abortController.signal.aborted) {
				throw (
					abortController.signal.reason ??
					new DOMException("Game Engine loading was aborted.", "AbortError")
				);
			}
			throw completed.cause;
		}
		const resource = completed.value;
		if (resource.game.directory.packageId !== params.packageId) {
			throw redirect({
				to: "/desktop/game/$packageId/action/leave",
				params: {
					packageId: resource.game.directory.packageId,
				},
				search: {
					destination: "game",
					packageId: params.packageId,
					newGame: deps.newGame,
				},
				replace: true,
			});
		}
		resource.assertUsableFn();
		throw redirect({
			to: "/desktop/game/$packageId/board",
			params,
			replace: true,
		});
	},
	pendingMs: 0,
	pendingMinMs: 2_500,
	pendingComponent: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();
		return <ActionLoadingScreen label={translate("Loading game…")} />;
	}),
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => {
		const { packageId } = Route.useParams();
		return (
			<GameEngineErrorView
				{...props}
				packageId={packageId}
			/>
		);
	}),
});

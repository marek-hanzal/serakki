import { Cause, Effect, Exit, Option, Scope } from "effect";
import { createRouteLeaseFx } from "~/application-shell/fx/createRouteLeaseFx";
import { createCloudGameSessionFx } from "~/cloud-game/fx/createCloudGameSessionFx";
import { resolveHostedGameEntryFx } from "~/cloud-game/fx/resolveHostedGameEntryFx";
import type { HostedGameState } from "~/cloud-game/type/HostedGameState";
import { prepareGameEntryFx } from "~/game-onboarding/fx/prepareGameEntryFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

export namespace prepareHostedGameRouteFx {
	export interface Output {
		readonly session: createCloudGameSessionFx.Output;
		readonly retireSessionFx: Effect.Effect<void>;
		readonly initialState: HostedGameState;
		readonly consumeNewGameIntent: boolean;
		readonly prepareEntryFx: (newGame: boolean) => Effect.Effect<HostedGameState, unknown>;
	}
}

/** Readies a browser Game behind its source route; the route Scope owns both welcome and session. */
export const prepareHostedGameRouteFx = Effect.fn("prepareHostedGameRouteFx")(function* (
	packageId: string,
	newGame: boolean | undefined,
) {
	const scope = yield* Effect.scope;
	const context = yield* Effect.context<
		GameDirectoryStorage | GameSaveStorage | GameOnboardingPreferences | GameEngineResourceFx
	>();
	const sessionLease = yield* createRouteLeaseFx(createCloudGameSessionFx());
	const session = sessionLease.value;
	const prepareEntryFx = (fresh: boolean) =>
		Effect.gen(function* () {
			const lease = yield* createRouteLeaseFx(prepareGameEntryFx(packageId, fresh));
			if (lease.value !== null)
				return {
					kind: "welcome",
					newGame: fresh,
					entryLease: {
						...lease,
						value: lease.value,
					},
				} as const;
			yield* lease.closeFx;
			const resource = yield* session.acquireFx(packageId, fresh);
			return {
				kind: "playing",
				resource,
			} as const;
		}).pipe(Effect.provideService(Scope.Scope, scope), Effect.provide(context));
	const initial = yield* Effect.exit(
		Effect.gen(function* (): Effect.fn.Return<HostedGameState, unknown, never> {
			if (newGame) {
				const selected = yield* resolveHostedGameEntryFx({
					packageId,
				}).pipe(Effect.provide(context));
				if (selected.confirmNewGame)
					return {
						kind: "confirm-new",
						packageId: selected.packageId,
						title: selected.title,
						titleTranslations: selected.titleTranslations,
					};
			}
			return yield* prepareEntryFx(false);
		}),
	);
	if (Exit.isFailure(initial) && Cause.hasInterruptsOnly(initial.cause))
		return yield* Effect.failCause(initial.cause);
	const failure = Exit.isFailure(initial)
		? readExactCauseFailureFn(initial.cause)
		: Option.none();
	return {
		session,
		retireSessionFx: sessionLease.closeFx,
		initialState: Exit.isSuccess(initial)
			? initial.value
			: {
					kind: "failed",
					error: Option.isSome(failure) ? failure.value : initial.cause,
				},
		consumeNewGameIntent: newGame === true,
		prepareEntryFx,
	} satisfies prepareHostedGameRouteFx.Output;
});

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { Cause, Effect, Exit } from "effect";
import * as Atom from "effect/reactivity/Atom";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { makeExactGameAtomFamilyFx } from "~/game-presentation/fx/makeExactGameAtomFamilyFx";
import { settleRendererCommandFailureFx } from "~/game-presentation/fx/settleRendererCommandFailureFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";

export namespace CheatItemSpawnCommandAtom {
	export type Command =
		| {
				readonly kind: "reset";
		  }
		| {
				readonly kind: "spawn";
				readonly itemUid: IdSchema.Type;
				readonly origin?: BoardLocationSchema.Type;
		  };

	export type State =
		| {
				readonly kind: "idle";
		  }
		| {
				readonly kind: "pending";
		  }
		| {
				readonly kind: "error";
				readonly error: unknown;
		  }
		| {
				readonly kind: "success";
		  };
}

type SpawnCommand = Extract<
	CheatItemSpawnCommandAtom.Command,
	{
		readonly kind: "spawn";
	}
>;

type AdmittedSpawnCommand = SpawnCommand & {
	readonly generation: number;
};

/**
 * Immediately admits every spawn request for one mounted exact-Game provider.
 *
 * Worker revalidates accepted commands against canonical state. Presentation
 * retains only the newest reply; an accepted Worker request survives Provider
 * teardown even when its local result is no longer observed.
 */
export const CheatItemSpawnCommandAtom = Effect.runSync(
	makeExactGameAtomFamilyFx((game: PlayableGame) => {
		let latestCommandGeneration = 0;
		const stateAtom = Atom.make<CheatItemSpawnCommandAtom.State>({
			kind: "idle",
		}).pipe(Atom.setIdleTTL(0));
		const fatalCauseAtom = Atom.make<Cause.Cause<unknown> | undefined>(undefined).pipe(
			Atom.setIdleTTL(0),
		);
		const runnerAtom = Atom.fn(
			(command: AdmittedSpawnCommand) =>
				Effect.gen(function* () {
					const exit = yield* Effect.exit(
						requestGameWorkerFx({
							game,
							request: {
								op: "cheat.spawnItem",
								payload: {
									itemUid: command.itemUid,
									origin: command.origin,
								},
							},
						}).pipe(Effect.uninterruptible),
					);
					if (Exit.isFailure(exit)) {
						return yield* settleRendererCommandFailureFx({
							cause: exit.cause,
							game,
							onFailureFx: (failure) =>
								command.generation !== latestCommandGeneration
									? Effect.void
									: Atom.set(stateAtom, {
											kind: "error",
											error: failure,
										}),
							setFatalCauseFx: (cause) => Atom.set(fatalCauseAtom, cause),
						});
					}
					if (command.generation !== latestCommandGeneration) return;
					yield* Atom.set(stateAtom, {
						kind: "success",
					});
				}),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));

		return Atom.writable(
			(get) => {
				get(runnerAtom);
				const fatalCause = get(fatalCauseAtom);
				if (fatalCause !== undefined) throw fatalCause;
				return get(stateAtom);
			},
			(context, command: CheatItemSpawnCommandAtom.Command) => {
				if (command.kind === "reset") {
					latestCommandGeneration += 1;
					context.set(stateAtom, {
						kind: "idle",
					});
					return;
				}
				const generation = ++latestCommandGeneration;
				context.set(stateAtom, {
					kind: "pending",
				});
				context.set(runnerAtom, {
					...command,
					generation,
				});
			},
		).pipe(Atom.setIdleTTL(0));
	}),
);

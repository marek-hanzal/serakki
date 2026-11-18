import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { match } from "ts-pattern";

import type { Game } from "~/installed-game/type/Game";
import { makeExactGameAtomFamilyFx } from "~/game-presentation/fx/makeExactGameAtomFamilyFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { requestRendererCloseFx } from "~/application-runtime/fx/requestRendererCloseFx";
import { readGameMenuNoticeDeadlineFx } from "~/game-menu/fx/readGameMenuNoticeDeadlineFx";

type GameMenuCommand = "save" | "save-and-exit";

/** Owns the one persistence command and result for one exact Game Menu. */
export const gameMenuCommandAtom = Effect.runSync(
	makeExactGameAtomFamilyFx((game: Game) =>
		RendererCommandRuntime.fn((command: GameMenuCommand) => {
			const commandFx = match(command)
				.with("save", () => game.manualSaveFx)
				.with("save-and-exit", () => requestRendererCloseFx)
				.exhaustive();

			return commandFx.pipe(
				Effect.uninterruptible,
				Effect.exit,
				Effect.flatMap((exit) =>
					Effect.gen(function* () {
						if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) {
							return yield* Effect.failCause(exit.cause);
						}
						if (
							Exit.isFailure(exit) &&
							Option.isNone(readExactCauseFailureFn(exit.cause))
						) {
							game.failStopFn("presentation", exit.cause);
							return yield* Effect.failCause(exit.cause);
						}
						return {
							command,
							exit,
							noticeExpiresAt: yield* readGameMenuNoticeDeadlineFx,
						};
					}),
				),
			);
		}).pipe(Atom.setIdleTTL(0)),
	),
);

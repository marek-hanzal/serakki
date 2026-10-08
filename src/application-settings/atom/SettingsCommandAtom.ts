import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { match } from "ts-pattern";

import { setCheatAvailabilityAtom } from "~/application-settings/atom/setCheatAvailabilityAtom";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { setWindowModeAtom } from "~/window-mode/atom/setWindowModeAtom";

type SettingsCommandAction = "cheat-tools" | "window-mode" | "exit";

type SettingsCommand =
	| {
			readonly action: "cheat-tools";
			readonly available: boolean;
	  }
	| {
			readonly action: "window-mode";
			readonly mode: WindowModeSchema.Type;
	  }
	| {
			readonly action: "exit";
			readonly runFx: Effect.Effect<void, unknown, never>;
	  };

export type SettingsCommandState =
	| {
			readonly kind: "idle";
	  }
	| {
			readonly kind: "pending";
			readonly action: SettingsCommandAction;
	  }
	| {
			readonly kind: "navigation-error";
			readonly error: unknown;
	  }
	| {
			readonly kind: "save-error";
			readonly label: "Cheat tools" | "Window";
			readonly error: unknown;
	  }
	| {
			readonly kind: "saved";
			readonly label: "Cheat tools" | "Window";
	  };

type SettingsCommandResult =
	| SettingsCommandState
	| {
			readonly kind: "fatal";
			readonly cause: Cause.Cause<unknown>;
	  };

const SettingsCommandStateAtom = Atom.make<SettingsCommandResult>({
	kind: "idle",
}).pipe(Atom.keepAlive);

/**
 * Runs the one command admitted synchronously by SettingsCommandAtom.
 * The runner remains registry-owned across React remounts and is interrupted by registry disposal.
 */
const SettingsCommandRunnerAtom = Atom.fn(
	(command: SettingsCommand, get) =>
		Effect.gen(function* () {
			const runFx = match(command)
				.with(
					{
						action: "cheat-tools",
					},
					({ available }) => get.setResult(setCheatAvailabilityAtom, available),
				)
				.with(
					{
						action: "window-mode",
					},
					({ mode }) => get.setResult(setWindowModeAtom, mode),
				)
				.with(
					{
						action: "exit",
					},
					({ runFx }) => runFx,
				)
				.exhaustive();
			const result = yield* Effect.exit(runFx);
			if (Exit.isFailure(result)) {
				if (Cause.hasInterruptsOnly(result.cause)) {
					return yield* Effect.failCause(result.cause);
				}
				const failure = readExactCauseFailureFn(result.cause);
				if (Option.isNone(failure)) {
					yield* Atom.set(SettingsCommandStateAtom, {
						kind: "fatal",
						cause: result.cause,
					});
					return yield* Effect.failCause(result.cause);
				}
				const error = failure.value;
				yield* Atom.set(
					SettingsCommandStateAtom,
					command.action === "exit"
						? {
								kind: "navigation-error",
								error,
							}
						: {
								kind: "save-error",
								label: match(command.action)
									.with("cheat-tools", () => "Cheat tools" as const)
									.with("window-mode", () => "Window" as const)
									.exhaustive(),
								error,
							},
				);
				return;
			}
			yield* Atom.set(
				SettingsCommandStateAtom,
				command.action === "exit"
					? {
							kind: "idle",
						}
					: {
							kind: "saved",
							label: match(command.action)
								.with("cheat-tools", () => "Cheat tools" as const)
								.with("window-mode", () => "Window" as const)
								.exhaustive(),
						},
			);
		}),
	{
		concurrent: true,
	},
).pipe(Atom.keepAlive);

/**
 * The sole Settings command authority.
 *
 * Its writable boundary claims a command synchronously, so same-tick and remounted
 * callers cannot start a sibling write or exit until the registry-owned runner settles.
 * keepAlive retains pending and settled state across React remounts until registry disposal.
 */
export const SettingsCommandAtom = Atom.writable(
	(get) => {
		const state = get(SettingsCommandStateAtom);
		if (state.kind === "fatal") throw state.cause;
		return state;
	},
	(context, command: SettingsCommand) => {
		const state = context.get(SettingsCommandStateAtom);
		if (state.kind === "pending" || state.kind === "fatal") return;
		context.set(SettingsCommandStateAtom, {
			kind: "pending",
			action: command.action,
		});
		context.set(SettingsCommandRunnerAtom, command);
	},
).pipe(Atom.keepAlive);

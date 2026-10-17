import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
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

const SettingsCommandRequestAtom = Atom.make<
	| {
			readonly command: SettingsCommand;
	  }
	| undefined
>(undefined).pipe(Atom.keepAlive);

/**
 * Runs the one command admitted synchronously by SettingsCommandAtom.
 * The runner remains registry-owned across React remounts and is interrupted by registry disposal.
 */
const SettingsCommandRunnerAtom = Atom.make((get) => {
	const request = get(SettingsCommandRequestAtom);
	if (request === undefined) return Effect.never;
	return Effect.gen(function* () {
		return yield* match(request.command)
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
	});
}).pipe(Atom.keepAlive);

/**
 * The sole Settings command authority.
 *
 * Its writable boundary claims a command synchronously, so same-tick and remounted
 * callers cannot start a sibling write or exit until the registry-owned runner settles.
 * keepAlive retains pending and settled state across React remounts until registry disposal.
 */
export const SettingsCommandAtom = Atom.writable(
	(get): SettingsCommandState => {
		const command = get(SettingsCommandRequestAtom)?.command;
		if (command === undefined)
			return {
				kind: "idle",
			};
		const result = get(SettingsCommandRunnerAtom);
		const unresolved = AsyncResult.isInitial(result) || result.waiting;
		const interrupted = AsyncResult.isFailure(result) && Cause.hasInterruptsOnly(result.cause);
		if (unresolved || interrupted)
			return {
				kind: "pending",
				action: command.action,
			};
		if (AsyncResult.isFailure(result)) {
			const failure = readExactCauseFailureFn(result.cause);
			if (Option.isNone(failure)) throw result.cause;
			return command.action === "exit"
				? {
						kind: "navigation-error",
						error: failure.value,
					}
				: {
						kind: "save-error",
						label: command.action === "cheat-tools" ? "Cheat tools" : "Window",
						error: failure.value,
					};
		}
		return command.action === "exit"
			? {
					kind: "idle",
				}
			: {
					kind: "saved",
					label: command.action === "cheat-tools" ? "Cheat tools" : "Window",
				};
	},
	(context, command: SettingsCommand) => {
		if (context.get(SettingsCommandRequestAtom) !== undefined) {
			const result = context.get(SettingsCommandRunnerAtom);
			if (AsyncResult.isInitial(result) || result.waiting) return;
			if (
				AsyncResult.isFailure(result) &&
				Option.isNone(readExactCauseFailureFn(result.cause))
			)
				return;
		}
		context.set(SettingsCommandRequestAtom, {
			command,
		});
	},
).pipe(Atom.keepAlive);

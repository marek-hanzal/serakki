import { setSimpleModePreferenceAtom } from "~/application-settings/atom/setSimpleModePreferenceAtom";
import { setGraphicsSettingAtom } from "~/application-settings/atom/setGraphicsSettingAtom";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { setGameLanguageAtom } from "~/game-language/atom/setGameLanguageAtom";
import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { match, P } from "ts-pattern";
import { setCheatAvailabilityAtom } from "~/application-settings/atom/setCheatAvailabilityAtom";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { setWindowModeAtom } from "~/window-mode/atom/setWindowModeAtom";
import { setTutorialSeenAtom } from "~/game-onboarding/atom/setTutorialSeenAtom";
import type { SettingsCommandState } from "~/application-settings/type/SettingsCommandState";

type SettingsCommand =
	| {
			readonly action: "graphics";
			readonly setting: keyof GraphicsSettingsSchema.Type;
			readonly enabled: boolean;
	  }
	| {
			readonly action: "simple-mode";
			readonly enabled: boolean;
	  }
	| {
			readonly action: "tutorial";
			readonly seen: boolean;
	  }
	| {
			readonly action: "game-language";
			readonly language: GameLanguageSchema.Type;
	  }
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
					action: "graphics",
				},
				({ setting, enabled }) =>
					get.setResult(setGraphicsSettingAtom, {
						setting,
						enabled,
					}),
			)
			.with(
				{
					action: "simple-mode",
				},
				({ enabled }) => get.setResult(setSimpleModePreferenceAtom, enabled),
			)
			.with(
				{
					action: "tutorial",
				},
				({ seen }) => get.setResult(setTutorialSeenAtom, seen),
			)
			.with(
				{
					action: "game-language",
				},
				({ language }) => get.setResult(setGameLanguageAtom, language),
			)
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
		const label = match(command.action)
			.with("graphics", () => "Graphics" as const)
			.with("tutorial", () => "Tutorial" as const)
			.with("simple-mode", () => "Simple mode" as const)
			.with("cheat-tools", () => "Cheat tools" as const)
			.with("window-mode", () => "Window" as const)
			.with("game-language", () => "Language" as const)
			.with("exit", () => undefined)
			.exhaustive();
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
			return label === undefined
				? {
						kind: "navigation-error",
						error: failure.value,
					}
				: {
						kind: "save-error",
						label,
						error: failure.value,
					};
		}
		return match(label)
			.returnType<SettingsCommandState>()
			.with(P.union(undefined, "Cheat tools", "Simple mode", "Graphics"), () => ({
				kind: "idle",
			}))
			.otherwise((label) => ({
				kind: "saved",
				label,
			}));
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

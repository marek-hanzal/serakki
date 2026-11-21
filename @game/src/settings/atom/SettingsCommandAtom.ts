import { setGraphicsSettingAtom } from "~/settings/atom/setGraphicsSettingAtom";
import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { match } from "ts-pattern";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { setWindowModeAtom } from "~/window-mode/atom/setWindowModeAtom";
import type { SettingsCommand } from "~/settings/type/SettingsCommand";
import type { SettingsCommandState } from "~/settings/type/SettingsCommandState";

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
			.with(
				{
					action: "preference",
				},
				({ runFx }) => runFx(get),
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
		// A labeled command reports its save; an unlabeled one is navigation.
		const report = match(command)
			.returnType<
				| {
						readonly label: string;
						readonly saved: boolean;
				  }
				| undefined
			>()
			.with(
				{
					action: "graphics",
				},
				() => ({
					label: "Graphics",
					saved: false,
				}),
			)
			.with(
				{
					action: "window-mode",
				},
				() => ({
					label: "Window",
					saved: true,
				}),
			)
			.with(
				{
					action: "preference",
				},
				({ label, saved }) => ({
					label,
					saved,
				}),
			)
			.with(
				{
					action: "exit",
				},
				() => undefined,
			)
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
			return report === undefined
				? {
						kind: "navigation-error",
						error: failure.value,
					}
				: {
						kind: "save-error",
						label: report.label,
						error: failure.value,
					};
		}
		return report?.saved
			? {
					kind: "saved",
					label: report.label,
				}
			: {
					kind: "idle",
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

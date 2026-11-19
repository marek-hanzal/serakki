import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { ShellCompletionInstallation } from "~studio/cli-installation/service/ShellCompletionInstallation";
import { createCliCommandAtomFx } from "~/application-settings/fx/createCliCommandAtomFx";

/** Owns one Settings command sequence; the native capability resolves at execution. */
export const CompletionCommandAtom = Effect.runSync(
	createCliCommandAtomFx(RendererCommandRuntime, {
		readFx: () =>
			Effect.gen(function* () {
				return yield* (yield* ShellCompletionInstallation).readFx;
			}),
		installFx: () =>
			Effect.gen(function* () {
				return yield* (yield* ShellCompletionInstallation).installFx;
			}),
		replaceFx: () =>
			Effect.gen(function* () {
				return yield* (yield* ShellCompletionInstallation).replaceFx;
			}),
		uninstallFx: () =>
			Effect.gen(function* () {
				return yield* (yield* ShellCompletionInstallation).uninstallFx;
			}),
	}),
);

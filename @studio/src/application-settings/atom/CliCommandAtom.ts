import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { createCliCommandAtomFx } from "~studio/application-settings/fx/createCliCommandAtomFx";
import { CliInstallation } from "~studio/cli-installation/service/CliInstallation";

/** Owns one Settings command sequence; the native capability resolves at execution. */
export const CliCommandAtom = Effect.runSync(
	createCliCommandAtomFx(RendererCommandRuntime, {
		readFx: () =>
			Effect.gen(function* () {
				return yield* (yield* CliInstallation).readFx;
			}),
		installFx: () =>
			Effect.gen(function* () {
				return yield* (yield* CliInstallation).installFx;
			}),
		replaceFx: () =>
			Effect.gen(function* () {
				return yield* (yield* CliInstallation).replaceFx;
			}),
		uninstallFx: () =>
			Effect.gen(function* () {
				return yield* (yield* CliInstallation).uninstallFx;
			}),
	}),
);

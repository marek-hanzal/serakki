import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { createSettingsDirectoryCommandAtomFx } from "~/application-settings/fx/createSettingsDirectoryCommandAtomFx";

/** Owns one user-data-directory request and its interruption-safe settlement. */
export const SettingsUserDataCommandAtom = Effect.runSync(
	createSettingsDirectoryCommandAtomFx(
		RendererCommandRuntime,
		Effect.gen(function* () {
			return yield* (yield* ApplicationUserData).openDirectoryFx;
		}),
	),
);

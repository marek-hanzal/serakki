import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { createSettingsDirectoryCommandAtomFx } from "~/settings/fx/createSettingsDirectoryCommandAtomFx";
import { ApplicationUserData } from "~studio/data/service/ApplicationUserData";

/** Owns one user-data-directory request and its interruption-safe settlement. */
export const SettingsUserDataCommandAtom = Effect.runSync(
	createSettingsDirectoryCommandAtomFx(
		RendererCommandRuntime,
		Effect.gen(function* () {
			return yield* (yield* ApplicationUserData).openDirectoryFx;
		}),
	),
);

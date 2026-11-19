import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererAtomRuntime } from "~/application-runtime/atom/RendererAtomRuntime";
import { LauncherHeroAtom } from "~studio/launcher/atom/LauncherHeroAtom";
import { LauncherStartupAtom } from "~studio/launcher/atom/LauncherStartupAtom";

/**
 * Retries completed work while concurrent duplicate requests join the active attempt.
 * The startup Atom owns waiting, refresh and cancellation for every caller.
 */
export const retryLauncherStartupAtom = RendererAtomRuntime.fn(
	(_input: void) =>
		Effect.gen(function* () {
			const startup = yield* Atom.get(LauncherStartupAtom);
			if (startup.waiting) {
				return yield* Atom.getResult(LauncherStartupAtom, {
					suspendOnWaiting: true,
				});
			}
			yield* Atom.refresh(LauncherHeroAtom);
			yield* Atom.refresh(LauncherStartupAtom);
			return yield* Atom.getResult(LauncherStartupAtom, {
				suspendOnWaiting: true,
			});
		}),
	{
		concurrent: true,
	},
);

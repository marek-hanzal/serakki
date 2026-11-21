import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModeReadyAtom } from "~/window-mode/atom/WindowModeReadyAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { LauncherHeroAtom } from "~/launcher/atom/LauncherHeroAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { Preferences } from "~/application-settings/service/Preferences";

/** Publishes persisted mode once without overwriting later native window events. */
const applyLauncherWindowModeHydrationFx = Effect.fn("applyLauncherWindowModeHydrationFx")(
	(mode: WindowModeSchema.Type) =>
		Effect.uninterruptible(
			Effect.gen(function* () {
				if (yield* Atom.get(WindowModeReadyAtom)) return;
				yield* Atom.set(WindowModeAtom, mode);
				yield* Atom.set(WindowModeReadyAtom, true);
			}),
		),
);

/**
 * The authoritative launcher bootstrap AsyncResult.
 *
 * Required preferences publish as soon as their reads complete;
 * the final success still waits for every required bootstrap branch,
 * including the application's own catalog branch from the startup config.
 */
export const LauncherStartupAtom = RendererCommandRuntime.atom((get) => {
	const config = get(LauncherStartupConfigAtom);
	if (config === undefined) {
		return Effect.fail(new Error("Launcher startup is not configured."));
	}
	return Effect.gen(function* () {
		const windowModeFx = Effect.serviceOption(WindowModePreferences).pipe(
			Effect.flatMap((preferences) =>
				Option.isSome(preferences)
					? preferences.value.readFx.pipe(Effect.tap(applyLauncherWindowModeHydrationFx))
					: Effect.succeed(undefined),
			),
		);
		const soundFx = Preferences.pipe(
			Effect.flatMap((preferences) => preferences.readFx),
			Effect.tap((preferences) => Atom.set(SoundSettingsAtom, preferences.sound)),
		);
		const lifecycleReadyFx = RendererLifecycle.pipe(Effect.asVoid);
		const { result } = yield* Effect.all(
			{
				result: config.startupFx,
				hero: Atom.getResult(LauncherHeroAtom, {
					suspendOnWaiting: true,
				}),
				lifecycle: lifecycleReadyFx,
				sound: soundFx,
				windowMode: windowModeFx,
			},
			{
				concurrency: "unbounded",
			},
		);
		return result;
	});
}).pipe(Atom.keepAlive);

import { Effect, Option } from "effect";
import { loadProjectCatalogFx } from "~studio/project-authoring/fx/loadProjectCatalogFx";
import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import * as Atom from "effect/reactivity/Atom";
import type { WindowModeSchema } from "~studio-electron/contract/window/WindowModeSchema";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModeReadyAtom } from "~/window-mode/atom/WindowModeReadyAtom";
import { readAppearanceAccentFx } from "~/application-settings/fx/readAppearanceAccentFx";
import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { AccentAtom } from "~/application-settings/atom/AccentAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { LauncherHeroAtom } from "~studio/launcher/atom/LauncherHeroAtom";
import { LauncherAccentReadyAtom } from "~studio/launcher/atom/LauncherAccentReadyAtom";
import { LauncherStartupConfigAtom } from "~studio/launcher/atom/LauncherStartupConfigAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { readSoundSettingsFx } from "~/application-settings/fx/readSoundSettingsFx";

/** Publishes the persisted accent once without overwriting later user changes on retry. */
const applyLauncherAccentHydrationFx = Effect.fn("applyLauncherAccentHydrationFx")(
	(accent: AppearanceAccentSchema.Type) =>
		Effect.uninterruptible(
			Effect.gen(function* () {
				if (yield* Atom.get(LauncherAccentReadyAtom)) return;
				yield* Atom.set(AccentAtom, accent);
				yield* Atom.set(LauncherAccentReadyAtom, true);
			}),
		),
);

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
 * Accent and cheat preferences publish as soon as their reads complete;
 * the final success still waits for every required bootstrap branch.
 */
export const LauncherStartupAtom = RendererCommandRuntime.atom((get) => {
	const config = get(LauncherStartupConfigAtom);
	if (config === undefined) {
		return Effect.fail(new Error("Launcher startup is not configured."));
	}
	return Effect.gen(function* () {
		const accentFx = readAppearanceAccentFx().pipe(Effect.tap(applyLauncherAccentHydrationFx));
		const windowModeFx = Effect.serviceOption(WindowModePreferences).pipe(
			Effect.flatMap((preferences) =>
				Option.isSome(preferences)
					? preferences.value.readFx.pipe(Effect.tap(applyLauncherWindowModeHydrationFx))
					: Effect.succeed(undefined),
			),
		);
		const soundFx = readSoundSettingsFx().pipe(
			Effect.tap((sound) => Atom.set(SoundSettingsAtom, sound)),
		);
		const catalogFx = loadProjectCatalogFx({
			refresh: true,
		}).pipe(
			Effect.andThen(
				Atom.getResult(ProjectCatalogAtom, {
					suspendOnWaiting: true,
				}),
			),
		);
		const lifecycleReadyFx = RendererLifecycle.pipe(Effect.asVoid);
		const defaultBootstrapFx = Effect.all(
			{
				accent: accentFx,
				catalog: catalogFx,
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
		).pipe(
			Effect.map(({ accent, sound, windowMode }) => ({
				accent,
				sound,
				windowMode,
			})),
		);

		return yield* defaultBootstrapFx.pipe(
			Effect.tap((result) =>
				Effect.all(
					[
						applyLauncherAccentHydrationFx(result.accent),
						Atom.set(SoundSettingsAtom, result.sound),
						result.windowMode === undefined
							? Effect.void
							: applyLauncherWindowModeHydrationFx(result.windowMode),
						Atom.getResult(LauncherHeroAtom, {
							suspendOnWaiting: true,
						}),
					],
					{
						concurrency: "unbounded",
						discard: true,
					},
				),
			),
		);
	});
}).pipe(Atom.keepAlive);

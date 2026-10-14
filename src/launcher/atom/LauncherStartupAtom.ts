import type { LauncherStartup } from "~/launcher/type/LauncherStartup";
import { Effect, Option, SubscriptionRef } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { readDefaultPackageIdFx } from "~/game-catalog/fx/readDefaultPackageIdFx";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModeReadyAtom } from "~/window-mode/atom/WindowModeReadyAtom";
import { readAppearanceAccentFx } from "~/application-settings/fx/readAppearanceAccentFx";
import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { AccentAtom } from "~/application-settings/atom/AccentAtom";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { readCheatAvailabilityFx } from "~/application-settings/fx/readCheatAvailabilityFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { LauncherHeroAtom } from "~/launcher/atom/LauncherHeroAtom";
import { LauncherAccentReadyAtom } from "~/launcher/atom/LauncherAccentReadyAtom";
import { LauncherCheatAvailabilityReadyAtom } from "~/launcher/atom/LauncherCheatAvailabilityReadyAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { writeApplicationLogFx } from "~/application-diagnostics/fx/writeApplicationLogFx";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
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

/** Completes the cheat preference readiness gate exactly once. */
const applyLauncherCheatAvailabilityHydrationFx = Effect.fn(
	"applyLauncherCheatAvailabilityHydrationFx",
)((available: boolean) =>
	Effect.uninterruptible(
		Effect.gen(function* () {
			if (yield* Atom.get(LauncherCheatAvailabilityReadyAtom)) return;
			yield* applyCheatAvailabilityFx(available);
			yield* Atom.set(LauncherCheatAvailabilityReadyAtom, true);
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
		const catalog = yield* GameDirectoryCatalog;

		const accentFx = readAppearanceAccentFx().pipe(Effect.tap(applyLauncherAccentHydrationFx));
		const cheatAvailabilityFx = readCheatAvailabilityFx().pipe(
			Effect.tap(applyLauncherCheatAvailabilityHydrationFx),
		);
		const windowModeFx = Effect.serviceOption(WindowModePreferences).pipe(
			Effect.flatMap((preferences) =>
				Option.isSome(preferences)
					? preferences.value.readFx.pipe(Effect.tap(applyLauncherWindowModeHydrationFx))
					: Effect.succeed(undefined),
			),
		);
		const soundFx = readSoundSettingsFx().pipe(
			Effect.catch((cause) =>
				writeApplicationLogFx({
					level: "warning",
					message: "Sound preferences could not be loaded; using defaults",
					body: formatApplicationDiagnosticTextFn({
						value: cause,
					}),
				}).pipe(Effect.as(defaultSoundSettings)),
			),
			Effect.tap((sound) => Atom.set(SoundSettingsAtom, sound)),
		);
		const catalogFx = catalog.refreshFx.pipe(
			Effect.andThen(SubscriptionRef.get(catalog.state)),
			Effect.flatMap((state) =>
				state.type === "ready"
					? readDefaultPackageIdFx({
							candidates: state.games,
						})
					: Effect.fail(
							new Error("GameDirectory catalog did not publish a ready snapshot."),
						),
			),
		);
		const lifecycleReadyFx = RendererLifecycle.pipe(Effect.asVoid);
		const defaultBootstrapFx = Effect.all(
			{
				accent: accentFx,
				catalog: catalogFx,
				cheatsAvailable: cheatAvailabilityFx,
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
			Effect.map(
				({
					accent,
					catalog,
					cheatsAvailable,
					sound,
					windowMode,
				}): LauncherStartup.Result => ({
					accent,
					defaultPackageId: catalog,
					cheatsAvailable,
					sound,
					windowMode,
				}),
			),
		);

		return yield* (config.bootstrapFx ?? defaultBootstrapFx).pipe(
			Effect.tap((result) =>
				Effect.all(
					[
						applyLauncherAccentHydrationFx(result.accent),
						applyLauncherCheatAvailabilityHydrationFx(result.cheatsAvailable),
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

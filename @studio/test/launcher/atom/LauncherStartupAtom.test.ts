import { Effect, Layer } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { SoundSettingsAtom } from "~/settings/atom/SoundSettingsAtom";
import { PreferencesSchema } from "~/settings/schema/PreferencesSchema";
import { Preferences } from "~/settings/service/Preferences";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

const sound = {
	master: 70,
	music: 30,
	sfx: 20,
};

beforeAll(() => {
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.merge(
				TestRendererLayer,
				Layer.succeed(Preferences, {
					readFx: Effect.succeed(
						PreferencesSchema.parse({
							sound,
						}),
					),
					updateFx: () => Effect.void,
				}),
			),
		),
	);
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

// The shared launcher runs on Studio's renderer services, which hold no Game player preferences.
it("starts Studio's launcher and restores its stored sound mix", async () => {
	vi.stubGlobal("window", {
		serakkiStudio: {
			window: {
				readModeFn: async () => "default",
			},
		},
	});
	const registry = RendererAtomRegistry;
	registry.set(LauncherStartupConfigAtom, {
		heroUrl: "/hero.png",
		heroFx: Effect.succeed({
			url: "/hero.png",
		}),
		startupFx: Effect.succeed({
			defaultPackageId: null,
		}),
	});
	const unmountFn = registry.mount(LauncherStartupAtom);
	try {
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		});
		expect(registry.get(SoundSettingsAtom)).toEqual(sound);
	} finally {
		unmountFn();
		vi.unstubAllGlobals();
	}
});

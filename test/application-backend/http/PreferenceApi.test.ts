import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Exit, Scope } from "effect";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createFilesystemPreferencesFx } from "~/application-settings/fx/createFilesystemPreferencesFx";
import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import { createHttpAppearanceAccentPreferencesFx } from "~/application-settings/fx/createHttpAppearanceAccentPreferencesFx";
import { createHttpCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createHttpCheatAvailabilityPreferencesFx";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
it("uses the same HTTP preference capabilities from an independent browser API origin and persists through the authoritative filesystem owners", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-preference-api-"));
	const scope = Scope.makeUnsafe();
	try {
		const services = await Effect.runPromise(
			createFilesystemPreferencesFx({
				root,
			}).pipe(Effect.provide(NodeServices.layer), Effect.provideService(Scope.Scope, scope)),
		);
		const app = createDataApiTestFn({
			soundPreferences: services.soundPreferences,
			appearancePreferences: services.appearancePreferences,
			cheatPreferences: services.cheatPreferences,
			launcherPreferences: services.launcherPreferences,
		});
		const connection = {
			baseUrl: "https://data.serakki.test/api",
			clientId: "browser",
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn: (input: string | URL | Request, init?: RequestInit) =>
				Promise.resolve(app.fetch(new Request(input, init))),
		};
		const sound = Effect.runSync(createHttpSoundPreferencesFx(connection));
		const cheats = Effect.runSync(createHttpCheatAvailabilityPreferencesFx(connection));
		const appearance = Effect.runSync(createHttpAppearanceAccentPreferencesFx(connection));
		const lastPlayed = Effect.runSync(createHttpLastPlayedPackageFx(connection));
		await Effect.runPromise(sound.writeVolumeFx("music", 37));
		await Effect.runPromise(cheats.writeFx(true));
		await Effect.runPromise(lastPlayed.writeFx("  game:\udc00  "));
		expect(await Effect.runPromise(sound.readFx)).toEqual(
			await Effect.runPromise(services.soundPreferences.readFx),
		);
		expect(await Effect.runPromise(cheats.readFx)).toBe(true);
		expect(await Effect.runPromise(appearance.readFx)).toBe("rose");
		expect(await Effect.runPromise(lastPlayed.readFx)).toBe("  game:\udc00  ");
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(
			PreferencesSchema.parse(
				JSON.parse(await readFile(join(root, "preferences.json"), "utf8")),
			),
		).toMatchObject({
			sound: {
				music: 37,
			},
			cheats: true,
			lastPackageId: "  game:\udc00  ",
		});
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});

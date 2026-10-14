import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { Hono } from "hono";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
	PreferenceApi,
	type PreferenceApiEnvironment,
} from "~/application-backend/http/PreferenceApi";
import { createFilesystemSoundPreferencesFx } from "~/application-settings/filesystem/fx/createFilesystemSoundPreferencesFx";
import { createFilesystemAppearancePreferencesFx } from "~/application-settings/filesystem/fx/createFilesystemAppearancePreferencesFx";
import { createFilesystemCheatPreferencesFx } from "~/application-settings/filesystem/fx/createFilesystemCheatPreferencesFx";
import { createFilesystemLauncherPreferencesFx } from "~/installed-game/filesystem/fx/createFilesystemLauncherPreferencesFx";
import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import { createHttpAppearanceAccentPreferencesFx } from "~/application-settings/fx/createHttpAppearanceAccentPreferencesFx";
import { createHttpCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createHttpCheatAvailabilityPreferencesFx";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";

it("uses the same HTTP preference capabilities from an independent browser API origin and persists through the authoritative filesystem owners", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-preference-api-"));
	try {
		const services = await Effect.runPromise(
			Effect.all({
				soundPreferences: createFilesystemSoundPreferencesFx({
					root,
				}),
				appearancePreferences: createFilesystemAppearancePreferencesFx({
					root,
				}),
				cheatPreferences: createFilesystemCheatPreferencesFx({
					root,
				}),
				launcherPreferences: createFilesystemLauncherPreferencesFx({
					root,
				}),
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const app = new Hono<PreferenceApiEnvironment>()
			.use("*", async (context, next) => {
				context.set("runPromiseFn", Effect.runPromise);
				context.set("soundPreferences", services.soundPreferences);
				context.set("appearancePreferences", services.appearancePreferences);
				context.set("cheatPreferences", services.cheatPreferences);
				context.set("launcherPreferences", services.launcherPreferences);
				await next();
			})
			.route("/api", PreferenceApi);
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
		await Effect.runPromise(lastPlayed.writeFx("game:\udc00"));
		expect(await Effect.runPromise(sound.readFx)).toEqual(
			await Effect.runPromise(services.soundPreferences.readFx),
		);
		expect(await Effect.runPromise(cheats.readFx)).toBe(true);
		expect(await Effect.runPromise(appearance.readFx)).toBe("rose");
		expect(await Effect.runPromise(lastPlayed.readFx)).toBe("game:\udc00");
	} finally {
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});

import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createPostgresPreferencesFx } from "~/application-settings/fx/createPostgresPreferencesFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("PostgreSQL preferences", () => {
	it("preserves independent scalar writes from concurrently active browser products", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const first = yield* createPostgresPreferencesFx(database);
					const second = yield* createPostgresPreferencesFx(database);
					yield* Effect.all(
						[
							first.soundPreferences.writeVolumeFx("music", 25),
							second.soundPreferences.writeVolumeFx("sfx", 50),
							first.appearancePreferences.writeAccentFx("rose"),
							second.cheatPreferences.writeFx(true),
							first.launcherPreferences.writeLastPackageIdFx("  project  "),
						],
						{
							concurrency: "unbounded",
						},
					);
					const fresh = yield* createPostgresPreferencesFx(database);
					expect(yield* fresh.soundPreferences.readFx).toEqual({
						master: 100,
						music: 25,
						sfx: 50,
					});
					expect(yield* fresh.appearancePreferences.readAccentFx).toBe("rose");
					expect(yield* fresh.cheatPreferences.readFx).toBe(true);
					expect(yield* fresh.launcherPreferences.readLastPackageIdFx).toBe(
						"  project  ",
					);
				}),
			),
		);
	});
});

import { Clock, Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createPostgresGameSaveStorageFx } from "~/game-persistence/postgres/fx/createPostgresGameSaveStorageFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("PostgreSQL opaque saves", () => {
	it("keeps unpaired UTF-16 and NUL package identities distinct from Unicode replacement characters", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const first = yield* createPostgresGameSaveStorageFx({
						database,
					});
					const second = yield* createPostgresGameSaveStorageFx({
						database,
					});
					const exact = {
						packageId: "save/\u0000\uD800",
					};
					const replaced = {
						packageId: "save/\u0000\uFFFD",
					};
					yield* first.writeFx(
						exact,
						new Uint8Array([
							1,
						]),
					);
					yield* first.writeFx(
						replaced,
						new Uint8Array([
							2,
						]),
					);
					expect(yield* second.readFx(exact)).toEqual(
						new Uint8Array([
							1,
						]),
					);
					expect(yield* second.readFx(replaced)).toEqual(
						new Uint8Array([
							2,
						]),
					);
					yield* first.clearFx(exact);
					expect(yield* second.readFx(exact)).toBeNull();
					expect(yield* second.readFx(replaced)).toEqual(
						new Uint8Array([
							2,
						]),
					);
				}),
			),
		);
	});

	it("preserves rolling checkpoints, manual saves and current-only restore across repository instances", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const first = yield* createPostgresGameSaveStorageFx({
						database,
					});
					const second = yield* createPostgresGameSaveStorageFx({
						database,
					});
					const key = {
						packageId: "exact / český Game",
					};
					const clock = yield* Clock.Clock;
					let nowMs = 1000;
					const atTimeFx = <A, E>(effect: Effect.Effect<A, E>) =>
						effect.pipe(
							Effect.provideService(Clock.Clock, {
								...clock,
								currentTimeMillis: Effect.sync(() => nowMs),
								currentTimeMillisUnsafe: () => nowMs,
							}),
						);
					yield* atTimeFx(
						first.writeFx(
							key,
							new Uint8Array([
								1,
								255,
								0,
							]),
						),
					);
					nowMs += 300_000;
					yield* atTimeFx(
						second.writeFx(
							key,
							new Uint8Array([
								2,
							]),
						),
					);
					yield* atTimeFx(
						second.writeFx(
							key,
							new Uint8Array([
								3,
							]),
							"manual",
						),
					);
					yield* atTimeFx(
						first.restoreFx(
							key,
							new Uint8Array([
								4,
							]),
						),
					);
					expect(yield* second.readFx(key)).toEqual(
						new Uint8Array([
							4,
						]),
					);
					expect(yield* second.readFx(key, "manual")).toEqual(
						new Uint8Array([
							3,
						]),
					);
					expect(yield* second.readFx(key, "5-min")).toEqual(
						new Uint8Array([
							2,
						]),
					);
					expect(yield* second.readFx(key, "30-min")).toEqual(
						new Uint8Array([
							1,
							255,
							0,
						]),
					);
					expect(yield* second.readFx(key, "4-hour")).toEqual(
						new Uint8Array([
							1,
							255,
							0,
						]),
					);
					expect(
						(yield* second.listFx(key)).find(({ slot }) => slot === "5-min")?.savedAt,
					).toBe(nowMs);
					yield* first.clearFx(key);
					expect(yield* second.readFx(key)).toBeNull();
					expect(
						(yield* second.listFx(key)).every(({ savedAt }) => savedAt === null),
					).toBe(true);
				}),
			),
		);
	});
	it("preserves successful Current when a later checkpoint fails and retries the still-due checkpoint", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database } = yield* createTestPostgresFx();
					const repository = yield* createPostgresGameSaveStorageFx({
						database,
					});
					const key = {
						packageId: "rollback",
					};
					yield* repository.writeFx(
						key,
						new Uint8Array([
							7,
						]),
					);
					const before = yield* repository.listFx(key);
					yield* Effect.tryPromise(() =>
						pool.query(
							'UPDATE save SET "savedAt" = 0 WHERE "packageId" = $1 AND slot = \'5-min\'',
							[
								JSON.stringify(key.packageId),
							],
						),
					);
					yield* Effect.tryPromise(() =>
						pool.query(
							"CREATE FUNCTION reject_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.slot = '5-min' THEN RAISE EXCEPTION 'checkpoint rejected'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_checkpoint BEFORE INSERT OR UPDATE ON save FOR EACH ROW EXECUTE FUNCTION reject_checkpoint()",
						),
					);
					const failed = yield* repository
						.writeFx(
							key,
							new Uint8Array([
								8,
							]),
						)
						.pipe(Effect.result);
					expect(failed._tag).toBe("Failure");
					expect(yield* repository.readFx(key)).toEqual(
						new Uint8Array([
							8,
						]),
					);
					expect(yield* repository.readFx(key, "5-min")).toEqual(
						new Uint8Array([
							7,
						]),
					);
					expect(
						(yield* repository.listFx(key)).find(({ slot }) => slot === "current")
							?.savedAt,
					).toBeGreaterThanOrEqual(
						before.find(({ slot }) => slot === "current")?.savedAt ?? 0,
					);
					yield* Effect.tryPromise(() =>
						pool.query("DROP TRIGGER reject_checkpoint ON save"),
					);
					yield* repository.writeFx(
						key,
						new Uint8Array([
							9,
						]),
					);
					expect(yield* repository.readFx(key, "5-min")).toEqual(
						new Uint8Array([
							9,
						]),
					);
				}),
			),
		);
	});
});

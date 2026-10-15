import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { Clock, Effect, Result } from "effect";
import { describe, expect, it, vi } from "vitest";
import { activateHostedPublicationFx } from "~/hosted-publication/fx/activateHostedPublicationFx";
import { createPostgresHostedPublicationFx } from "~/hosted-publication/postgres/fx/createPostgresHostedPublicationFx";
import { createPostgresProjectRepositoryFx } from "~/project-authoring/postgres/fx/createPostgresProjectRepositoryFx";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

const publicationFx = (id: string, hash: string) =>
	Effect.gen(function* () {
		const repository = yield* createMemoryProjectRepositoryFx({
			projects: [],
		});
		const project = yield* repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...editorTestPayload.config,
				meta: {
					...editorTestPayload.config.meta,
					id,
				},
			},
			resources: editorTestPayload.resources,
		});
		const payload = serializeProjectFn(project);
		const resources = project.resources.map((resource) => ({
			...resource,
			url: `https://assets.test/${hash}/${resource.uid}`,
		}));
		const pack = JSON.stringify({
			projectId: id,
			version: "1.0",
			serakki: editorTestPayload.serakki,
			projectRevision: project.revision,
			config: payload.config,
			resources,
		});
		const packHash = createHash("sha256").update(pack).digest("hex");
		const packUrl = `https://assets.test/releases/${packHash}/pack.json?manifest=${encodeURIComponent(pack)}`;
		return {
			games: [
				{
					descriptor: {
						packageId: id,
						filename: id,
						source: "bundled",
						isDefault: true,
						overridesBundled: false,
						contentHash: packHash,
						title: project.title,
						runtime: project.config.meta.runtime,
						version: "1.0",
						serakki: editorTestPayload.serakki,
						projectRevision: project.revision,
					},
					packUrl,
				},
			],
			projects: [
				{
					project: payload,
					notes: [],
					resources: project.resources.map(({ uid, version }) => ({
						uid,
						version,
						url: `https://assets.test/${hash}/${uid}`,
					})),
				},
			],
		};
	});

const fetchManifestFn: typeof fetch = async (input) => {
	const url = new URL(input instanceof Request ? input.url : input.toString());
	const manifest = url.searchParams.get("manifest");
	return manifest === null
		? new Response(null, {
				status: 404,
			})
		: new Response(manifest);
};

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Hosted publication admission", () => {
	it("rejects an unmigrated database without creating tables during capability construction or reads", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database, schema } = yield* createTestPostgresFx({
						migrate: false,
					});
					const projects = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx: () => Effect.succeed("https://example.test/media"),
					});
					const saves = yield* createPostgresGameSaveStorageFx({
						database,
					});
					const publication = yield* createPostgresHostedPublicationFx(
						database,
						fetchManifestFn,
					);
					const operations: readonly Effect.Effect<unknown, unknown>[] = [
						projects.listProjectsFx,
						saves.listFx({
							packageId: "unmigrated",
						}),
						publication.listGamesFx,
					];
					for (const operation of operations) {
						const result = yield* operation.pipe(Effect.result);
						expect(result._tag).toBe("Failure");
					}
					const tables = yield* Effect.tryPromise(() =>
						pool.query("SELECT tablename FROM pg_tables WHERE schemaname = $1", [
							schema,
						]),
					);
					expect(tables.rows).toEqual([]);
				}),
			),
		);
	});

	it("reads only catalog descriptors or one exact game and replaces removed game projections on activation", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database } = yield* createTestPostgresFx();
					const fetchFn = vi.fn(fetchManifestFn);
					const storage = yield* createPostgresHostedPublicationFx(database, fetchFn);
					const first = yield* publicationFx("first", "a".repeat(64));
					const exactId = "game/\u0000\uD800";
					const exact = yield* publicationFx(exactId, "b".repeat(64));
					yield* storage.activateFx(
						{
							games: [
								...first.games,
								...exact.games,
							],
							projects: [
								...first.projects,
								...exact.projects,
							],
						},
						"a".repeat(64),
					);
					expect((yield* storage.listGamesFx).map(({ packageId }) => packageId)).toEqual([
						"first",
						exactId,
					]);
					expect(fetchFn).not.toHaveBeenCalled();
					expect((yield* storage.readGameFx(exactId))[0]?.config.meta.id).toBe(exactId);
					expect(fetchFn).toHaveBeenCalledOnce();
					expect(yield* storage.readGameFx("game/\u0000\uFFFD")).toEqual([]);
					expect(fetchFn).toHaveBeenCalledOnce();
					const lengths = yield* Effect.tryPromise(() =>
						pool.query<{
							descriptors: number;
							publication: number;
						}>(
							"SELECT octet_length(descriptors) AS descriptors, octet_length(payload) AS publication FROM publication",
						),
					);
					expect(lengths.rows[0]?.descriptors).toBeLessThan(
						lengths.rows[0]?.publication ?? 0,
					);
					yield* storage.activateFx(first, "c".repeat(64));
					expect((yield* storage.listGamesFx).map(({ packageId }) => packageId)).toEqual([
						"first",
					]);
					expect(yield* storage.readGameFx(exactId)).toEqual([]);
				}),
			),
		);
	});

	it("keeps active A while candidate B has no HTTP receipt, then publishes B and initial seeds together without resurrecting deleted A", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const projects = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx: () => Effect.die("Unexpected generated resource upload"),
					});
					const storage = yield* createPostgresHostedPublicationFx(
						database,
						fetchManifestFn,
					);
					const firstHash = "a".repeat(64);
					const nextHash = "b".repeat(64);
					const first = yield* publicationFx("first", firstHash);
					const next = yield* publicationFx("next", nextHash);
					let receiptHash = firstHash;
					const server = createServer((request, response) => {
						if (request.url !== `/public/publication-receipts/${receiptHash}.json`) {
							response.writeHead(404).end();
							return;
						}
						response.setHeader("Content-Type", "application/json");
						response.end(
							JSON.stringify({
								hash: receiptHash,
							}),
						);
					});
					yield* Effect.acquireRelease(
						Effect.promise(
							() =>
								new Promise<void>((resolve) =>
									server.listen(0, "127.0.0.1", resolve),
								),
						),
						() =>
							Effect.promise(
								() =>
									new Promise<void>((resolve, reject) =>
										server.close((error) =>
											error ? reject(error) : resolve(),
										),
									),
							),
					);
					const address = server.address();
					if (address === null || typeof address === "string")
						throw new Error("Expected local HTTP fixture address.");
					const activateFx = (candidate: unknown, hash: string) =>
						activateHostedPublicationFx({
							candidate,
							expectedHash: hash,
							requestedHash: hash,
							packOrigin: `http://127.0.0.1:${address.port}`,
							persistFx: storage.activateFx,
						});
					expect(yield* storage.listGamesFx).toEqual([]);
					const clock = yield* Clock.Clock;
					const seededAt = 1_800_000_000_000;
					yield* activateFx(first, firstHash).pipe(
						Effect.provideService(Clock.Clock, {
							monotonicTimeNanos: clock.monotonicTimeNanos,
							monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
							currentTimeNanos: clock.currentTimeNanos,
							currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
							sleep: (duration) => clock.sleep(duration),
							currentTimeMillis: Effect.succeed(seededAt),
							currentTimeMillisUnsafe: () => seededAt,
						}),
					);
					const seeded = yield* projects.readProjectFx("first");
					expect(seeded?.createdAtMs).toBe(seededAt);
					expect(seeded?.updatedAtMs).toBe(seededAt);
					expect((yield* projects.listProjectsFx)[0]).toMatchObject({
						type: "valid",
						project: {
							createdAtMs: seededAt,
							updatedAtMs: seededAt,
						},
					});
					yield* projects.deleteProjectFx("first");
					const rejected = yield* activateFx(next, nextHash).pipe(Effect.result);
					expect(Result.isFailure(rejected)).toBe(true);
					expect((yield* storage.listGamesFx)[0]?.packageId).toBe("first");
					expect(yield* projects.readProjectFx("next")).toBeNull();
					receiptHash = nextHash;
					yield* activateFx(
						{
							...next,
							projects: [
								...first.projects,
								...next.projects,
							],
						},
						nextHash,
					);
					expect((yield* storage.listGamesFx)[0]?.packageId).toBe("next");
					expect(
						(yield* projects.readProjectFx("next"))?.config.itemById.has("water"),
					).toBe(true);
					expect(yield* projects.readProjectFx("first")).toBeNull();
				}),
			),
		);
	});

	it("rolls back seed rows and seed markers when the active-publication write fails", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database } = yield* createTestPostgresFx();
					const projects = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx: () => Effect.die("Unexpected generated resource upload"),
					});
					const storage = yield* createPostgresHostedPublicationFx(
						database,
						fetchManifestFn,
					);
					const hash = "c".repeat(64);
					const candidate = yield* publicationFx("atomic", hash);
					yield* Effect.tryPromise(() =>
						pool.query(
							"CREATE FUNCTION reject_publication() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'publication rejected'; END $$; CREATE TRIGGER reject_publication BEFORE INSERT OR UPDATE ON publication FOR EACH ROW EXECUTE FUNCTION reject_publication()",
						),
					);
					expect(
						Result.isFailure(
							yield* storage.activateFx(candidate, hash).pipe(Effect.result),
						),
					).toBe(true);
					expect(yield* projects.readProjectFx("atomic")).toBeNull();
					expect(yield* storage.listGamesFx).toEqual([]);
					expect(yield* storage.readGameFx("atomic")).toEqual([]);
					yield* Effect.tryPromise(() =>
						pool.query("DROP TRIGGER reject_publication ON publication"),
					);
					yield* storage.activateFx(candidate, hash);
					expect((yield* projects.readProjectFx("atomic"))?.projectId).toBe("atomic");
				}),
			),
		);
	});
});
import { createPostgresGameSaveStorageFx } from "~/game-persistence/postgres/fx/createPostgresGameSaveStorageFx";

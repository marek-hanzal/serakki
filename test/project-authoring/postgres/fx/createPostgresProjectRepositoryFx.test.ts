import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { createPostgresProjectRepositoryFx } from "~/project-authoring/postgres/fx/createPostgresProjectRepositoryFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: editorTestPayload.config,
	resources: editorTestPayload.resources,
};
const publishResourceFx: createPostgresProjectRepositoryFx.Props["publishResourceFx"] = (
	resource,
) => Effect.succeed(`https://example.test/${resource.uid}`);

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("PostgreSQL project persistence", () => {
	it("rolls back resource URL projections with canonical deletion and Note reconciliation", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database } = yield* createTestPostgresFx();
					const repository = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx,
					});
					const source = creation.resources[0];
					if (!source) throw new Error("Missing resource fixture.");
					const project = yield* repository.createProjectFx({
						...creation,
						resources: [
							...creation.resources,
							{
								...source,
								uid: "spare",
							},
						],
					});
					const spare = project.resources.find(({ uid }) => uid === "spare");
					if (!spare) throw new Error("Missing spare resource.");
					const note = yield* repository.createNoteFx({
						projectId: project.projectId,
						content: "Resource note",
						itemUids: [],
						resourceUids: [
							"spare",
						],
					});
					const identity = {
						projectId: project.projectId,
						resourceUid: spare.uid,
						version: spare.version,
					};
					yield* Effect.tryPromise(() =>
						pool.query(
							"CREATE FUNCTION reject_resource_projection() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'projection rejected'; END $$; CREATE TRIGGER reject_resource_projection BEFORE INSERT OR UPDATE OR DELETE ON project_resource FOR EACH ROW EXECUTE FUNCTION reject_resource_projection()",
						),
					);
					const updatedNote = yield* repository.updateNoteFx({
						...note,
						content: "Edited without resource publication",
						expectedUpdatedAtMs: note.updatedAtMs,
					});
					const deletion = {
						projectId: project.projectId,
						resourceUid: spare.uid,
						expectedRevision: project.revision,
					};
					expect(
						Result.isFailure(
							yield* repository.deleteResourceFx(deletion).pipe(Effect.result),
						),
					).toBe(true);
					expect((yield* repository.readProjectFx(project.projectId))?.revision).toBe(
						project.revision,
					);
					expect((yield* repository.listProjectsFx)[0]).toMatchObject({
						type: "valid",
						project: {
							updatedAtMs: project.updatedAtMs,
						},
					});
					expect(yield* repository.listNotesFx(project.projectId)).toEqual([
						updatedNote,
					]);
					expect(yield* repository.readResourceLocationFx(identity)).toBe(
						"https://example.test/spare",
					);
					yield* Effect.tryPromise(() =>
						pool.query("DROP TRIGGER reject_resource_projection ON project_resource"),
					);
					yield* repository.deleteResourceFx(deletion);
					expect(yield* repository.readResourceLocationFx(identity)).toBeNull();
					expect(
						(yield* repository.listNotesFx(project.projectId))[0]?.resourceUids,
					).toEqual([]);
				}),
			),
		);
	});

	it("roundtrips exact UTF-16 project and resource identities through PostgreSQL without replacement or rejection", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const repository = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx: () => Effect.succeed("https://example.test/exact.avif"),
					});
					const projectId = "project/\u0000\uD800";
					const resourceUid = "hero/\u0000\uDC00";
					const project = yield* repository.createProjectFx({
						...creation,
						config: {
							...creation.config,
							meta: {
								...creation.config.meta,
								id: projectId,
							},
							resources: {
								...creation.config.resources,
								hero: resourceUid,
							},
						},
						resources: creation.resources.map((resource) =>
							resource.uid === "hero"
								? {
										...resource,
										uid: resourceUid,
									}
								: resource,
						),
					});
					const nextInstance = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx,
					});
					const restored = yield* nextInstance.readProjectFx(projectId);
					expect(restored?.projectId).toBe(projectId);
					expect(restored?.config.meta.id).toBe(projectId);
					expect(restored?.config.resources.hero).toBe(resourceUid);
					expect(restored?.resources.find(({ uid }) => uid === resourceUid)).toEqual(
						project.resources.find(({ uid }) => uid === resourceUid),
					);
					expect(yield* nextInstance.readProjectFx("project/\u0000\uFFFD")).toBeNull();
					const resource = project.resources.find(({ uid }) => uid === resourceUid);
					if (!resource) throw new Error("Missing exact resource fixture.");
					expect(
						yield* nextInstance.readResourceLocationFx({
							projectId,
							resourceUid,
							version: resource.version,
						}),
					).toBe("https://example.test/exact.avif");
					expect(
						yield* nextInstance.readResourceLocationFx({
							projectId,
							resourceUid,
							version: "different",
						}),
					).toBeNull();
					yield* repository.deleteProjectFx(projectId);
					expect(
						yield* nextInstance.readResourceLocationFx({
							projectId,
							resourceUid,
							version: resource.version,
						}),
					).toBeNull();
				}),
			),
		);
	});

	it("serializes competing revisions across independent repository instances and persists the winning canonical commit", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const first = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx,
					});
					const second = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx,
					});
					const project = yield* first.createProjectFx(creation);
					const outcomes = yield* Effect.all(
						[
							"first",
							"second",
						].map((title, index) =>
							(index === 0 ? first : second)
								.replaceConfigFx({
									projectId: project.projectId,
									expectedRevision: project.revision,
									config: {
										...serializeGameConfigFn(project.config),
										meta: {
											...project.config.meta,
											title,
										},
									},
								})
								.pipe(Effect.result),
						),
						{
							concurrency: "unbounded",
						},
					);
					expect(outcomes.filter(Result.isSuccess)).toHaveLength(1);
					const rejected = outcomes.find(Result.isFailure);
					expect(rejected?.failure.reason).toBe("revision-conflict");
					const persisted = yield* second.readProjectFx(project.projectId);
					expect(persisted?.revision).toBeGreaterThan(project.revision);
					expect(persisted?.config.itemById.get("water")?.title).toBe("Water");
					expect(persisted?.title).toBe(outcomes.find(Result.isSuccess)?.success.title);
					expect((yield* second.listProjectsFx)[0]).toMatchObject({
						type: "valid",
						project: {
							title: persisted?.title,
							updatedAtMs: persisted?.updatedAtMs,
						},
					});
				}),
			),
		);
	});
	it("rolls back identity collisions with Notes and resources intact, then moves the complete accepted project on rename", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const repository = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx,
					});
					const project = yield* repository.createProjectFx(creation);
					yield* repository.createProjectFx({
						...creation,
						config: {
							...creation.config,
							meta: {
								...creation.config.meta,
								id: "occupied",
							},
						},
					});
					const note = yield* repository.createNoteFx({
						projectId: project.projectId,
						content: "Keep links",
						itemUids: [
							"water",
						],
						resourceUids: [
							"hero",
						],
					});
					const renameFx = (id: string) =>
						repository.replaceConfigFx({
							projectId: project.projectId,
							expectedRevision: project.revision,
							config: {
								...serializeGameConfigFn(project.config),
								meta: {
									...project.config.meta,
									id,
								},
							},
						});
					expect(Result.isFailure(yield* renameFx("occupied").pipe(Effect.result))).toBe(
						true,
					);
					expect((yield* repository.readProjectFx(project.projectId))?.revision).toBe(
						project.revision,
					);
					expect(yield* repository.listNotesFx(project.projectId)).toEqual([
						note,
					]);
					const renamed = yield* renameFx("renamed");
					expect(yield* repository.readProjectFx(project.projectId)).toBeNull();
					expect(yield* repository.listNotesFx(renamed.projectId)).toEqual([
						{
							...note,
							projectId: renamed.projectId,
						},
					]);
					const hero = project.resources.find(({ uid }) => uid === "hero");
					if (!hero) throw new Error("Missing fixture Hero.");
					expect(
						yield* repository.readResourceLocationFx({
							projectId: renamed.projectId,
							resourceUid: hero.uid,
							version: hero.version,
						}),
					).toBe("https://example.test/hero");
				}),
			),
		);
	});
	it("keeps user edits and deletion tombstones when seed initialization runs again", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const repository = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx,
					});
					const project = yield* repository.createProjectFx(creation);
					const seed = {
						project,
						notes: [],
						resources: project.resources.map(({ uid, version }) => ({
							uid,
							version,
							url: `https://seed.test/${uid}`,
						})),
					};
					yield* repository.replaceConfigFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						config: {
							...serializeGameConfigFn(project.config),
							meta: {
								...project.config.meta,
								title: "Authored edit",
							},
						},
					});
					yield* repository.seedFx(seed);
					expect((yield* repository.readProjectFx(project.projectId))?.title).toBe(
						"Authored edit",
					);
					yield* repository.deleteProjectFx(project.projectId);
					const nextInstance = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx,
					});
					yield* nextInstance.seedFx(seed);
					expect(yield* nextInstance.readProjectFx(project.projectId)).toBeNull();
				}),
			),
		);
	});
	it("never publishes a project when generated-resource storage rejects creation", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const repository = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx: () => Effect.fail(new Error("Storage rejected")),
					});
					expect(
						Result.isFailure(
							yield* repository.createProjectFx(creation).pipe(Effect.result),
						),
					).toBe(true);
					expect(yield* repository.listProjectsFx).toEqual([]);
				}),
			),
		);
	});
	it("rejects stale Notes and commits a force-delete with its Note link reconciliation", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database } = yield* createTestPostgresFx();
					const repository = yield* createPostgresProjectRepositoryFx({
						database,
						publishResourceFx,
					});
					const project = yield* repository.createProjectFx(creation);
					const note = yield* repository.createNoteFx({
						projectId: project.projectId,
						content: "Water note",
						itemUids: [
							"water",
						],
						resourceUids: [
							"hero",
						],
					});
					const updated = yield* repository.updateNoteFx({
						...note,
						content: "Edited",
						expectedUpdatedAtMs: note.updatedAtMs,
					});
					expect(
						Result.isFailure(
							yield* repository
								.deleteNoteFx({
									projectId: project.projectId,
									noteId: note.noteId,
									expectedUpdatedAtMs: note.updatedAtMs,
								})
								.pipe(Effect.result),
						),
					).toBe(true);
					yield* repository.deleteItemFx({
						projectId: project.projectId,
						itemUid: "water",
						expectedRevision: project.revision,
						force: true,
					});
					const notes = yield* repository.listNotesFx(project.projectId);
					expect(notes[0]?.content).toBe(updated.content);
					expect(notes[0]?.itemUids).toEqual([]);
					expect(notes[0]?.resourceUids).toEqual([
						"hero",
					]);
					expect(
						(yield* repository.readProjectFx(project.projectId))?.config.itemById.has(
							"water",
						),
					).toBe(false);
				}),
			),
		);
	});
});

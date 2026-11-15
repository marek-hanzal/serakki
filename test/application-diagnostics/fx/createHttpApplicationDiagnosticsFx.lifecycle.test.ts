import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { fromJSON } from "seroval";
import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Exit, Scope } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import { DiagnosticBatchSchema } from "~/application-diagnostics/schema/DiagnosticBatchSchema";
import { diagnosticBatchRecordLimit } from "~/application-diagnostics/constant/diagnosticBatchRecordLimit";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { readGameDiagnosticLogSessionFx } from "~/game-incident/fx/readGameDiagnosticLogSessionFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { createDiagnosticLogFx } from "~electron/main/diagnostics/createDiagnosticLogFx";
import * as NodeServices from "@effect/platform-node/NodeServices";

vi.mock("electron", () => ({
	app: {
		isPackaged: false,
	},
	shell: {},
}));

it.effect(
	"sends the root fatal application record before the timer while disposal still drops ordinary queued logs",
	() =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			const batches: DiagnosticBatchSchema.Type[] = [];
			const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
				batches.push(
					DiagnosticBatchSchema.parse(fromJSON(await new Request(input, init).json())),
				);
				return Response.json(null);
			});
			const diagnostics = yield* createHttpApplicationDiagnosticsFx({
				baseUrl: "https://data.serakki.test/api",
				readyFx: Effect.void,
				localEvents: IdleBackendEvents,
				subscribeSessionReplacedFn: () => () => {},
				fetchFn,
			}).pipe(Effect.provideService(Scope.Scope, scope));
			const ordinary = {
				level: "info",
				message: "Before fatal",
				body: "Context",
			} as const;
			const error = new Error("Original product failure");
			const fatal = {
				level: "fatal",
				message: "Renderer entered the fatal boundary",
				body: formatApplicationDiagnosticTextFn({
					value: error,
					prefix: "Boundary: renderer root",
				}),
			} as const;
			yield* diagnostics.writeApplicationLogFx(ordinary);
			expect(fetchFn).not.toHaveBeenCalled();
			yield* diagnostics.writeApplicationLogFx(fatal);
			yield* TestClock.adjust(0);
			expect(fetchFn).toHaveBeenCalledOnce();
			expect(batches[0]?.records).toEqual([
				{
					type: "application",
					record: ordinary,
				},
				{
					type: "application",
					record: fatal,
				},
			]);
			expect(batches[0]?.records[1]?.record).toHaveProperty(
				"body",
				expect.stringContaining("Original product failure"),
			);
			yield* diagnostics.writeApplicationLogFx({
				...ordinary,
				message: "Queued after fatal",
			});
			yield* Scope.close(scope, Exit.void);
			yield* TestClock.adjust(300000);
			expect(fetchFn).toHaveBeenCalledOnce();
		}),
);
it.effect(
	"delivers a Board header before buffer pressure and flushes its failure into CLI-readable logs",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const directory = yield* Effect.acquireRelease(
					Effect.sync(() => mkdtempSync(join(tmpdir(), "serakki-http-session-"))),
					(path) =>
						Effect.sync(() =>
							rmSync(path, {
								recursive: true,
								force: true,
							}),
						),
				);
				const log = yield* createDiagnosticLogFx(directory);
				yield* Effect.addFinalizer(() => log.closeFx.pipe(Effect.orDie));
				const app = createDataApiTestFn({
					diagnostics: log,
				});
				const batches: DiagnosticBatchSchema.Type[] = [];
				const responses: Promise<Response>[] = [];
				const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
					const request = new Request(input, init);
					batches.push(
						DiagnosticBatchSchema.parse(fromJSON(await request.clone().json())),
					);
					const response = Promise.resolve(app.fetch(request));
					responses.push(response);
					return response;
				});
				const diagnostics = yield* createHttpApplicationDiagnosticsFx({
					baseUrl: "https://data.serakki.test/api",
					readyFx: Effect.void,
					localEvents: IdleBackendEvents,
					subscribeSessionReplacedFn: () => () => {},
					fetchFn,
				});
				const config = prepareGameConfigFn(startTestConfig);
				const session = yield* createGameSessionFx({
					config,
					startPaused: true,
				});
				yield* Effect.addFinalizer(() => session.disposeWithoutSaveFx.pipe(Effect.orDie));
				const canonical = yield* createGameWorkerDiagnosticsFx({
					config,
					session,
					sessionId: "http:diagnostics",
					restored: false,
					identity: {
						projectId: "project:test",
						projectRevision: 17,
					},
				});
				const installed = yield* installGameDiagnosticsFx({
					config,
					sessionId: "http:diagnostics",
					projectId: "project:test",
					projectRevision: 17,
					restored: false,
					runRendererEffectFn: Effect.runSync,
				}).pipe(Effect.provideService(ApplicationDiagnostics, diagnostics));
				yield* Effect.addFinalizer(() =>
					installed.closeFx("discarded", session.getTransitionSnapshotFn().sequence),
				);
				yield* TestClock.adjust(0);
				expect(fetchFn).toHaveBeenCalledOnce();
				expect(batches[0]?.records).toEqual([
					expect.objectContaining({
						type: "diagnostic",
						record: expect.objectContaining({
							event: "session-started",
						}),
					}),
				]);
				for (let index = 0; index < diagnosticBatchRecordLimit + 50; index++)
					yield* diagnostics.writeDiagnosticRecordFx({
						level: "info",
						category: [
							"game",
							"performance",
						],
						event: `sample-${index}`,
						sessionId: installed.sessionId,
					});
				expect(fetchFn).toHaveBeenCalledOnce();
				session.failStopFn("ui", new Error("Board failure"));
				const captured = yield* canonical.captureFx;
				yield* Effect.promise(() => installed.acceptFn(captured));
				yield* TestClock.adjust(0);
				expect(fetchFn).toHaveBeenCalledTimes(2);
				expect(batches[1]?.records).toHaveLength(diagnosticBatchRecordLimit);
				expect(batches[1]?.records.at(-1)).toEqual(
					expect.objectContaining({
						type: "diagnostic",
						record: expect.objectContaining({
							event: "session-failed",
						}),
					}),
				);
				// Request admission precedes completion of the asynchronous backend log writes.
				yield* Effect.promise(() => Promise.all(responses));
				const parsed = yield* readGameDiagnosticLogSessionFx({
					input: directory,
					requestedSessionId: installed.sessionId,
				}).pipe(Effect.provide(NodeServices.layer));
				expect(parsed.identity.sessionId).toBe(installed.sessionId);
				expect(parsed.identity).toMatchObject({
					projectRevision: 17,
				});
				expect(parsed.failure?.source).toBe("ui");
				expect(parsed.source.issues).toEqual([]);
			}),
		),
);

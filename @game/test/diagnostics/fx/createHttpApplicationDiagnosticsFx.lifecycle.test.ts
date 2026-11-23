import { fromJSON } from "seroval";
import { createDataApiTestFn } from "~test/server/serverfn/createDataApiTestFn";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Exit, Scope } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { createHttpApplicationDiagnosticsFx } from "~/diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { diagnosticsBatchFn } from "~/diagnostics/serverfn/diagnosticsBatchFn";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import { DiagnosticBatchSchema } from "~/diagnostics/schema/DiagnosticBatchSchema";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { installGameSessionDiagnosticsFx } from "~/playable-game/fx/installGameSessionDiagnosticsFx";
import { DiagnosticLogFiles } from "~/diagnostics/constant/DiagnosticLogFiles";
import { createDiagnosticLogFx } from "~electron/main/diagnostics/createDiagnosticLogFx";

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
			const diagnostics = yield* createHttpApplicationDiagnosticsFx(
				{
					baseUrl: "https://data.serakki.test/api",
					readyFx: Effect.void,
					subscribeSessionReplacedFn: () => () => {},
					fetchFn,
				},
				diagnosticsBatchFn,
			).pipe(Effect.provideService(Scope.Scope, scope));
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
	"flushes the Board session start record into the main-process session log",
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
				const diagnostics = yield* createHttpApplicationDiagnosticsFx(
					{
						baseUrl: "https://data.serakki.test/api",
						readyFx: Effect.void,
						subscribeSessionReplacedFn: () => () => {},
						fetchFn,
					},
					diagnosticsBatchFn,
				);
				const installed = yield* installGameSessionDiagnosticsFx({
					sessionId: "http:diagnostics",
					projectId: "project:test",
					projectRevision: 17,
					restored: false,
					runRendererEffectFn: Effect.runSync,
				}).pipe(Effect.provideService(ApplicationDiagnostics, diagnostics));
				yield* Effect.addFinalizer(() =>
					installed.closeFx("discarded", 0),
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
				// Request admission precedes completion of the asynchronous backend log writes.
				yield* Effect.promise(() => Promise.all(responses));
				const emitted = readFileSync(join(directory, DiagnosticLogFiles.session), "utf8")
					.trim()
					.split("\n")
					.map((line) => JSON.parse(line));
				expect(emitted).toEqual(
					expect.arrayContaining([
						expect.objectContaining({
							message: "session-started",
							properties: expect.objectContaining({
								sessionId: "http:diagnostics",
								projectRevision: 17,
							}),
						}),
					]),
				);
			}),
		),
);

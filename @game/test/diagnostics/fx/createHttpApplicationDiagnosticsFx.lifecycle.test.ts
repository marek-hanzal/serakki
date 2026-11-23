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
	"admits the root fatal record before the synchronous caller returns; disposal aborts its I/O and drops queued logs",
	() =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			type Submission = Parameters<createHttpApplicationDiagnosticsFx.DiagnosticsBatchFn>[0];
			const submissions: Submission[] = [];
			const diagnostics = yield* createHttpApplicationDiagnosticsFx(
				{
					baseUrl: "https://data.serakki.test/api",
					readyFx: Effect.void,
					subscribeSessionReplacedFn: () => () => {},
					fetchFn: async () => Response.json(null),
				},
				(options) => {
					submissions.push(options);
					return new Promise(() => {});
				},
			).pipe(Effect.provideService(Scope.Scope, scope));
			const ordinary = {
				level: "info",
				message: "Before fatal",
				body: "Context",
			} as const;
			const fatal = {
				level: "fatal",
				message: "Renderer entered the fatal boundary",
				body: formatApplicationDiagnosticTextFn({
					value: new Error("Original product failure"),
					prefix: "Boundary: renderer root",
				}),
			} as const;
			yield* diagnostics.writeApplicationLogFx(ordinary);
			Effect.runSync(diagnostics.writeApplicationLogFx(fatal));
			expect(submissions).toHaveLength(1);
			expect(submissions[0]?.data.records).toEqual([
				{
					type: "application",
					record: ordinary,
				},
				{
					type: "application",
					record: fatal,
				},
			]);
			expect(submissions[0]?.signal.aborted).toBe(false);
			yield* diagnostics.writeApplicationLogFx({
				...ordinary,
				message: "Queued after fatal",
			});
			yield* Scope.close(scope, Exit.void);
			expect(submissions[0]?.signal.aborted).toBe(true);
			yield* TestClock.adjust(300_000);
			expect(submissions).toHaveLength(1);
		}),
);
it.effect(
	"delivers the session start record with its caller data into the main-process session log",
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
					restored: false,
					data: {
						projectRevision: 17,
					},
				}).pipe(Effect.provideService(ApplicationDiagnostics, diagnostics));
				yield* Effect.addFinalizer(() =>
					installed.closeFx("discarded", 0),
				);
				yield* TestClock.adjust(300_000);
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

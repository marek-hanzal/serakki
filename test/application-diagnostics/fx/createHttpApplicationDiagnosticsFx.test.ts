import "~test/application-backend/serverfn/mockStartServerFunctions";
import { fromJSON } from "seroval";
import { Effect, Exit, Scope } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { afterEach, vi } from "vitest";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { DiagnosticBatchSchema } from "~/application-diagnostics/schema/DiagnosticBatchSchema";
import { diagnosticBatchByteLimit } from "~/application-diagnostics/constant/diagnosticBatchByteLimit";
import { diagnosticBatchRecordLimit } from "~/application-diagnostics/constant/diagnosticBatchRecordLimit";

const connectionFn = (fetchFn: typeof fetch): BackendConnection => ({
	baseUrl: "https://data.serakki.test/api",
	clientId: "browser",
	readyFx: Effect.void,
	subscribeSessionReplacedFn: () => () => {},
	fetchFn,
});
const diagnostic = {
	level: "info" as const,
	category: [
		"game",
	],
	event: "original",
};
const application = {
	level: "error" as const,
	message: "Original failure",
	body: "Keep this error",
};
afterEach(() => vi.restoreAllMocks());

it.effect(
	"sends one ordered snapshot after five minutes without per-record or empty requests",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const batches: DiagnosticBatchSchema.Type[] = [];
				const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
					const request = new Request(input, init);
					batches.push(DiagnosticBatchSchema.parse(fromJSON(await request.json())));
					return Response.json(null);
				});
				const diagnostics = yield* createHttpApplicationDiagnosticsFx(
					connectionFn(fetchFn),
				);
				const record = {
					...diagnostic,
				};
				yield* diagnostics.writeDiagnosticRecordFx(record);
				yield* diagnostics.writeApplicationLogFx(application);
				record.event = "mutated after write";
				expect(fetchFn).not.toHaveBeenCalled();
				yield* TestClock.adjust(299_999);
				expect(fetchFn).not.toHaveBeenCalled();
				yield* TestClock.adjust(1);
				expect(batches).toEqual([
					{
						records: [
							{
								type: "diagnostic",
								record: diagnostic,
							},
							{
								type: "application",
								record: application,
							},
						],
					},
				]);
				yield* TestClock.adjust(300_000);
				expect(fetchFn).toHaveBeenCalledOnce();
			}),
		),
);

it.effect("keeps the newest bounded record tail when ordinary samples exceed one batch", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const batches: DiagnosticBatchSchema.Type[] = [];
			const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
				batches.push(
					DiagnosticBatchSchema.parse(fromJSON(await new Request(input, init).json())),
				);
				return Response.json(null);
			});
			const diagnostics = yield* createHttpApplicationDiagnosticsFx(connectionFn(fetchFn));
			for (let index = 0; index < diagnosticBatchRecordLimit + 50; index++)
				yield* diagnostics.writeDiagnosticRecordFx({
					...diagnostic,
					event: `sample-${index}`,
				});
			expect(fetchFn).not.toHaveBeenCalled();
			yield* TestClock.adjust(300_000);
			expect(batches[0]?.records).toEqual(
				Array.from(
					{
						length: diagnosticBatchRecordLimit,
					},
					(_, index) => ({
						type: "diagnostic",
						record: {
							...diagnostic,
							event: `sample-${index + 50}`,
						},
					}),
				),
			);
		}),
	),
);

it.effect("bounds encoded UTF-8 bytes while retaining the newest ordered application records", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const requests: string[] = [];
			const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
				requests.push(JSON.stringify(fromJSON(await new Request(input, init).json())));
				return Response.json(null);
			});
			const diagnostics = yield* createHttpApplicationDiagnosticsFx(connectionFn(fetchFn));
			for (let index = 0; index < 30; index++)
				yield* diagnostics.writeApplicationLogFx({
					...application,
					message: `message-${index}`,
					body: "🌕".repeat(10_000),
				});
			yield* TestClock.adjust(300_000);
			const body = requests[0]!;
			const batch = DiagnosticBatchSchema.parse(JSON.parse(body));
			expect(new TextEncoder().encode(body).byteLength).toBeLessThanOrEqual(
				diagnosticBatchByteLimit,
			);
			expect(batch.records.length).toBeLessThan(30);
			expect(
				batch.records.map((entry) =>
					entry.type === "application" ? entry.record.message : null,
				),
			).toEqual(
				Array.from(
					{
						length: batch.records.length,
					},
					(_, index) => `message-${30 - batch.records.length + index}`,
				),
			);
		}),
	),
);

it.effect(
	"serializes periodic and explicit flushes, drops a failed submission and keeps the periodic sender alive",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				let finishFn: ((response: Response) => void) | undefined;
				const pending = new Promise<Response>((resolve) => {
					finishFn = resolve;
				});
				const batches: DiagnosticBatchSchema.Type[] = [];
				const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
				const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
					batches.push(
						DiagnosticBatchSchema.parse(
							fromJSON(await new Request(input, init).json()),
						),
					);
					return batches.length === 1 ? pending : Response.json(null);
				});
				const diagnostics = yield* createHttpApplicationDiagnosticsFx(
					connectionFn(fetchFn),
				);
				yield* diagnostics.writeDiagnosticRecordFx({
					...diagnostic,
					event: "first",
				});
				yield* TestClock.adjust(300_000);
				expect(fetchFn).toHaveBeenCalledOnce();
				yield* diagnostics.writeDiagnosticRecordFx(
					{
						...diagnostic,
						event: "newer",
					},
					{
						flush: true,
					},
				);
				yield* TestClock.adjust(600_000);
				expect(fetchFn).toHaveBeenCalledOnce();
				finishFn?.(
					Response.json(
						{
							error: "Unavailable",
						},
						{
							status: 503,
						},
					),
				);
				yield* TestClock.adjust(0);
				expect(warning).toHaveBeenCalledOnce();
				expect(
					batches.map((batch) =>
						batch.records.map((entry) =>
							entry.type === "diagnostic" ? entry.record.event : null,
						),
					),
				).toEqual([
					[
						"first",
					],
					[
						"newer",
					],
				]);
				yield* diagnostics.writeDiagnosticRecordFx({
					...diagnostic,
					event: "next interval",
				});
				yield* TestClock.adjust(300_000);
				expect(fetchFn).toHaveBeenCalledTimes(3);
				expect(batches[2]?.records).toEqual([
					{
						type: "diagnostic",
						record: {
							...diagnostic,
							event: "next interval",
						},
					},
				]);
				yield* TestClock.adjust(300_000);
				expect(fetchFn).toHaveBeenCalledTimes(3);
			}),
		),
);

it.effect("stops the timer at scope disposal without flushing queued diagnostics on close", () =>
	Effect.gen(function* () {
		const scope = yield* Scope.make();
		const fetchFn = vi.fn<typeof fetch>(async () => Response.json(null));
		const diagnostics = yield* createHttpApplicationDiagnosticsFx(connectionFn(fetchFn)).pipe(
			Effect.provideService(Scope.Scope, scope),
		);
		yield* diagnostics.writeDiagnosticRecordFx(diagnostic);
		yield* TestClock.adjust(299_999);
		expect(fetchFn).not.toHaveBeenCalled();
		yield* Scope.close(scope, Exit.void);
		yield* TestClock.adjust(600_000);
		expect(fetchFn).not.toHaveBeenCalled();
	}),
);

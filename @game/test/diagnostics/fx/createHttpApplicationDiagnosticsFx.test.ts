import "~test/server/serverfn/mockStartServerFunctions";
import { fromJSON } from "seroval";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { afterEach, vi } from "vitest";
import { type BackendConnection } from "~/client/service/BackendConnection";
import { createHttpApplicationDiagnosticsFx } from "~/diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { diagnosticsBatchFn } from "~/diagnostics/serverfn/diagnosticsBatchFn";
import { DiagnosticBatchSchema } from "~/diagnostics/schema/DiagnosticBatchSchema";
import { diagnosticBatchByteLimit } from "~/diagnostics/constant/diagnosticBatchByteLimit";
import { diagnosticBatchRecordLimit } from "~/diagnostics/constant/diagnosticBatchRecordLimit";

const connectionFn = (fetchFn: typeof fetch): BackendConnection => ({
	baseUrl: "https://data.serakki.test/api",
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
	"sends one ordered, schema-valid snapshot after five minutes without per-record or empty requests",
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
					diagnosticsBatchFn,
				);
				const record = {
					...diagnostic,
				};
				yield* diagnostics.writeDiagnosticRecordFx(record);
				yield* diagnostics.writeApplicationLogFx(application);
				yield* diagnostics.writeDiagnosticRecordFx({
					...diagnostic,
					event: "oversized",
					data: {
						evidence: Array.from(
							{
								length: 10,
							},
							() => "x".repeat(8_192),
						),
					},
				});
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
							{
								type: "diagnostic",
								record: {
									...diagnostic,
									event: "oversized",
									data: {
										truncated: "Diagnostic record exceeded 64 KiB.",
									},
								},
							},
						],
					},
				]);
				yield* TestClock.adjust(300_000);
				expect(fetchFn).toHaveBeenCalledOnce();
			}),
		),
);

it.effect(
	"keeps the newest ordered tail within both the record and the encoded UTF-8 byte limits",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const requests: string[] = [];
				const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
					requests.push(JSON.stringify(fromJSON(await new Request(input, init).json())));
					return Response.json(null);
				});
				const diagnostics = yield* createHttpApplicationDiagnosticsFx(
					connectionFn(fetchFn),
					diagnosticsBatchFn,
				);
				for (let index = 0; index < diagnosticBatchRecordLimit + 50; index++)
					yield* diagnostics.writeDiagnosticRecordFx({
						...diagnostic,
						event: `sample-${index}`,
					});
				yield* TestClock.adjust(300_000);
				expect(DiagnosticBatchSchema.parse(JSON.parse(requests[0]!)).records).toEqual(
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
				for (let index = 0; index < 30; index++)
					yield* diagnostics.writeApplicationLogFx({
						...application,
						message: `message-${index}`,
						body: "🌕".repeat(10_000),
					});
				yield* TestClock.adjust(300_000);
				const body = requests[1]!;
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

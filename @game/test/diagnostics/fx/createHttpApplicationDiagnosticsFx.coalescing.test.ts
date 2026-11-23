import "~test/server/serverfn/mockStartServerFunctions";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { fromJSON } from "seroval";
import { afterEach, vi } from "vitest";
import { createHttpApplicationDiagnosticsFx } from "~/diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { diagnosticsBatchFn } from "~/diagnostics/serverfn/diagnosticsBatchFn";
import { DiagnosticBatchSchema } from "~/diagnostics/schema/DiagnosticBatchSchema";
import type { DiagnosticRecordSchema } from "~/diagnostics/schema/DiagnosticRecordSchema";
import type { BackendConnection } from "~/client/service/BackendConnection";

const connectionFn = (fetchFn: typeof fetch): BackendConnection => ({
	baseUrl: "https://data.serakki.test/api",
	readyFx: Effect.void,
	subscribeSessionReplacedFn: () => () => {},
	fetchFn,
});
const unavailableFn = () =>
	Response.json(
		{
			error: "Unavailable",
		},
		{
			status: 503,
		},
	);
afterEach(() => vi.restoreAllMocks());

it.effect(
	"coalesces a fatal flush burst behind periodic I/O, drops failed submissions and keeps its next interval",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				let finishPeriodicFn: (response: Response) => void = () => undefined;
				let finishExplicitFn: (response: Response) => void = () => undefined;
				const periodic = new Promise<Response>((resolveFn) => {
					finishPeriodicFn = resolveFn;
				});
				const explicit = new Promise<Response>((resolveFn) => {
					finishExplicitFn = resolveFn;
				});
				const batches: DiagnosticBatchSchema.Type[] = [];
				const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
				let active = 0;
				let maximumActive = 0;
				const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
					active += 1;
					maximumActive = Math.max(maximumActive, active);
					batches.push(
						DiagnosticBatchSchema.parse(
							fromJSON(await new Request(input, init).json()),
						),
					);
					const index = batches.length;
					try {
						if (index === 1) return await periodic;
						if (index === 2) return await explicit;
						return Response.json(null);
					} finally {
						active -= 1;
					}
				});
				const diagnostics = yield* createHttpApplicationDiagnosticsFx(
					connectionFn(fetchFn),
					diagnosticsBatchFn,
				);
				const record = {
					level: "info",
					category: [
						"game",
					],
					event: "periodic",
				} satisfies DiagnosticRecordSchema.Type;
				yield* diagnostics.writeDiagnosticRecordFx(record);
				yield* TestClock.adjust(300_000);
				expect(fetchFn).toHaveBeenCalledOnce();
				for (const message of [
					"explicit-a",
					"explicit-b",
					"explicit-c",
				])
					yield* diagnostics.writeApplicationLogFx({
						level: "fatal",
						message,
						body: "Fatal boundary",
					});
				yield* TestClock.adjust(100_000);
				expect(fetchFn).toHaveBeenCalledOnce();
				finishPeriodicFn(unavailableFn());
				yield* TestClock.adjust(0);
				expect(warning).toHaveBeenCalledOnce();
				expect(fetchFn).toHaveBeenCalledTimes(2);
				// The failed periodic batch is retired, never replayed ahead of newer records.
				expect(
					batches[1]?.records.map((entry) =>
						entry.type === "application" ? entry.record.message : null,
					),
				).toEqual([
					"explicit-a",
					"explicit-b",
					"explicit-c",
				]);
				yield* TestClock.adjust(100_000);
				finishExplicitFn(unavailableFn());
				yield* TestClock.adjust(0);
				expect(warning).toHaveBeenCalledOnce();
				yield* diagnostics.writeDiagnosticRecordFx({
					...record,
					event: "next interval",
				});
				yield* TestClock.adjust(199_999);
				expect(fetchFn).toHaveBeenCalledTimes(2);
				yield* TestClock.adjust(1);
				expect(fetchFn).toHaveBeenCalledTimes(3);
				expect(batches[2]?.records).toEqual([
					{
						type: "diagnostic",
						record: {
							...record,
							event: "next interval",
						},
					},
				]);
				expect(maximumActive).toBe(1);
			}),
		),
);

import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import "~test/application-backend/serverfn/mockStartServerFunctions";
import { expect, it } from "@effect/vitest";
import { Effect, Exit, Scope } from "effect";
import { TestClock } from "effect/testing";
import { fromJSON } from "seroval";
import { vi } from "vitest";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { DiagnosticBatchSchema } from "~/application-diagnostics/schema/DiagnosticBatchSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";

const connectionFn = (fetchFn: typeof fetch): BackendConnection => ({
	baseUrl: "https://data.serakki.test/api",
	readyFx: Effect.void,
	localEvents: IdleBackendEvents,
	subscribeSessionReplacedFn: () => () => {},
	fetchFn,
});

it.effect(
	"admits an idle fatal flush before the synchronous caller returns and closes its sender on retirement",
	() =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			let admitted = 0;
			const observed: {
				signal?: AbortSignal;
			} = {};
			const diagnostics = yield* createHttpApplicationDiagnosticsFx({
				...connectionFn(async () => Response.json(null)),
				readyFx: Effect.gen(function* () {
					admitted += 1;
					yield* Effect.callback<void>((_resumeFn, lifetime) => {
						observed.signal = lifetime;
					});
				}),
			}).pipe(Effect.provideService(Scope.Scope, scope));
			Effect.runSync(
				diagnostics.writeApplicationLogFx({
					level: "fatal",
					message: "Fatal boundary",
					body: "Original product failure",
				}),
			);
			expect(admitted).toBe(1);
			expect(observed.signal?.aborted).toBe(false);
			yield* Scope.close(scope, Exit.void);
			expect(observed.signal?.aborted).toBe(true);
		}),
);

it.effect(
	"coalesces an explicit flush burst behind periodic I/O without postponing its next interval",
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
				for (const event of [
					"explicit-a",
					"explicit-b",
					"explicit-c",
				])
					yield* diagnostics.writeDiagnosticRecordFx(
						{
							...record,
							event,
						},
						{
							flush: true,
						},
					);
				yield* TestClock.adjust(100_000);
				expect(fetchFn).toHaveBeenCalledOnce();
				finishPeriodicFn(Response.json(null));
				yield* TestClock.adjust(0);
				expect(fetchFn).toHaveBeenCalledTimes(2);
				expect(
					batches[1]?.records.map((entry) =>
						entry.type === "diagnostic" ? entry.record.event : null,
					),
				).toEqual([
					"explicit-a",
					"explicit-b",
					"explicit-c",
				]);
				yield* TestClock.adjust(100_000);
				finishExplicitFn(Response.json(null));
				yield* TestClock.adjust(0);
				yield* diagnostics.writeDiagnosticRecordFx({
					...record,
					event: "next interval",
				});
				yield* TestClock.adjust(199_999);
				expect(fetchFn).toHaveBeenCalledTimes(2);
				yield* TestClock.adjust(1);
				expect(fetchFn).toHaveBeenCalledTimes(3);
				expect(maximumActive).toBe(1);
			}),
		),
);

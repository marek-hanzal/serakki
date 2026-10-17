import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { expect } from "vitest";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";
import { DiagnosticLogFiles } from "~shared/DiagnosticLogMetadata";

it.effect(
	"appends portable diagnostics for eleven five-minute intervals without application requests and renews expired grants",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createGameGrantFixtureFx();
				const diagnostics = yield* createHttpApplicationDiagnosticsFx(
					fixture.connection,
					fixture.files,
				);
				yield* diagnostics.writeDiagnosticRecordFx(
					{
						level: "info",
						category: [
							"game",
						],
						event: "session-started",
					},
					{
						flush: true,
					},
				);
				yield* TestClock.adjust(0);
				const warm = fixture.signingFetchFn.mock.calls.length;
				expect(warm).toBe(2);
				for (let index = 1; index <= 11; index++) {
					yield* diagnostics.writeDiagnosticRecordFx({
						level: "info",
						category: [
							"game",
						],
						event: `sample-${index}`,
					});
					yield* TestClock.adjust(300_000);
				}
				expect(fixture.signingFetchFn).toHaveBeenCalledTimes(warm);
				const bytes = fixture.objects.get(
					`${DiagnosticLogFiles.directory}/${DiagnosticLogFiles.session}`,
				)?.bytes;
				const records = new TextDecoder()
					.decode(bytes)
					.trim()
					.split("\n")
					.map((line) => JSON.parse(line));
				expect(records).toHaveLength(12);
				expect(records[0].properties.event).toBe("session-started");
				expect(records.at(-1).properties.event).toBe("sample-11");
				const transfers = fixture.dataFetchFn.mock.calls.length;
				yield* TestClock.adjust(300_000);
				expect(fixture.dataFetchFn).toHaveBeenCalledTimes(transfers);
				yield* diagnostics.writeDiagnosticRecordFx(
					{
						level: "error",
						category: [
							"game",
						],
						event: "session-failed",
					},
					{
						flush: true,
					},
				);
				yield* TestClock.adjust(0);
				expect(fixture.signingFetchFn).toHaveBeenCalledTimes(warm + 2);
			}),
		),
);

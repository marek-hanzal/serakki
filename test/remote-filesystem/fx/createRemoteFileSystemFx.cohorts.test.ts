// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createRemoteGameSaveStorageFx } from "~/game-persistence/fx/createRemoteGameSaveStorageFx";
import { createRemoteDiagnosticLogFx } from "~/application-diagnostics/fx/createRemoteDiagnosticLogFx";
import { DiagnosticLogMaxBytes } from "~shared/DiagnosticLogMetadata";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

it.effect(
	"warms returning-game checkpoints before they become due later in the same grant hour",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			for (const [slot, modifiedAtMs] of [
				[
					"5-min",
					0,
				],
				[
					"30-min",
					-900_000,
				],
				[
					"4-hour",
					-13_500_000,
				],
			] as const)
				fixture.objects.set(`game/saves/game/${slot}.serasave`, {
					bytes: Uint8Array.of(9),
					modifiedAtMs,
				});
			const saves = yield* createRemoteGameSaveStorageFx({
				fileSystem: fixture.files,
			});
			yield* saves.writeFx(
				{
					packageId: "game",
				},
				Uint8Array.of(1),
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.objects.get("game/saves/game/30-min.serasave")?.bytes).toEqual(
				Uint8Array.of(9),
			);
			expect(fixture.objects.get("game/saves/game/4-hour.serasave")?.bytes).toEqual(
				Uint8Array.of(9),
			);
			yield* TestClock.adjust(1_800_000);
			yield* saves.writeFx(
				{
					packageId: "game",
				},
				Uint8Array.of(2, 3),
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			for (const slot of [
				"current",
				"5-min",
				"30-min",
				"4-hour",
			])
				expect(fixture.objects.get(`game/saves/game/${slot}.serasave`)?.bytes).toEqual(
					Uint8Array.of(2, 3),
				);
		}),
);

it.effect("warms diagnostic archive reads, writes and deletes before the first real rotation", () =>
	Effect.gen(function* () {
		const fixture = yield* createGameGrantFixtureFx();
		const log = yield* createRemoteDiagnosticLogFx(fixture.files);
		const batch = {
			records: [
				{
					type: "diagnostic" as const,
					record: {
						level: "info" as const,
						category: [
							"game",
						],
						event: "probe",
					},
				},
			],
		};
		yield* log.writeBatchFx(batch);
		const warm = fixture.signingFetchFn.mock.calls.length;
		fixture.objects.set("diagnostics/support.jsonl", {
			bytes: new Uint8Array(DiagnosticLogMaxBytes - 1).fill(32),
			modifiedAtMs: 0,
		});
		for (const archive of [
			1,
			3,
		])
			fixture.objects.set(`diagnostics/support.jsonl.${archive}`, {
				bytes: Uint8Array.of(archive),
				modifiedAtMs: 0,
			});
		yield* TestClock.adjust(300_000);
		yield* log.writeBatchFx(batch);
		expect(fixture.signingFetchFn).toHaveBeenCalledTimes(warm);
		expect(fixture.objects.get("diagnostics/support.jsonl.4")?.bytes).toEqual(Uint8Array.of(3));
		expect(fixture.objects.has("diagnostics/support.jsonl.3")).toBe(false);
		expect(fixture.objects.get("diagnostics/support.jsonl.2")?.bytes).toEqual(Uint8Array.of(1));
		expect(fixture.objects.get("diagnostics/support.jsonl.1")?.bytes.byteLength).toBe(
			DiagnosticLogMaxBytes - 1,
		);
	}),
);

it.effect(
	"chunks expanded signing metadata at 64 while retaining exact output pairing beyond cache capacity",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const files = Array.from(
				{
					length: 64,
				},
				(_, index) => ({
					path: `game/saves/game-${index}/current.serasave`,
					bytes: Uint8Array.of(index),
					contentType: "application/octet-stream",
				}),
			);
			yield* fixture.files.writeFilesFx(files);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(6);
			for (const [, init] of fixture.signingFetchFn.mock.calls)
				expect(JSON.parse(String(init?.body)).length).toBeLessThanOrEqual(64);
			expect(fixture.objects.size).toBe(64);
			for (const file of files)
				expect(fixture.objects.get(file.path)?.bytes).toEqual(file.bytes);
		}),
);

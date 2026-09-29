import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { readRuntimeSnapshotTextFn } from "~/editor-board/fn/readRuntimeSnapshotTextFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

describe("readRuntimeSnapshotTextFn", () => {
	it.effect(
		"returns every canonical field and follows one item's inputs, jobs, and inventory",
		() =>
			Effect.gen(function* () {
				const session = yield* createGameSessionFx({
					config: prepareGameConfigFn(editorTestConfig),
					startPaused: true,
				});
				yield* session.runFx(startFx());
				const base = session.getSnapshotFn();
				const source = base.items[0];
				if (source === undefined) throw new Error("Start item is missing.");
				const owner = {
					...source,
					inventories: {
						room: 2,
					},
				};
				const runtime = RuntimeSchema.parse({
					...base,
					templateUidBySpace: {
						...base.templateUidBySpace,
						2: "initial",
					},
					items: [
						owner,
						{
							...source,
							id: "input-material",
							location: {
								scope: "input",
								ownerItemId: owner.id,
								lineUid: "line",
								inputIndex: 0,
							},
						},
						{
							...source,
							id: "job-material",
							location: {
								scope: "job",
								jobId: "job-1",
								inputIndex: 1,
							},
						},
						{
							...source,
							id: "room-item",
							location: {
								scope: "board",
								space: 2,
								position: {
									x: 0,
									y: 0,
								},
							},
						},
						{
							...source,
							id: "incoming",
							location: {
								scope: "delivery",
								phase: "outbound",
								generation: 1,
								origin: {
									scope: "board",
									space: 0,
									position: {
										x: 1,
										y: 0,
									},
								},
								remainingDurationMs: 50,
								target: {
									kind: "line-input",
									ownerItemId: owner.id,
									lineUid: "line",
									inputIndex: 2,
								},
							},
						},
					],
					jobs: [
						{
							id: "job-1",
							ownerItemId: owner.id,
							lineUid: "line",
							durationMs: 100,
							remainingMs: 40,
						},
					],
					jobQueue: [
						{
							id: "queued-1",
							ownerItemId: owner.id,
							lineUid: "line",
						},
					],
					defaultLineByOwnerItemId: {
						[owner.id]: "line",
					},
				});

				const full = readRuntimeSnapshotTextFn(runtime);
				expect(JSON.parse(full!.slice(full!.indexOf("{")))).toEqual(
					JSON.parse(JSON.stringify(runtime)),
				);
				const focused = readRuntimeSnapshotTextFn(runtime, owner.id);
				const detail = JSON.parse(focused!.slice(focused!.indexOf("{")));
				expect(detail.selectedItem.id).toBe(owner.id);
				expect(detail.inputItems.map((item: { id: string }) => item.id)).toEqual([
					"input-material",
				]);
				expect(detail.jobs.map((job: { id: string }) => job.id)).toEqual([
					"job-1",
				]);
				expect(detail.jobItems.map((item: { id: string }) => item.id)).toEqual([
					"job-material",
				]);
				expect(detail.inventoryRootItems.map((item: { id: string }) => item.id)).toEqual([
					"room-item",
				]);
				expect(detail.inboundDeliveries.map((item: { id: string }) => item.id)).toEqual([
					"incoming",
				]);
				expect(detail.queuedJobs.map((job: { id: string }) => job.id)).toEqual([
					"queued-1",
				]);
				expect(detail.ownedInventorySpaces[0]).toMatchObject({
					space: 2,
				});
				expect(detail.defaultLineByOwnerItemId[owner.id]).toBe("line");
				expect(readRuntimeSnapshotTextFn(runtime, "missing")).toBeUndefined();
				yield* session.disposeWithoutSaveFx;
			}),
	);
});

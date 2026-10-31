import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readLineInputAutofillSourcesFn } from "~/production-input/fn/readLineInputAutofillSourcesFn";
import { detachLineInputSourceFx } from "~/production-input/fx/detachLineInputSourceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { runtimeFn } from "~test/production-delivery/fx/advanceDeliveriesRuntimeFx.test/fixtures";
import {
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { useGameFx } from "~test/support/useGameFx";

it("rejects material admission for work in any stack form while keeping independent Inventory producers admissible", () => {
	const room = readSpaceInstanceIdFn({
		spaceUid: "room-2",
		ownerItemId: "top",
	});
	const consumer = {
		id: "consumer",
		revision: "consumer",
		item: inputRuntimeTestConfig.items.workshop!,
		location: workshopLocation,
	} satisfies BoardRuntimeItemSchema.Type;
	const top = {
		id: "top",
		revision: "top",
		item: inputRuntimeTestConfig.items.water!,
		location: sourceLocation(1),
		inventories: {
			"room-2": room,
		},
	} satisfies BoardRuntimeItemSchema.Type;
	const base = runtimeFn([
		consumer,
		top,
		{
			id: "sleeping",
			revision: "sleeping",
			item: inputRuntimeTestConfig.items.workshop!,
			location: {
				scope: "stack",
				ownerItemId: top.id,
			},
		},
		{
			id: "interior",
			revision: "interior",
			item: inputRuntimeTestConfig.items.workshop!,
			location: {
				...workshopLocation,
				space: room,
			},
		},
	]);
	const interiorJob = {
		id: "interior-job",
		ownerItemId: "interior",
		lineUid: "line:workshop:build",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:workshop:build",
		}),
		durationMs: 1000,
		remainingMs: 500,
	};
	const independent = {
		...base,
		spaceUidByInstance: {
			...base.spaceUidByInstance,
			[room]: "room-2",
		},
		jobs: [
			interiorJob,
		],
	} satisfies RuntimeSchema.Type;
	const active = {
		...independent,
		jobs: [
			...independent.jobs,
			{
				...interiorJob,
				id: "sleeping-job",
				ownerItemId: "sleeping",
			},
		],
	} satisfies RuntimeSchema.Type;
	const queued = {
		...independent,
		jobQueue: [
			{
				id: "sleeping-request",
				ownerItemId: "sleeping",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
			},
		],
	} satisfies RuntimeSchema.Type;
	const sources = (runtime: RuntimeSchema.Type) =>
		readLineInputAutofillSourcesFn({
			owner: consumer,
			runtime,
			query: {
				distance: "far",
				selector: {
					type: "item",
					itemUid: "water",
				},
			},
		}).map((item) => item.id);

	expect(sources(independent)).toEqual([
		top.id,
	]);
	expect(sources(active)).toEqual([]);
	expect(sources(queued)).toEqual([]);

	const results = Effect.runSync(
		Effect.gen(function* () {
			return {
				independent: yield* detachLineInputSourceFx({
					runtime: independent,
					source: top,
				}),
				active: yield* detachLineInputSourceFx({
					runtime: active,
					source: top,
				}),
				queued: yield* Effect.result(
					detachLineInputSourceFx({
						runtime: queued,
						source: top,
					}),
				),
			};
		}).pipe(
			useGameFx({
				config: inputRuntimeTestConfig,
			}),
		),
	);
	expect(results.independent.type).toBe("detached");
	if (results.independent.type === "detached") {
		expect(results.independent.runtime.jobs).toEqual([
			interiorJob,
		]);
		expect(results.independent.runtime.items.map((item) => item.id)).toEqual([
			"consumer",
			"sleeping",
			"interior",
		]);
	}
	expect(results.active).toEqual({
		type: "active-job",
		jobIds: [
			"sleeping-job",
		],
	});
	expect(Result.isFailure(results.queued)).toBe(true);
	if (Result.isFailure(results.queued))
		expect(results.queued.failure).toMatchObject({
			_tag: "JobOwnerBusyError",
			ownerItemId: "sleeping",
			jobIds: [],
			requestIds: [
				"sleeping-request",
			],
		});
});

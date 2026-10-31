import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";
import {
	createConfigFn,
	target,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("rechecks live Units after delivery before spending or creating a job", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("selected");
			yield* enqueueLineFx(target);
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === "owner"
								? {
										...item,
										remainingUnits: 1,
									}
								: item,
						),
					},
				] as const),
			);
			yield* runTickRuntimeByFx({
				elapsedMs: 600,
			});
			const blocked = yield* readRuntimeFx();
			expect(blocked.jobs).toEqual([]);
			expect(blocked.jobQueue[0].materialSelected).toBe(true);
			expect(blocked.items.find((item) => item.id === "selected")?.location.scope).toBe(
				"input",
			);
			expect(blocked.items.find((item) => item.id === "owner")?.remainingUnits).toBe(1);
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						min: 0,
					},
					"consume",
					2,
				),
			}),
		),
	);
});

it("projects a sealed buffered cohort ready even when its own request fills queue capacity", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("selected");
			yield* enqueueLineFx(target);
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === "owner"
								? {
										...item,
										remainingUnits: 1,
									}
								: item,
						),
					},
				] as const),
			);
			yield* runTickRuntimeByFx({
				elapsedMs: 600,
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === "owner"
								? {
										...item,
										remainingUnits: 9,
									}
								: item,
						),
					},
				] as const),
			);
			const queue = yield* readItemDetailQueueFx({
				itemId: "owner",
				runtime: yield* readRuntimeFx(),
			});
			expect(queue).toMatchObject({
				kind: "available",
				request: [
					{
						status: "inputs-ready",
					},
				],
			});
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						min: 0,
					},
					"consume",
					2,
					1,
				),
			}),
		),
	);
});

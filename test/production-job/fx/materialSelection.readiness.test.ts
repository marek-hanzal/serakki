import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";
import { readBoardLineStatusFx } from "~/studio-board/fx/readBoardLineStatusFx";
import {
	createConfigFn,
	target,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("projects Production queue readiness while Reaction-only owners expose no work", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			const initial = yield* readRuntimeFx();
			const lineUid = initial.items.find(({ id }) => id === "owner")?.item.lines[0]?.uid;
			if (lineUid === undefined) throw new Error("Expected the owner's authored Line.");
			const reactionOnly = {
				...initial,
				items: initial.items.map((item) =>
					item.id === "owner"
						? {
								...item,
								item: {
									...item.item,
									production: undefined,
									reactions: [
										{
											uid: "observe",
											title: "Observe",
											conditionUid: "condition:always",
											lines: [
												{
													lineUid,
													weight: 1,
												},
											],
										},
									],
								},
								reactions: {
									observe: {
										status: "armed" as const,
										sequence: 0,
									},
								},
								reactionSequence: 0,
							}
						: item,
				),
			};
			expect(
				yield* readItemDetailQueueFx({
					itemId: "owner",
					runtime: reactionOnly,
				}),
			).toEqual({
				kind: "unavailable",
			});
			expect(
				yield* readBoardLineStatusFx({
					ownerItemId: "owner",
					runtime: reactionOnly,
				}),
			).toMatchObject({
				defaultProductionUid: null,
				queue: null,
				jobs: [],
				requests: [],
				lines: [],
			});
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
										item: {
											...item.item,
											lines: item.item.lines.map((line) => ({
												...line,
												enable: "condition:never",
											})),
										},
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
										item: {
											...item.item,
											lines: item.item.lines.map((line) => ({
												...line,
												enable: "condition:always",
											})),
										},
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
					1,
				),
			}),
		),
	);
});

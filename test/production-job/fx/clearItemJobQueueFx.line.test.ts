import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import {
	clearItemJobQueueConfig,
	clearItemJobQueueState,
} from "./clearItemJobQueueFx.test/fixture";

it("clears exactly one owner's selected line while retaining other lines, owners, paid work and all Board identities", () => {
	const base = clearItemJobQueueConfig;
	const production = base.items.forge.production!;
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				production: {
					...production,
					maxQueueSize: 4,
					lines: [
						...production.lines,
						{
							...production.lines[0],
							uid: "other",
						},
					],
				},
			},
		},
	});
	const state = {
		...clearItemJobQueueState,
		jobQueue: [
			...clearItemJobQueueState.jobQueue,
			{
				id: "queued:other-line",
				ownerItemId: "runtime:forge:primary",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "other",
				}),
			},
		],
	};
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			const transition = yield* (yield* CommittedTransitionsFx).read;
			const props = {
				ownerItemId: "runtime:forge:primary",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			};
			const cleared = yield* clearItemJobQueueFx(props);
			const after = yield* readRuntimeFx();
			expect(cleared.map(({ id }) => id)).toEqual([
				"job:queued:first",
				"job:queued:second",
			]);
			expect(after.jobQueue).toEqual(
				before.jobQueue.filter(
					(request) =>
						request.ownerItemId !== props.ownerItemId ||
						request.executionUid !== props.executionUid,
				),
			);
			expect(after.jobs).toEqual(before.jobs);
			expect(after.items).toEqual(before.items);
			expect((yield* (yield* CommittedTransitionsFx).read).sequence).toBe(
				transition.sequence + 1,
			);
			yield* clearItemJobQueueFx({
				...props,
				requestId: "job:queued:first",
			});
			yield* clearItemJobQueueFx({
				...props,
				requestId: "queued:other-line",
			});
			expect(yield* readRuntimeFx()).toBe(after);
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
});

import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";
import { DeadlineProbe } from "../constant/DeadlineProbe";

/** A long Job opens the latch, the first Interval closes it, and the next Interval reopens it. */
export const createDeadlineProbeFn = () =>
	({
		...itemFn(Uids.deadlineOwner, "Timed latch"),
		ui: "production",
		counters: [
			{
				uid: Uids.deadlineCounter,
				initial: 0,
				min: 0,
				max: 1,
			},
		],
		production: {
			lines: [
				{
					...lineFn(
						Uids.deadlineJob,
						"Open the latch",
						[],
						[
							{
								type: "counter",
								counterUid: Uids.deadlineCounter,
								delta: 1,
							},
						],
					),
					runtimeMs: DeadlineProbe.durationMs,
				},
			],
		},
		interval: [
			{
				uid: Uids.deadlineInterval,
				intervalMs: DeadlineProbe.durationMs,
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: Uids.deadlineCounter,
						delta: -1,
					},
				],
			},
			{
				uid: Uids.deadlineFollowup,
				intervalMs: DeadlineProbe.followupMs,
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: Uids.deadlineCounter,
						delta: 1,
					},
				],
			},
		],
	}) satisfies z.input<ItemSchema>;

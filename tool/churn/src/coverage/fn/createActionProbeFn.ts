import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";

/** The shortcut exercises Action UI and completes one observable change on the next Tick. */
export const createActionProbeFn = () =>
	({
		...itemFn(Uids.benchSwitch, "Bench switch"),
		ui: "action",
		trigger: "action",
		counters: [
			{
				uid: Uids.benchSwitchCounter,
				initial: 0,
				min: 0,
			},
		],
		production: {
			lines: [
				lineFn(
					Uids.benchSwitchLine,
					"Run the switch",
					[],
					[
						{
							type: "counter",
							counterUid: Uids.benchSwitchCounter,
							delta: 1,
						},
					],
				),
			],
		},
	}) satisfies z.input<ItemSchema>;

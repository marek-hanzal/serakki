import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { lineFn } from "../../world/fn/lineFn";
import { AllocationProbe } from "../constant/AllocationProbe";

/** Authored order leaves the close-by request last even when all inputs have two candidates. */
export const createAllocationProbeFn = () =>
	[
		{
			...itemFn(Uids.assemblyBench, "Assembly bench"),
			ui: "production",
			production: {
				lines: [
					lineFn(
						Uids.assemblyLine,
						"Assemble a fitting",
						[
							...AllocationProbe.groups.map(({ uid }) => ({
								type: "materials" as const,
								quantity: 1,
								query: {
									distance: "any" as const,
									selector: {
										type: "group" as const,
										groupUid: uid,
									},
								},
							})),
							{
								type: "materials",
								quantity: 1,
								query: {
									distance: "near-close",
									selector: {
										type: "any",
									},
								},
							},
						],
						[],
					),
				],
			},
		},
		...AllocationProbe.stock.map(({ uid, title, groups }) => ({
			...itemFn(uid, title),
			groups: [
				...groups,
			],
		})),
	] satisfies z.input<ItemSchema>[];

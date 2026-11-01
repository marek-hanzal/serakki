import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { describe, expect, it } from "vitest";

import { resolveInputRunFn } from "~/production-input/fn/resolveInputRunFn";
import { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { InputRuntimeItemSchema } from "~/game-runtime/schema/InputRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { inputRuntimeTestConfig } from "~test/production-input/support/inputRuntimeTestConfig";

const workshop = inputRuntimeTestConfig.items.workshop;
const workshopLine = workshop.lines[0];

const owner = {
	id: "runtime:workshop",
	item: inputRuntimeTestConfig.items.workshop,
	location: {
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},

	revision: "revision:owner",
} as const;

const bufferedItem = ({ id, inputIndex }: { id: string; inputIndex: number }) => {
	return {
		id,
		item: inputRuntimeTestConfig.items.water,
		location: {
			scope: "input",
			ownerItemId: owner.id,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:workshop:build",
			}),
			inputIndex,
		},

		revision: `revision:${id}`,
	} satisfies InputRuntimeItemSchema.Type;
};

describe("resolveInputRunFn", () => {
	it("plans only materials owned by the exact input slot", () => {
		const runtime = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [
				owner,
				bufferedItem({
					id: "runtime:water:a",
					inputIndex: 0,
				}),
				bufferedItem({
					id: "runtime:water:other-slot",
					inputIndex: 1,
				}),
				bufferedItem({
					id: "runtime:water:c",
					inputIndex: 0,
				}),
				bufferedItem({
					id: "runtime:water:d",
					inputIndex: 0,
				}),
				bufferedItem({
					id: "runtime:water:b",
					inputIndex: 0,
				}),
			],
			jobs: [],

			jobQueue: [],
			defaultProductionByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;
		const result = resolveInputRunFn({
			input: MaterialSchema.parse(workshopLine.input[0]),
			inputIndex: 0,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:workshop:build",
			}),
			ownerItemId: owner.id,

			runtime,
		});

		expect(result.resolution).toMatchObject({
			storedQuantity: 4,
			runQuantity: 3,
			ready: true,
		});
		expect(result.plan).toMatchObject({
			quantity: 3,
			item: [
				{
					itemId: "runtime:water:a",
				},
				{
					itemId: "runtime:water:c",
				},
				{
					itemId: "runtime:water:d",
				},
			],
		});
	});
});

import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { resolveInputRunFx } from "~/production-input/fx/resolveInputRunFx";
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
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "line:workshop:build",
			}),
			inputIndex,
		},

		revision: `revision:${id}`,
	} satisfies InputRuntimeItemSchema.Type;
};

describe("resolveInputRunFx", () => {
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
		const result = Effect.runSync(
			resolveInputRunFx({
				input: workshopLine.input[0],
				inputIndex: 0,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				ownerItemId: owner.id,
				reservedUnits: new Map(),
				runtime,
			}),
		);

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

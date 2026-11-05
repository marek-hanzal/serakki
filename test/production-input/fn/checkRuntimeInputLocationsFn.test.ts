import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import {
	inputRuntimeTestConfig,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

const owner = {
	id: "runtime:workshop",
	item: inputRuntimeTestConfig.items.workshop,
	location: workshopLocation,

	revision: "revision:owner",
} as const;

const inputItem = ({
	id = "runtime:water",
	inputIndex = 0,
	itemId = "water",
	lineUid = "line:workshop:build",
	ownerItemId = "runtime:workshop",
}: {
	id?: string;
	inputIndex?: number;
	itemId?: "stone" | "water";
	lineUid?: string;
	ownerItemId?: string;
}) => {
	return {
		id,
		item: inputRuntimeTestConfig.items[itemId],
		location: {
			scope: "input" as const,
			ownerItemId,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: lineUid,
			}),
			inputIndex,
		},

		revision: `revision:${id}`,
	};
};

const checkFx = (runtime: RuntimeSchema.Type) => {
	return checkRuntimeFx({
		runtime,
	}).pipe(
		useGameFx({
			config: inputRuntimeTestConfig,
		}),
	);
};

describe("checkRuntimeInputLocationsFn", () => {
	it("reports missing owners, lines, slots, selector mismatches, and exceeded capacity", () => {
		const result = Effect.runSync(
			checkFx({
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
					{
						...owner,
						item: {
							...owner.item,
							reactions: [
								{
									uid: "reaction:build",
									title: "Build now",
									lines: [
										{
											line: {
												...owner.item.production!.lines[0].line,
												uid: "reaction:build-line",
											},
											weight: 1,
										},
									],
									conditionUid: "condition:daytime",
								},
							],
						},
						reactions: {
							"reaction:build": {
								status: "armed",
								sequence: 0,
							},
						},
					},
					inputItem({
						id: "runtime:missing-owner",
						ownerItemId: "runtime:missing",
					}),
					inputItem({
						id: "runtime:missing-line",
						lineUid: "line:missing",
					}),
					{
						...inputItem({
							id: "runtime:reaction-buffer",
						}),
						location: {
							...inputItem({}).location,
							executionUid: readItemLineUseUidFn({
								type: "reaction",
								uid: "reaction:build",
								lineUid: "reaction:build-line",
							}),
						},
					},
					inputItem({
						id: "runtime:invalid-slot",
						inputIndex: 1,
					}),
					inputItem({
						id: "runtime:mismatch",
						itemId: "stone",
					}),
					inputItem({
						id: "runtime:overflow:c",
					}),
					inputItem({
						id: "runtime:overflow:d",
					}),
					inputItem({
						id: "runtime:overflow:a",
					}),
					inputItem({
						id: "runtime:overflow:b",
					}),
				],
				jobs: [],

				jobQueue: [],
				defaultProductionByOwnerItemId: {},
			}),
		);

		expect(result.issues.map((issue) => issue.type)).toEqual([
			RuntimeCheckIssueEnumSchema.enum.InputOwnerMissing,
			RuntimeCheckIssueEnumSchema.enum.InputLineMissing,
			RuntimeCheckIssueEnumSchema.enum.InputLineMissing,
			RuntimeCheckIssueEnumSchema.enum.InputSlotInvalid,
			RuntimeCheckIssueEnumSchema.enum.InputSelectorMismatch,
			RuntimeCheckIssueEnumSchema.enum.InputCapacityExceeded,
		]);
	});
});

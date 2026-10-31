import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Small complete runtime for renderer tests that do not execute gameplay. */
export const testGameRuntime: RuntimeSchema.Type = {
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
	items: [],
	jobs: [],
	jobQueue: [],
	defaultProductionByOwnerItemId: {},
};

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Small complete runtime for renderer tests that do not execute gameplay. */
export const testGameRuntime: RuntimeSchema.Type = {
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: 0,
	templateUidBySpace: {},
	items: [],
	jobs: [],
	jobQueue: [],
	defaultLineByOwnerItemId: {},
};

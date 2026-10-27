import { Effect } from "effect";
import { createDemoGameFx } from "~/demo-game/fx/createDemoGameFx";
import { websitePlayground } from "~/site-playground/config/websitePlayground";
import type { websiteBoardSlots as WebsiteBoardSlot } from "~/site-playground/constant/websiteBoardSlots";

/** Acquires the canonical session; the shared Game shell owns Pixi and Item Detail. */
export const createDemoBoardFx = Effect.fn("createDemoBoardFx")(
	({
		demo,
		onFailureFn,
	}: {
		readonly demo: WebsiteBoardSlot;
		readonly onFailureFn: () => void;
	}) =>
		Effect.gen(function* () {
			const templateUid = websitePlayground.boards[demo];
			if (templateUid === undefined)
				return yield* Effect.fail(new Error(`Missing named Template ${demo}.`));
			return yield* createDemoGameFx({
				templateUid,
				onFailureFn,
				simpleMode: demo === "gameplay",
			});
		}),
);

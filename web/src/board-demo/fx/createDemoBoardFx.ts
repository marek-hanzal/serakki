import { Effect } from "effect";
import { createDemoGameFx } from "~web/demo-game/fx/createDemoGameFx";
import { websitePlayground } from "~web/site-playground/config/websitePlayground";
import type { websiteBoardSlots as WebsiteBoardSlot } from "~web/site-playground/constant/websiteBoardSlots";

/** Acquires the canonical session; the shared Game shell owns Pixi and Item Detail. */
export const createDemoBoardFx = Effect.fn("createDemoBoardFx")(
	({
		demo,
		clockPreview = false,
		onFailureFn,
	}: {
		readonly demo: WebsiteBoardSlot;
		readonly clockPreview?: boolean;
		readonly onFailureFn: () => void;
	}) =>
		Effect.gen(function* () {
			const spaceUid = websitePlayground.boards[demo];
			if (spaceUid === undefined)
				return yield* Effect.fail(new Error(`Missing named Space ${demo}.`));
			return yield* createDemoGameFx({
				spaceUid,
				onFailureFn,
				clockPreview,
				simpleMode: demo === "gameplay",
			});
		}),
);

import { Effect } from "effect";
import { createDemoGameFx } from "~web/demo-game/fx/createDemoGameFx";
import { siteContent } from "~web/site-home/constant/siteContent";
import type { boardDemoSlots as BoardDemoSlot } from "~web/board-demo/constant/boardDemoSlots";

/** Acquires the canonical session; the shared Game shell owns Pixi and Item Detail. */
export const createDemoBoardFx = Effect.fn("createDemoBoardFx")(
	({
		demo,
		onFailureFn,
	}: {
		readonly demo: BoardDemoSlot;
		readonly onFailureFn: () => void;
	}) =>
		Effect.gen(function* () {
			const spaceUid = siteContent.boards[demo];
			return yield* createDemoGameFx({
				spaceUid,
				onFailureFn,
				simpleMode: demo === "gameplay",
			});
		}),
);

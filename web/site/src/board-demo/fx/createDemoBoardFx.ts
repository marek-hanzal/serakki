import { Effect } from "effect";
import { createDemoGameFx } from "../../demo-game/fx/createDemoGameFx";
import {
	readWebsiteResourceUrlFn,
	websitePlayground,
} from "../../playground/config/websitePlayground";
import { readPlaygroundConfigFn } from "../../playground/fn/readPlaygroundConfigFn";
import {
	readWebsiteTemplateFn,
	type WebsiteBoardSlot,
} from "../../playground/fn/readWebsiteTemplateFn";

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
			const templateUid = readWebsiteTemplateFn(websitePlayground.config, demo)?.uid;
			if (templateUid === undefined)
				return yield* Effect.fail(new Error(`Missing named Template ${demo}.`));
			return yield* createDemoGameFx({
				config: readPlaygroundConfigFn(websitePlayground.config, templateUid),
				resources: websitePlayground.resources,
				getResourceUrlFn: readWebsiteResourceUrlFn,
				onFailureFn,
			});
		}),
);

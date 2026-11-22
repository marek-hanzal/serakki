import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace TutorialPage {
	/** Space UIDs of the tutorial pack: the first is current and every listed Space starts initialized. */
	export interface Example {
		readonly spaceUids: readonly [IdSchema.Type, ...IdSchema.Type[]];
	}
}

/** One tutorial page; its texts are Game UI translation keys and its layout fixes how many examples it shows. */
export type TutorialPage = {
	readonly title: string;
	readonly step: string;
	readonly intro: readonly string[];
} & (
	| {
			readonly layout: "pair";
			readonly examples: readonly [TutorialPage.Example, TutorialPage.Example];
	  }
	| {
			readonly layout: "production";
			readonly example: TutorialPage.Example;
	  }
	| {
			readonly layout: "portal";
			readonly example: TutorialPage.Example;
			readonly note: readonly string[];
	  }
);

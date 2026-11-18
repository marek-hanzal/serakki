import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Authoring labels enrich C++ material facts without evaluating availability in the renderer. */
export interface ItemLineInput extends Readonly<GameViewSchema.DetailInput> {
	readonly selector: SelectorSchema.Type;
	readonly distance: MaterialSchema.Type["query"]["distance"];
	readonly quantity: MaterialSchema.Type["quantity"];
}

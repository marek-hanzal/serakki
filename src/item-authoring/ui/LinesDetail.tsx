import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineReferencesDetail } from "~/item-authoring/ui/LineReferencesDetail";

/** Every local definition is visible, including Lines with no executable binding. */
export const LinesDetail = ({ item }: { readonly item: ItemSchema.Type }) => (
	<LineReferencesDetail
		item={item}
		value={item.lines.map(({ uid }) => ({
			lineUid: uid,
		}))}
	/>
);

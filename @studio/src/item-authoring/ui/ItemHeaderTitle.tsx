import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Keeps the item identity and its complete artwork together in detail and form headers. */
export const ItemHeaderTitle = ({
	materialUid,
	title,
}: {
	readonly materialUid: ItemSchema.Type["artwork"]["materialUid"];
	readonly title: string | number;
}) => (
	<StudioSectionTitle
		section="Item"
		name={title}
		dataUi="StudioItemHeaderTitle"
		leading={
			materialUid === 0 ? undefined : (
				<StudioItemThumbnail
					className="size-10 rounded-none border-0 bg-transparent"
					materialUid={materialUid}
				/>
			)
		}
	/>
);

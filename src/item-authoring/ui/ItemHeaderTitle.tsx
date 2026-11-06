import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Keeps the item identity and its complete artwork together in detail and form headers. */
export const ItemHeaderTitle = ({
	materialUid,
	title,
}: {
	readonly materialUid: ItemSchema.Type["artwork"]["materialUid"];
	readonly title: string;
}) => (
	<h1
		className="flex min-w-0 items-center gap-2 text-xl font-semibold"
		data-ui="StudioItemHeaderTitle"
	>
		{materialUid === "" ? null : (
			<>
				<StudioItemThumbnail
					className="size-10 rounded-none border-0 bg-transparent"
					materialUid={materialUid}
				/>
				<span className="shrink-0 text-subtle">·</span>
			</>
		)}
		<span className="shrink-0">Item</span>
		<span className="shrink-0 text-subtle">·</span>
		<span className="truncate">{title}</span>
	</h1>
);

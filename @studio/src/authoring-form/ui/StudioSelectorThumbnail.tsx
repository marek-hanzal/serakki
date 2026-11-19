import { Asterisk, Tags } from "lucide-react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";

/** A Group has its own marker; no member is presented as the required definition. */
export const StudioSelectorThumbnail = ({
	selector,
	items,
}: {
	readonly selector: SelectorSchema.Type;
	readonly items: ReadonlyMap<number, ItemSchema.Type>;
}) =>
	match(selector)
		.with(
			{
				type: "any",
			},
			() => (
				<span
					className="grid size-18 shrink-0 place-items-center rounded-md bg-canvas/70 text-accent"
					data-ui="StudioAnyThumbnail"
				>
					<Asterisk className="size-9" />
				</span>
			),
		)
		.with(
			{
				type: "item",
			},
			({ itemUid }) => (
				<StudioItemThumbnail
					size="md"
					className="rounded-md"
					materialUid={items.get(itemUid)?.artwork.materialUid ?? 0}
				/>
			),
		)
		.with(
			{
				type: "group",
			},
			() => (
				<span
					className="grid size-18 shrink-0 place-items-center rounded-md bg-canvas/70 text-accent"
					data-ui="StudioGroupThumbnail"
				>
					<Tags className="size-9" />
				</span>
			),
		)
		.exhaustive();

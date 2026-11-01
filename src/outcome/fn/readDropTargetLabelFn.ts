import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";

/** Readable authored target, without pretending a definition is a selected runtime identity. */
export const readDropTargetLabelFn = ({
	target,
	items,
	spaces = [],
}: {
	readonly target: DropTargetSchema.Type;
	readonly items: ReadonlyMap<string, Pick<ItemSchema.Type, "title">>;
	readonly spaces?: readonly SpaceSchema.Type[];
}) => {
	const selection = readSelectorLabelFn({
		selector: target.type === "query" ? target.query.selector : target.selector,
		items,
	});
	return target.type === "query"
		? `${selection} · nearest · ${target.query.distance}`
		: `${selection} · ${spaces.find(({ uid }) => uid === target.spaceUid)?.title ?? target.spaceUid} · Y/X/ID`;
};

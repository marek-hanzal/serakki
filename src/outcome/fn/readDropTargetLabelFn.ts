import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";

/** Labels the authored Board address or identity search. */
export const readDropTargetLabelFn = ({
	target,
	items,
	spaces = [],
}: {
	readonly target: DropTargetSchema.Type;
	readonly items: ReadonlyMap<string, Pick<ItemSchema.Type, "title">>;
	readonly spaces?: readonly SpaceSchema.Type[];
}) => {
	if (target.type === "position") {
		const title = spaces.find(({ uid }) => uid === target.spaceUid)?.title ?? target.spaceUid;
		const x = Number.isNaN(target.x) ? "?" : target.x;
		const y = Number.isNaN(target.y) ? "?" : target.y;
		return `${title} · (${x}, ${y})`;
	}
	const selection = readSelectorLabelFn({
		selector: target.type === "query" ? target.query.selector : target.selector,
		items,
	});
	return target.type === "query"
		? `${selection} · nearest · ${target.query.distance}`
		: `${selection} · ${spaces.find(({ uid }) => uid === target.spaceUid)?.title ?? target.spaceUid} · Y/X/ID`;
};

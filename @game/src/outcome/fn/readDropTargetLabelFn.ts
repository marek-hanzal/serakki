import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";

/** Labels one authored global Board address. */
export const readDropTargetLabelFn = ({
	target,
	spaces = [],
}: {
	readonly target: DropTargetSchema.Type;
	readonly spaces?: readonly SpaceSchema.Type[];
}) => {
	const title = spaces.find(({ uid }) => uid === target.spaceUid)?.title ?? target.spaceUid;
	const x = Number.isNaN(target.x) ? "?" : target.x;
	const y = Number.isNaN(target.y) ? "?" : target.y;
	return `${title} · (${x}, ${y})`;
};

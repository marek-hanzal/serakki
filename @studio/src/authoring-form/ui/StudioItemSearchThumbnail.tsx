import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { twMerge } from "tailwind-merge";
import type { useStudioItemThumbnailController } from "~studio/authoring-form/ui/useStudioItemThumbnailController";

import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";

/** Renders the compact item preview placed beside Studio search controls. */
const StudioItemSelectedThumbnail = ({
	className,
	materialUid,
}: {
	readonly className?: string;
	readonly materialUid: useStudioItemThumbnailController.Props["materialUid"];
}) => (
	<StudioItemThumbnail
		className={twMerge("rounded-lg", className)}
		materialUid={materialUid}
		size="input"
	/>
);

/** Resolves the appropriate item thumbnail used by shared search combobox slots. */
export const StudioItemSearchThumbnail = ({
	className,
	item,
	selected = false,
}: {
	readonly className?: string;
	readonly item: ItemSchema.Type | undefined;
	readonly selected?: boolean;
}) =>
	match({
		selected,
		item,
	})
		.with(
			{
				selected: true,
			},
			() => (
				<StudioItemSelectedThumbnail
					className={className}
					materialUid={item?.artwork.materialUid ?? 0}
				/>
			),
		)
		.with(
			{
				item: undefined,
			},
			() => (
				<StudioItemThumbnail
					className={className}
					materialUid={0}
				/>
			),
		)
		.with(
			{
				item: P.nonNullable,
			},
			({ item }) => (
				<StudioItemThumbnail
					className={className}
					materialUid={item.artwork.materialUid}
					size="lg"
				/>
			),
		)
		.exhaustive();

import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { twMerge } from "tailwind-merge";
import type { useStudioItemThumbnailController } from "~/authoring-form/ui/useStudioItemThumbnailController";

import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";

/** Renders the compact item preview placed beside Studio search controls. */
const StudioItemSelectedThumbnail = ({
	className,
	materialUids,
}: {
	readonly className?: string;
	readonly materialUids: useStudioItemThumbnailController.Props["materialUids"];
}) => (
	<StudioItemThumbnail
		className={twMerge("rounded-lg", className)}
		materialUids={materialUids}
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
					materialUids={
						item?.artwork.default ?? [
							"",
						]
					}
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
					materialUids={[
						"",
					]}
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
					materialUids={item.artwork.default}
					size="lg"
				/>
			),
		)
		.exhaustive();

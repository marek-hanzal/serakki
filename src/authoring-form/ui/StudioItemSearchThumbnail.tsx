import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { twMerge } from "tailwind-merge";
import type { useStudioItemThumbnailController } from "~/authoring-form/ui/useStudioItemThumbnailController";

import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";

/** Renders the compact item preview placed beside Studio search controls. */
const StudioItemSelectedThumbnail = ({
	className,
	resourceUids,
}: {
	readonly className?: string;
	readonly resourceUids: useStudioItemThumbnailController.Props["resourceUids"];
}) => (
	<StudioItemThumbnail
		className={twMerge("rounded-lg", className)}
		resourceUids={resourceUids}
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
					resourceUids={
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
					resourceUids={[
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
					resourceUids={item.artwork.default}
					size="lg"
				/>
			),
		)
		.exhaustive();

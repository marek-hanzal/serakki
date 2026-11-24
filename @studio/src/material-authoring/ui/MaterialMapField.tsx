import type { z } from "zod";
import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";

/** One Material map Artwork reference; an empty reference reads as no map. */
export const MaterialMapField = ({
	label,
	field,
	artworkUid,
	optional = true,
	onChangeFn,
}: {
	readonly label: string;
	/** The owning schema field; its description is the ⓘ text. */
	readonly field: z.core.$ZodType;
	readonly artworkUid: number | undefined;
	readonly optional?: boolean;
	readonly onChangeFn: (artworkUid: number | undefined) => void;
}) => (
	<ResourceReferenceControl
		resourceType="artwork"
		label={label}
		clearLabel={optional ? "Clear" : undefined}
		field={field}
		emptyLabel="No Artwork found"
		optional={optional}
		value={artworkUid ?? 0}
		onChangeFn={(uid) => onChangeFn(uid || undefined)}
	/>
);

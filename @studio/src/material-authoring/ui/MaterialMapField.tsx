import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";

/** One Material map Artwork reference; an empty reference reads as no map. */
export const MaterialMapField = ({
	label,
	description,
	artworkUid,
	optional = true,
	onChangeFn,
}: {
	readonly label: string;
	readonly description?: string;
	readonly artworkUid: number | undefined;
	readonly optional?: boolean;
	readonly onChangeFn: (artworkUid: number | undefined) => void;
}) => (
	<ResourceReferenceControl
		resourceType="artwork"
		label={label}
		clearLabel={optional ? "Clear" : undefined}
		description={description}
		emptyLabel="No Artwork found"
		optional={optional}
		value={artworkUid ?? 0}
		onChangeFn={(uid) => onChangeFn(uid || undefined)}
	/>
);

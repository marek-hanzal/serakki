import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { useMemo } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { Workflow } from "lucide-react";
import { ItemFormSectionLink } from "~/item-authoring/ui/ItemFormSectionLink";

interface LineReferenceControlProps {
	readonly value: string;
	readonly lines: readonly ProductionDraft.Line[];
	readonly error?: string;
	readonly onBlurFn?: () => void;
	readonly onChangeFn: (lineUid: string) => void;
}

/** Selects from this owner's current draft, including definitions that have not been saved yet. */
export const LineReferenceControl = ({
	value,
	lines,
	error,
	onBlurFn,
	onChangeFn,
}: LineReferenceControlProps) => {
	const project = useStudioProject();
	const {
		selfItem: ownerItem,
		definitions: { conditions, ruleSets },
	} = useLineAuthoring();
	const options = useMemo(
		() =>
			lines.map((line, index) => ({
				id: line.uid,
				label: line.title || `Line ${index + 1}`,
				terms: [
					line.uid,
					line.title,
				],
				descriptionTerms: [
					line.description ?? "",
				],
				relatedTerms: readCapabilityRelatedTermsFn(line, project.config, {
					conditions,
					ruleSets,
				}),
			})),
		[
			lines,
			project.config,
			conditions,
			ruleSets,
		],
	);
	return (
		<StudioSearchCombobox
			label="Line"
			clearLabel="Clear"
			value={value}
			error={error}
			options={options}
			displaySelectedLabel
			required
			emptyLabel="No available Lines"
			emptyIcon={Workflow}
			emptyDescription="Each Line can be added here once. Create another in the Lines section, then return here to choose it."
			emptyAction={
				<ItemFormSectionLink
					itemUid={ownerItem?.uid}
					sectionId="lines"
				>
					Open Lines
				</ItemFormSectionLink>
			}
			placeholder="Choose a Line…"
			renderPreviewFn={() => null}
			renderOptionContentFn={(option) => {
				const line = lines.find(({ uid }) => uid === option.id);
				return line === undefined || ownerItem === undefined ? (
					option.label
				) : (
					<ProductionLineOption
						ownerItem={ownerItem}
						line={line}
						label={option.label}
						items={project.config.itemById}
					/>
				);
			}}
			onBlurFn={onBlurFn}
			onChangeFn={onChangeFn}
		/>
	);
};

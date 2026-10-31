import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useMemo } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

interface LineReferenceControlProps {
	readonly value: string;
	readonly lines: readonly ProductionDraft.Line[];
	readonly error?: string;
	readonly onBlurFn?: () => void;
	readonly onChangeFn: (lineUid: string) => void;
}

/** Selects from this Item's current draft, including definitions that have not been saved yet. */
export const LineReferenceControl = ({
	value,
	lines,
	error,
	onBlurFn,
	onChangeFn,
}: LineReferenceControlProps) => {
	const project = useStudioProject();
	const { form } = useFormSession();
	const conditions = useStore(form.store, ({ values }) => values.conditions);
	const ruleSets = useStore(form.store, ({ values }) => values.ruleSets);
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
			emptyLabel="No local Lines found."
			placeholder="Choose a Line…"
			renderPreviewFn={() => null}
			renderOptionContentFn={(option) => {
				const line = lines.find(({ uid }) => uid === option.id);
				return line === undefined ? (
					option.label
				) : (
					<ProductionLineOption
						logic={{
							conditions,
							ruleSets,
						}}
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

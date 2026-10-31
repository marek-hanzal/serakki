import { Sparkles } from "lucide-react";
import { useMemo } from "react";
import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

interface ProductionInfluencesControlProps {
	readonly value: ProductionSchema.Type["influences"];
	readonly error?: string;
	readonly onChangeFn: (value: ProductionSchema.Type["influences"]) => void;
}

/** Edits one Production's bindings; Influence settings remain in this Item’s Influences tab. */
export const ProductionInfluencesControl = ({
	value,
	error,
	onChangeFn,
}: ProductionInfluencesControlProps) => {
	const { form } = useFormSession();
	const influences = useStore(form.store, ({ values }) => values.influences);
	const conditions = useStore(form.store, ({ values }) => values.conditions);
	const references = value ?? [];
	const validationIssues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	const options = useMemo(
		() =>
			influences.map((influence) => ({
				id: influence.uid,
				label: influence.title,
				meta:
					influence.modifier === undefined
						? "No change configured."
						: readInfluenceChangeLabelFn(influence.modifier),
				terms: [
					influence.title,
					influence.uid,
				],
			})),
		[
			influences,
		],
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<string>) => {
		const next = editStudioCollectionFn(references, edit);
		onChangeFn(next.length === 0 ? undefined : next);
	};
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="ProductionInfluencesControl"
		>
			<StudioCollectionSelector
				dataUi="StudioProductionInfluencesCollection"
				label="Influences"
				error={error}
				focusRequest={focusRequest}
				count={references.length}
				itemLabelFn={(index) => {
					const title = influences.find(({ uid }) => uid === references[index])?.title;
					return `Influence ${index + 1} — ${title ?? "Choose an Influence"}`;
				}}
				itemSearchTermsFn={(index) => [
					references[index] ?? "",
				]}
				onAddFn={() =>
					onEditFn({
						type: "append",
						value: "",
					})
				}
				onRemoveFn={(index) =>
					onEditFn({
						type: "remove",
						index,
					})
				}
			>
				{(index) => {
					const reference = references[index] ?? "";
					const influence = influences.find(({ uid }) => uid === reference);
					const condition = conditions.find(({ uid }) => uid === influence?.conditionUid);
					return (
						<div className="grid min-w-0 gap-4">
							<StudioSearchCombobox
								label="Influence"
								clearLabel="Clear"
								value={reference}
								options={options.filter(
									({ id }) => id === reference || !references.includes(id),
								)}
								displaySelectedLabel
								required
								emptyLabel="No available Influences found."
								placeholder="Choose an Influence…"
								renderPreviewFn={() => (
									<Sparkles className="size-4 shrink-0 text-accent" />
								)}
								error={readStudioFormValidationErrorFn(validationIssues, index)}
								onChangeFn={(influenceUid) =>
									onEditFn({
										type: "replace",
										index,
										value: influenceUid,
									})
								}
							/>
							{influence === undefined ? null : (
								<FactList>
									<Fact
										label="Condition"
										value={condition?.title ?? "Condition not found."}
									/>
									<Fact
										label="Change"
										value={
											influence.modifier === undefined
												? "No change configured."
												: readInfluenceChangeLabelFn(influence.modifier)
										}
									/>
								</FactList>
							)}
						</div>
					);
				}}
			</StudioCollectionSelector>
		</div>
	);
};

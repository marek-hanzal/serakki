import { Sparkles } from "lucide-react";
import { useMemo } from "react";
import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { match, P } from "ts-pattern";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { ItemFormSectionLink } from "~/item-authoring/ui/ItemFormSectionLink";

interface InfluenceBindingsControlProps {
	readonly value?: readonly IdSchema.Type[];
	readonly consumer:
		| {
				readonly type: "duration";
		  }
		| {
				readonly type: "counter";
				readonly min?: number;
				readonly max?: number;
		  };
	readonly error?: string;
	readonly onChangeFn: (value: IdSchema.Type[] | undefined) => void;
}

/** Both duration and Counter consumers select compatible changes from the same Item draft. */
export const InfluenceBindingsControl = ({
	value,
	consumer,
	error,
	onChangeFn,
}: InfluenceBindingsControlProps) => {
	const { form } = useFormSession();
	const influences = useStore(form.store, ({ values }) => values.influences);
	const conditions = useStore(form.store, ({ values }) => values.conditions);
	const itemUid = useStore(form.store, ({ values }) => values.uid);
	const references = value ?? [];
	const validationIssues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	const options = useMemo(
		() =>
			influences
				.filter(
					(influence) =>
						references.includes(influence.uid) ||
						match({
							consumer,
							modifier: influence.modifier,
						})
							.with(
								{
									consumer: {
										type: "duration",
									},
									modifier: {
										type: P.union("duration-multiplier", "duration-adjustment"),
									},
								},
								() => true,
							)
							.with(
								{
									consumer: {
										type: "counter",
									},
									modifier: {
										type: P.union("counter-multiplier", "counter-adjustment"),
									},
								},
								({ consumer, modifier }) => consumer[modifier.bound] !== undefined,
							)
							.otherwise(() => false),
				)
				.map((influence) => ({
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
			consumer,
			value,
		],
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<string>) => {
		const next = editStudioCollectionFn(references, edit);
		onChangeFn(next.length === 0 ? undefined : next);
	};
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="InfluenceBindingsControl"
		>
			<StudioCollectionSelector
				dataUi="StudioInfluenceBindingsCollection"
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
				onMoveFn={(from, to) =>
					onEditFn({
						type: "move",
						from,
						to,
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
								emptyIcon={Sparkles}
								emptyDescription={
									consumer.type === "duration"
										? "Add a duration Influence in Logic → Influences. Each Influence can be added here once."
										: "Add an Influence for a configured Counter bound in Logic → Influences. Each Influence can be added here once."
								}
								emptyAction={
									<ItemFormSectionLink
										itemUid={itemUid}
										sectionId="influences"
									>
										Open Influences
									</ItemFormSectionLink>
								}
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

import type { z } from "zod";
import { Box, ListOrdered, Search } from "lucide-react";
import { match } from "ts-pattern";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import { StudioItemReferenceControl } from "~studio/authoring-form/ui/StudioItemReferenceControl";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { QueryDistanceControl } from "~studio/production-authoring/ui/QueryDistanceControl";
import { useLineAuthoringItems } from "~studio/production-authoring/ui/useLineAuthoringItems";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { Markdown } from "~/primitive/ui/Markdown";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";

/** Exact Production recipe authoring; Self follows the actual Item subject. */
export const OrderOutcomeFields = ({
	value,
	onChangeFn,
}: {
	readonly value: z.infer<typeof OrderOutcomeSchema>;
	readonly onChangeFn: (outcome: z.infer<typeof OrderOutcomeSchema>) => void;
}) => {
	const { items, selfItem, selfSubjects } = useLineAuthoringItems();
	const issues = useFormValidationIssues(value);
	const selfProductions = (selfSubjects[0]?.production?.lines ?? []).filter((production) =>
		selfSubjects.every((subject) =>
			subject.production?.lines.some(({ uid }) => uid === production.uid),
		),
	);
	const targetItem = match(value.target)
		.with(
			{
				type: "self",
			},
			() => selfSubjects[0],
		)
		.with(
			{
				type: "query",
			},
			({ itemUid }) => items.find(({ uid }) => uid === itemUid),
		)
		.exhaustive();
	const productions =
		value.target.type === "self" ? selfProductions : (targetItem?.production?.lines ?? []);
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="OrderOutcomeFields"
		>
			<StudioChoiceControl
				label="Target"
				value={value.target.type}
				error={readStudioFormValidationErrorFn(issues, "target")}
				description="Self is the exact runtime subject, including the Dragged or Target Item of an Apply/Receive branch. Selected Item searches from the action's physical origin."
				options={[
					...(selfItem === undefined
						? []
						: [
								{
									value: "self" as const,
									label: "Self",
									icon: Box,
									disabled: selfProductions.length === 0,
									description:
										selfProductions.length === 0
											? "The actual Self definitions do not share a Production that can be started. Use Selected Item or change this Line's consumers."
											: "Start a Production on the Item running this action.",
								},
							]),
					{
						value: "query",
						label: "Selected Item",
						icon: Search,
						description: "Find a matching idle Item and start one of its Productions.",
					},
				]}
				onChangeFn={(type) =>
					onChangeFn({
						...value,
						productionUid: 0,
						target:
							type === "self"
								? {
										type: "self",
									}
								: {
										type: "query",
										itemUid: 0,
										distance: "any",
									},
					})
				}
			/>
			{match(value.target)
				.with(
					{
						type: "self",
					},
					() => (
						<Markdown>
							{selfProductions.length === 0
								? "The actual Self definitions do not share a Production that can be started. Choose Selected Item or change the Line's consumers."
								: `Self uses ${selfSubjects.map(({ title }) => title).join(", ")}.`}
						</Markdown>
					),
				)
				.with(
					{
						type: "query",
					},
					(target) => (
						<div className="grid grid-cols-2 items-start gap-4">
							<StudioItemReferenceControl
								label="Item"
								clearLabel="Clear"
								value={target.itemUid}
								error={readStudioFormValidationErrorFn(issues, "target", "itemUid")}
								emptyDescription="Create a recipe in the Item’s Behavior → Production section, then return here to choose that Item."
								includeItemFn={(item) => {
									const current = item.uid === selfItem?.uid ? selfItem : item;
									return (current.production?.lines.length ?? 0) > 0;
								}}
								onChangeFn={(itemUid) =>
									onChangeFn({
										...value,
										productionUid: 0,
										target: {
											...target,
											itemUid,
										},
									})
								}
							/>
							<QueryDistanceControl
								value={target.distance}
								error={readStudioFormValidationErrorFn(
									issues,
									"target",
									"distance",
								)}
								onChangeFn={(distance) =>
									onChangeFn({
										...value,
										target: {
											...target,
											distance,
										},
									})
								}
							/>
						</div>
					),
				)
				.exhaustive()}
			<StudioSearchCombobox
				onClearFn={() =>
					onChangeFn({
						...value,
						productionUid: 0,
					})
				}
				label="Production Line"
				clearLabel="Clear"
				value={value.productionUid}
				error={readStudioFormValidationErrorFn(issues, "productionUid")}
				description={match(value.target)
					.with(
						{
							type: "self",
						},
						() =>
							"Choose one timed Line from the target's Production. Renaming the Line keeps this reference. Only exact Productions available on every possible Self definition are listed.",
					)
					.otherwise(
						() =>
							"Choose one timed Line from the target's Production. Renaming the Line keeps this reference.",
					)}
				options={productions.map((production) => ({
					id: production.uid,
					label: `${production.title || production.uid} · ${formatDurationFn(production.runtimeMs)}`,
					meta: `${production.uid} · ${production.ui === "simple" ? "Simple" : "Detailed"}`,
					terms: [
						production.uid,
						production.title,
					],
				}))}
				displaySelectedLabel
				required
				placeholder="Choose a Production Line…"
				emptyLabel="No Production Lines on this target."
				emptyIcon={ListOrdered}
				emptyDescription="Choose an Item with Production Lines, or add a Line under Behavior → Production."
				renderPreviewFn={() => <ListOrdered className="size-4 shrink-0 text-accent" />}
				onChangeFn={(productionUid) =>
					onChangeFn({
						...value,
						productionUid,
					})
				}
			/>
			{value.productionUid === 0 ? null : (
				<p className="text-xs text-muted">Production UID: {value.productionUid}</p>
			)}
		</div>
	);
};

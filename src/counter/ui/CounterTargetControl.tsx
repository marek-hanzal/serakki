import { Gauge } from "lucide-react";
import type { ReactNode } from "react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { CounterTargetSchema } from "~/counter/schema/CounterTargetSchema";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

export namespace CounterTargetControl {
	export interface Value {
		readonly target: CounterTargetSchema.Type;
		readonly counterUid: string;
	}
}

/** Selects an exact local Counter definition; its owner comes from the editable Item or query. */
export const CounterTargetControl = ({
	ownerItem,
	target,
	counterUid,
	description = "This Item means the exact Item running the action. Selected Items uses the ordinary search area: a Rule accepts any matching instance, while an outcome changes every matching instance.",
	showTargetChoice = true,
	validationIssues = [],
	onChangeFn,
}: CounterTargetControl.Value & {
	readonly ownerItem: Pick<ItemSchema.Type, "uid" | "counters">;
	readonly description?: ReactNode;
	readonly showTargetChoice?: boolean;
	readonly validationIssues?: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: CounterTargetControl.Value) => void;
}) => {
	const project = useStudioProject();
	const itemUid = match(target)
		.with(
			{
				type: "self",
			},
			() => ownerItem.uid,
		)
		.with(
			{
				type: "query",
			},
			({ query }) => query.selector.itemUid,
		)
		.exhaustive();
	const item = itemUid === ownerItem.uid ? ownerItem : project.config.itemById.get(itemUid);
	const counters = item?.counters ?? [];
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="CounterTargetControl"
		>
			{showTargetChoice ? (
				<StudioChoiceControl
					label="Whose Counter?"
					description={description}
					value={target.type}
					error={readStudioFormValidationErrorFn(validationIssues, "target")}
					options={[
						{
							value: "self",
							label: "This Item",
						},
						{
							value: "query",
							label: "Selected Items",
						},
					]}
					onChangeFn={(type) =>
						onChangeFn({
							target:
								type === "self"
									? {
											type: "self",
										}
									: {
											type: "query",
											query: {
												selector: {
													type: "item",
													itemUid: "",
												},
												distance: "any",
											},
										},
							counterUid: "",
						})
					}
				/>
			) : null}
			{match(target)
				.with(
					{
						type: "self",
					},
					() => null,
				)
				.with(
					{
						type: "query",
					},
					(current) => (
						<div className="grid grid-cols-2 items-start gap-4">
							<StudioItemReferenceControl
								label="Item"
								clearLabel="Clear"
								value={current.query.selector.itemUid}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"target",
									"query",
									"selector",
									"itemUid",
								)}
								onChangeFn={(selectedItemUid) =>
									onChangeFn({
										target: {
											...current,
											query: {
												...current.query,
												selector: {
													type: "item",
													itemUid: selectedItemUid,
												},
											},
										},
										counterUid: "",
									})
								}
							/>
							<QueryDistanceControl
								value={current.query}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"target",
									"query",
									"distance",
								)}
								onChangeFn={(query) =>
									onChangeFn({
										target: {
											...current,
											query: {
												...current.query,
												distance: query.distance,
											},
										},
										counterUid,
									})
								}
							/>
						</div>
					),
				)
				.exhaustive()}
			<StudioSearchCombobox
				label="Counter"
				clearLabel="Clear"
				description="Choose a Counter defined on the selected Item. Renaming it keeps this reference."
				value={counterUid}
				error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
				options={counters.map((counter) => ({
					id: counter.uid,
					label: counter.title || counter.name || "Unnamed Counter",
					terms: [
						counter.uid,
						counter.name,
						counter.title,
					],
				}))}
				displaySelectedLabel
				required
				placeholder="Choose a Counter…"
				emptyLabel="No Counters found on this Item."
				renderPreviewFn={() => <Gauge className="size-4 shrink-0 text-accent" />}
				onChangeFn={(uid) =>
					onChangeFn({
						target,
						counterUid: uid,
					})
				}
			/>
		</div>
	);
};

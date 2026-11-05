import { ListOrdered } from "lucide-react";
import { match } from "ts-pattern";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { useLineAuthoringItems } from "~/production-authoring/ui/useLineAuthoringItems";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { Markdown } from "~/ui/ui/Markdown";
import { OrderHelp } from "~/production-authoring/ui/OrderHelp";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";

/** Item and Space Lines share exact Production-use authoring; Self follows the actual consumer. */
export const OrderOutcomeFields = ({
	value,
	onChangeFn,
}: {
	readonly value: OrderOutcomeSchema.Type;
	readonly onChangeFn: (outcome: OrderOutcomeSchema.Type) => void;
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
			({ query }) => items.find(({ uid }) => uid === query.selector.itemUid),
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
									disabled: selfProductions.length === 0,
									description:
										selfProductions.length === 0
											? "The actual Self definitions do not share an enqueuable Production. Use Selected Item or change this Line's consumers."
											: undefined,
								},
							]),
					{
						value: "query",
						label: "Selected Item",
					},
				]}
				onChangeFn={(type) =>
					onChangeFn({
						...value,
						productionUid: "",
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
								? "The actual Self definitions do not share an enqueuable Production. Choose Selected Item or change the Line's consumers."
								: `Self uses ${selfSubjects.map(({ title }) => title).join(", ")}. Only exact Productions available on every possible Self definition are listed.`}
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
								value={target.query.selector.itemUid}
								error={readStudioFormValidationErrorFn(
									issues,
									"target",
									"query",
									"selector",
									"itemUid",
								)}
								emptyDescription="Create a recipe in the Item’s Behavior → Production section, then return here to choose that Item."
								includeItemFn={(item) => {
									const current = item.uid === selfItem?.uid ? selfItem : item;
									return (current.production?.lines.length ?? 0) > 0;
								}}
								onChangeFn={(itemUid) =>
									onChangeFn({
										...value,
										productionUid: "",
										target: {
											...target,
											query: {
												...target.query,
												selector: {
													type: "item",
													itemUid,
												},
											},
										},
									})
								}
							/>
							<QueryDistanceControl
								value={target.query}
								error={readStudioFormValidationErrorFn(
									issues,
									"target",
									"query",
									"distance",
								)}
								onChangeFn={({ distance }) =>
									onChangeFn({
										...value,
										target: {
											...target,
											query: {
												...target.query,
												distance,
											},
										},
									})
								}
							/>
						</div>
					),
				)
				.exhaustive()}
			<StudioSearchCombobox
				label="Production"
				clearLabel="Clear"
				value={value.productionUid}
				error={readStudioFormValidationErrorFn(issues, "productionUid")}
				description="Choose one exact Production. Its recipe and duration belong to that Production. Renaming it keeps this reference."
				options={productions.map((production) => {
					const line = production.line;
					return {
						id: production.uid,
						label: `${line.title || production.uid} · ${formatDurationFn(production.runtimeMs)}`,
						meta: `${production.uid} · ${production.ui}${production.default ? " · Default" : ""}`,
						terms: [
							production.uid,
							line.uid,
							line.title,
						],
					};
				})}
				displaySelectedLabel
				required
				placeholder="Choose a Production…"
				emptyLabel="No Productions on this target."
				emptyIcon={ListOrdered}
				emptyDescription="Choose an Item with Production, or add one in that Item’s Behavior → Production section."
				renderPreviewFn={() => <ListOrdered className="size-4 shrink-0 text-accent" />}
				onChangeFn={(productionUid) =>
					onChangeFn({
						...value,
						productionUid,
					})
				}
			/>
			{value.productionUid === "" ? null : (
				<p className="text-xs text-muted">Production UID: {value.productionUid}</p>
			)}
			<OrderHelp />
		</div>
	);
};

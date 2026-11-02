import { ListOrdered } from "lucide-react";
import { match } from "ts-pattern";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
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
	const project = useStudioProject();
	const { selfItem, lineUid } = useLineAuthoring();
	const issues = useFormValidationIssues(value);
	const definitions = [
		...project.config.itemById.values(),
	]
		.filter(({ uid }) => uid !== selfItem?.uid)
		.map((item) => {
			const groups = selfItem?.groupMembershipChanges?.[item.uid];
			return groups === undefined
				? item
				: {
						...item,
						groups: [
							...groups,
						],
					};
		});
	const items =
		selfItem === undefined
			? definitions
			: [
					...definitions,
					selfItem,
				];
	const selfSubjects =
		selfItem === undefined || lineUid === undefined
			? []
			: readItemLineSubjectsFn({
					item: selfItem,
					lineUid,
					items,
				});
	const selfProductions = (selfSubjects[0]?.production?.lines ?? []).filter((production) =>
		selfSubjects.every((subject) =>
			subject.production?.lines.some(
				({ uid, lineUid }) =>
					uid === production.uid && subject.lines?.some((line) => line.uid === lineUid),
			),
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
		value.target.type === "self"
			? selfProductions
			: (targetItem?.production?.lines ?? []).filter(({ lineUid }) =>
					targetItem?.lines?.some(({ uid }) => uid === lineUid),
				);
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
								includeItemFn={(item) => {
									const current = item.uid === selfItem?.uid ? selfItem : item;
									return (
										current.production?.lines.some(({ lineUid }) =>
											current.lines?.some(({ uid }) => uid === lineUid),
										) ?? false
									);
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
				description="Choose one exact Production use. Several uses of the same Line keep separate durations and identities. Renaming the Line keeps this reference."
				options={productions.map((production) => {
					const line = targetItem?.lines?.find(({ uid }) => uid === production.lineUid);
					return {
						id: production.uid,
						label: `${line?.title || production.lineUid} · ${formatDurationFn(production.runtimeMs)}`,
						meta: `${production.uid} · ${production.ui}${production.default ? " · Default" : ""}`,
						terms: [
							production.uid,
							production.lineUid,
							line?.title ?? "",
						],
					};
				})}
				displaySelectedLabel
				required
				placeholder="Choose a Production…"
				emptyLabel="No bound Productions on this target."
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

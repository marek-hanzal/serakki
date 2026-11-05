import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import type { AtmosphereOutcomeSchema } from "~/outcome/schema/AtmosphereOutcomeSchema";
import { AtmosphereSelector } from "~/atmosphere-authoring/ui/AtmosphereSelector";
import { Markdown } from "~/ui/ui/Markdown";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import { CounterTargetControl } from "~/counter/ui/CounterTargetControl";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { match, P } from "ts-pattern";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { SpaceDestinationControl } from "~/authoring-form/ui/SpaceDestinationControl";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ReplaceOutcomeSchema } from "~/outcome/schema/ReplaceOutcomeSchema";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { SpaceOutcomeSchema } from "~/outcome/schema/SpaceOutcomeSchema";
import type { SpaceResetOutcomeSchema } from "~/outcome/schema/SpaceResetOutcomeSchema";
import { MoveOutcomeFields } from "~/production-authoring/ui/MoveOutcomeFields";
import type { PlaylistOutcomeSchema } from "~/outcome/schema/PlaylistOutcomeSchema";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import {
	Backpack,
	Box,
	History,
	ListMusic,
	Map as MapIcon,
	MapPin,
	Minus,
	Move,
	Plus,
} from "lucide-react";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { QuantityControl } from "~/production-authoring/ui/QuantityControl";
import { OutcomeConditionsControl } from "~/production-authoring/ui/OutcomeConditionsControl";
import { SpaceSelector } from "~/space-authoring/ui/SpaceSelector";

import { OrderOutcomeFields } from "~/production-authoring/ui/OrderOutcomeFields";

interface OutcomeFieldProps<Value extends OutcomeSchema.Type> {
	readonly onChangeFn: (outcome: OutcomeSchema.Type) => void;
	readonly value: Value;
}

const OutcomeTargetSpaceControl = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<SpaceResetOutcomeSchema.Type> & {
	readonly description: unknown;
}) => {
	const project = useStudioProject();
	return (
		<StudioSearchCombobox
			label="Target Space"
			emptyLabel="No matching Spaces"
			value={value.targetSpaceUid ?? ""}
			options={[
				{
					id: "",
					label: "Action origin",
					terms: [],
				},
				...project.config.spaces.map(({ uid, title }) => ({
					id: uid,
					label: title,
					terms: [
						uid,
						title,
					],
				})),
			]}
			renderPreviewFn={() => null}
			onChangeFn={(uid) => {
				if (uid === "") {
					const { targetSpaceUid: _, ...next } = value;
					onChangeFn(next);
				} else
					onChangeFn({
						...value,
						targetSpaceUid: uid,
					});
			}}
		/>
	);
};

const coerceSelfDropDestinationFn = (destination: ItemOutcomeSchema.Type["destination"]) =>
	match(destination)
		.returnType<
			Extract<
				ItemOutcomeSchema.Type,
				{
					subject: "self";
				}
			>["destination"]
		>()
		.with(
			{
				type: "inventory",
			},
			(destination) => ({
				...destination,
				owner: "interaction-target",
			}),
		)
		.otherwise((destination) => destination);

const DropTargetFields = ({
	target,
	issues,
	onChangeFn,
}: {
	readonly target: DropTargetSchema.Type;
	readonly issues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (target: DropTargetSchema.Type) => void;
}) => {
	const project = useStudioProject();
	const selector = target.type === "query" ? target.query.selector : target.selector;
	const selectorPath =
		target.type === "query"
			? [
					"target",
					"query",
					"selector",
				]
			: [
					"target",
					"selector",
				];
	return (
		<>
			{target.type === "space" ? (
				<SpaceSelector
					spaces={project.config.spaces}
					value={target.spaceUid}
					error={readStudioFormValidationErrorFn(issues, "target", "spaceUid")}
					onChangeFn={(spaceUid) =>
						onChangeFn({
							...target,
							spaceUid,
						})
					}
				/>
			) : null}
			<SelectorControl
				label="Target"
				value={selector}
				error={readStudioFormValidationErrorFn(
					issues,
					...selectorPath,
					selector.type === "item" ? "itemUid" : "group",
				)}
				onChangeFn={(selector) =>
					onChangeFn(
						target.type === "query"
							? {
									...target,
									query: {
										...target.query,
										selector,
									},
								}
							: {
									...target,
									selector,
								},
					)
				}
			/>
			{target.type === "query" ? (
				<QueryDistanceControl
					value={target.query}
					error={readStudioFormValidationErrorFn(issues, "target", "query", "distance")}
					onChangeFn={({ distance }) =>
						onChangeFn({
							...target,
							query: {
								...target.query,
								distance,
							},
						})
					}
				/>
			) : null}
			<Markdown>
				{target.type === "query"
					? "Capture the nearest matching Board Item from the action's actual origin, with stable ties. The placement anchor does not change this search."
					: "Capture one matching Board Item in this global Space, ordered by Y, X and identity. First use initializes a missing Space in the same transaction before selection. There is no relative distance or invented origin."}
			</Markdown>
			<Markdown>
				{
					"The complete quantity must fit before only its first new Item attempts ordinary Apply/Receive interaction with this exact target. No rule leaves an ordinary spawn. Missing, moved or changed targets and rejected interactions roll back the complete attempt. Siblings do not retry. See Lines help for details."
				}
			</Markdown>
		</>
	);
};

const ItemOutcomeFields = ({ onChangeFn, value }: OutcomeFieldProps<ItemOutcomeSchema.Type>) => {
	const project = useStudioProject();
	const { selfItem } = useLineAuthoring();
	const issues = useFormValidationIssues(value);
	const common = {
		type: value.type,
		placement: value.placement,
		destination: value.destination,
	};
	const destination = value.destination;
	const kind = match(destination)
		.with(undefined, () => "origin" as const)
		.with("previous", () => "previous" as const)
		.otherwise(({ type }) => type);
	const changeDestinationFn = (next: ItemOutcomeSchema.Type["destination"]) => {
		onChangeFn(
			match(value)
				.returnType<ItemOutcomeSchema.Type>()
				.with(
					{
						subject: "self",
					},
					() => ({
						...common,
						subject: "self",
						destination: coerceSelfDropDestinationFn(next),
					}),
				)
				.with(
					{
						subject: "item",
					},
					({ itemUid, quantity, position }) => {
						const spawn = {
							...common,
							subject: "item" as const,
							itemUid,
							quantity,
							destination: next,
						};
						return match({
							next,
							position,
							placement: value.placement,
						})
							.returnType<ItemOutcomeSchema.Type>()
							.with(
								{
									next: {
										type: "space",
									},
									position: P.nonNullable,
									placement: "drop",
								},
								({ next, position }) => ({
									...spawn,
									placement: "drop",
									destination: next,
									position,
								}),
							)
							.otherwise(() => spawn);
					},
				)
				.exhaustive(),
		);
	};
	const positioned = match(value)
		.with(
			{
				subject: "item",
				placement: "drop",
				destination: {
					type: "space",
				},
			},
			(value) => value,
		)
		.otherwise(() => undefined);
	const changePositionFn = (axis: "x" | "y", coordinate: number) => {
		if (positioned === undefined) return;
		const position = {
			x: positioned.position?.x ?? Number.NaN,
			y: positioned.position?.y ?? Number.NaN,
			[axis]: coordinate,
		};
		if (Number.isNaN(position.x) && Number.isNaN(position.y)) {
			const { position: _, ...next } = positioned;
			onChangeFn(next);
		} else
			onChangeFn({
				...positioned,
				placement: "drop",
				destination: positioned.destination,
				position,
			});
	};
	return (
		<>
			<StudioChoiceControl
				label="Place"
				value={value.subject}
				options={[
					{
						value: "item",
						label: "Item",
						icon: Box,
						description: "Create the selected Item definition in this quantity.",
					},
					...(selfItem === undefined
						? []
						: [
								{
									value: "self" as const,
									label: "Self",
									icon: Move,
									description:
										"Relocate exactly this existing identity, preserving its state.",
								},
							]),
				]}
				onChangeFn={(subject) =>
					onChangeFn(
						match(subject)
							.returnType<ItemOutcomeSchema.Type>()
							.with("self", (subject) => ({
								...common,
								subject,
								destination: coerceSelfDropDestinationFn(common.destination),
							}))
							.with("item", (subject) => ({
								...common,
								subject,
								itemUid: "",
								quantity: {
									min: 1,
									max: 1,
								},
							}))
							.exhaustive(),
					)
				}
			/>
			{match(value)
				.with(
					{
						subject: "self",
					},
					() => null,
				)
				.with(
					{
						subject: "item",
					},
					(outcome) => (
						<>
							<StudioItemReferenceControl
								label="Item"
								value={outcome.itemUid}
								error={readStudioFormValidationErrorFn(issues, "itemUid")}
								onChangeFn={(itemUid) =>
									onChangeFn({
										...outcome,
										itemUid,
									})
								}
							/>
							<QuantityControl
								value={outcome.quantity}
								minimumError={readStudioFormValidationErrorFn(
									issues,
									"quantity",
									"min",
								)}
								maximumError={readStudioFormValidationErrorFn(
									issues,
									"quantity",
									"max",
								)}
								onChangeFn={(quantity) =>
									onChangeFn({
										...outcome,
										quantity,
									})
								}
							/>
						</>
					),
				)
				.exhaustive()}
			{match(value)
				.with(
					{
						subject: "item",
						placement: "drop",
					},
					(outcome) => {
						const {
							target: _target,
							position: _position,
							destination: _destination,
							...spawn
						} = outcome;
						return (
							<StudioChoiceControl
								label="Target"
								value={
									outcome.target?.type ??
									(outcome.position === undefined ? "none" : "position")
								}
								error={readStudioFormValidationErrorFn(issues, "target")}
								options={[
									{
										value: "none",
										label: "None",
										description:
											"Ordinary placement at the selected destination.",
									},
									{
										value: "position",
										label: "Position",
										description: "Address coordinates in a global Space.",
									},
									{
										value: "query",
										label: "Query",
										description:
											"Address one matching Board Item from the action origin.",
									},
									{
										value: "space",
										label: "Space",
										description:
											"Address one matching Board Item in an explicit global Space.",
									},
								]}
								onChangeFn={(type) =>
									onChangeFn(
										match(type)
											.returnType<ItemOutcomeSchema.Type>()
											.with("none", () => ({
												...spawn,
												destination: outcome.destination,
											}))
											.with("position", () => ({
												...spawn,
												destination: {
													type: "space",
													spaceUid: "",
												},
												position: {
													x: 0,
													y: 0,
												},
											}))
											.with("query", () => ({
												...spawn,
												target: {
													type: "query",
													query: {
														selector: {
															type: "item",
															itemUid: "",
														},
														distance: "any",
													},
												},
											}))
											.with("space", () => ({
												...spawn,
												target: {
													type: "space",
													spaceUid: "",
													selector: {
														type: "item",
														itemUid: "",
													},
												},
											}))
											.exhaustive(),
									)
								}
							/>
						);
					},
				)
				.otherwise(() => null)}
			{value.target === undefined ? (
				<>
					<StudioChoiceControl
						label="Destination"
						value={kind}
						options={[
							{
								value: "origin",
								label: "Placement anchor",
								icon: MapPin,
								description: "Use the action's origin or interaction target.",
							},
							{
								value: "space",
								label: "Global Space",
								icon: MapIcon,
								description: "Place in the selected global Space.",
							},
							...(selfItem === undefined
								? []
								: [
										{
											value: "inventory" as const,
											label: "Inventory",
											icon: Backpack,
											description:
												"Place inside the selected owner's Inventory.",
										},
									]),
							{
								value: "previous",
								label: "Previous Space",
								icon: History,
								description: "Place in the last Space left.",
							},
						]}
						onChangeFn={(selected) =>
							changeDestinationFn(
								match(selected)
									.returnType<ItemOutcomeSchema.Type["destination"]>()
									.with("origin", () => undefined)
									.with("previous", () => "previous")
									.with("space", () => ({
										type: "space",
										spaceUid: "",
									}))
									.with("inventory", () => ({
										type: "inventory",
										owner: "self",
										spaceUid: "",
									}))
									.exhaustive(),
							)
						}
					/>
					{match(destination)
						.with(
							{
								type: P.union("space", "inventory"),
							},
							(destination) => (
								<SpaceSelector
									spaces={project.config.spaces}
									value={destination.spaceUid}
									error={readStudioFormValidationErrorFn(
										issues,
										"destination",
										"spaceUid",
									)}
									onChangeFn={(spaceUid) =>
										changeDestinationFn({
											...destination,
											spaceUid,
										})
									}
								/>
							),
						)
						.otherwise(() => null)}
					{match(destination)
						.with(
							{
								type: "inventory",
							},
							(destination) => (
								<StudioChoiceControl
									label="Inventory owner"
									value={destination.owner}
									options={[
										...(value.subject === "self"
											? []
											: [
													{
														value: "self" as const,
														label: "Self",
													},
												]),
										{
											value: "interaction-target",
											label: "Target Item",
											description:
												"Requires an Apply/Receive Line use. The captured target owns this exact room.",
										},
									]}
									onChangeFn={(owner) =>
										changeDestinationFn({
											...destination,
											owner,
										})
									}
								/>
							),
						)
						.otherwise(() => null)}
				</>
			) : (
				<DropTargetFields
					target={value.target}
					issues={issues}
					onChangeFn={(target) => {
						if (value.subject !== "item") return;
						const { destination: _destination, position: _position, ...spawn } = value;
						onChangeFn({
							...spawn,
							placement: "drop",
							target,
						});
					}}
				/>
			)}
			{positioned === undefined ? null : (
				<div
					className="grid grid-cols-2 gap-4"
					data-ui="OutcomeDropOriginFields"
				>
					{(
						[
							"x",
							"y",
						] as const
					).map((axis) => (
						<StudioNumberControl
							key={axis}
							label={`Drop origin ${axis.toUpperCase()}`}
							required={positioned.position !== undefined}
							min={0}
							value={positioned.position?.[axis] ?? Number.NaN}
							clearLabel="Clear"
							error={readStudioFormValidationErrorFn(issues, "position", axis)}
							onChangeFn={(coordinate) => changePositionFn(axis, coordinate)}
						/>
					))}
				</div>
			)}
		</>
	);
};

const ReplaceOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<ReplaceOutcomeSchema.Type>) => {
	const validationIssues = useFormValidationIssues(value);
	return (
		<StudioItemReferenceControl
			label="Item"
			description="Remove Self and create a fresh Item in this exact cell. Work and Inventory rooms use ordinary removal cleanup; unused material still needs space. Later Self operations keep the retired original ID and do nothing."
			error={readStudioFormValidationErrorFn(validationIssues, "itemUid")}
			value={value.itemUid}
			onChangeFn={(itemUid) =>
				onChangeFn({
					...value,
					itemUid,
				})
			}
		/>
	);
};

const CounterOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<CounterOutcomeSchema.Type>) => {
	const { selfItem: ownerItem } = useLineAuthoring();
	const validationIssues = useFormValidationIssues(value);
	return (
		<>
			<CounterTargetControl
				ownerItem={ownerItem}
				target={value.target}
				counterUid={value.counterUid}
				validationIssues={validationIssues}
				onChangeFn={(selected) =>
					onChangeFn({
						...value,
						...selected,
					})
				}
			/>
			<div className="grid grid-cols-2 items-start gap-4">
				<StudioChoiceControl
					label="Change"
					value={value.operation}
					error={readStudioFormValidationErrorFn(validationIssues, "operation")}
					options={[
						{
							value: "add",
							label: "Add",
							icon: Plus,
							description: "Increase the Counter by this amount.",
						},
						{
							value: "subtract",
							label: "Subtract",
							icon: Minus,
							description: "Decrease the Counter by this amount.",
						},
					]}
					onChangeFn={(operation) =>
						onChangeFn({
							...value,
							operation,
						})
					}
				/>
				<StudioNumberControl
					label="Amount"
					value={value.amount}
					clearLabel="Clear"
					min={0}
					max={1_000_000}
					step={0.01}
					description="Add or subtract this amount from every selected instance. Each result clips to its applied bounds before the next operation. Use a Counter Rule when the action requires enough value first."
					error={readStudioFormValidationErrorFn(validationIssues, "amount")}
					onChangeFn={(amount) =>
						onChangeFn({
							...value,
							amount,
						})
					}
				/>
			</div>
		</>
	);
};

const SpaceOutcomeFields = ({ onChangeFn, value }: OutcomeFieldProps<SpaceOutcomeSchema.Type>) => {
	const validationIssues = useFormValidationIssues(value);
	if (value.space === "previous") return null;

	return (
		<SpaceDestinationControl
			kindEditable={false}
			error={readStudioFormValidationErrorFn(validationIssues, "space")}
			value={value.space}
			onChangeFn={(space) =>
				onChangeFn({
					...value,
					space,
				})
			}
		/>
	);
};

const SpaceResetOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<SpaceResetOutcomeSchema.Type>) => {
	const project = useStudioProject();
	const validationIssues = useFormValidationIssues(value);
	return (
		<div className="grid min-w-0 grid-cols-2 gap-x-[var(--ak-panel-padding)]">
			<SpaceSelector
				spaces={project.config.spaces ?? []}
				value={value.spaceUid}
				error={readStudioFormValidationErrorFn(validationIssues, "spaceUid")}
				onChangeFn={(spaceUid) =>
					onChangeFn({
						...value,
						spaceUid,
					})
				}
			/>
			<OutcomeTargetSpaceControl
				value={value}
				onChangeFn={onChangeFn}
				description={
					<Markdown>
						{
							"Leave empty to replace the Board where this action happens. Choose a named Space to replace its global instance instead."
						}
					</Markdown>
				}
			/>
		</div>
	);
};

const AtmosphereOutcomeFields = ({
	value,
	onChangeFn,
}: OutcomeFieldProps<AtmosphereOutcomeSchema.Type>) => {
	const project = useStudioProject();
	const issues = useFormValidationIssues(value);
	return (
		<>
			<AtmosphereSelector
				atmospheres={project.config.atmospheres}
				value={value.atmosphereUid}
				error={readStudioFormValidationErrorFn(issues, "atmosphereUid")}
				onChangeFn={(atmosphereUid) =>
					onChangeFn({
						...value,
						atmosphereUid,
					})
				}
			/>
			<Markdown>
				Smoothly select the Atmosphere for the operation's captured origin room over one
				game minute. Changing it again retargets the current mixture; reapplying its target
				preserves progress. Other rooms stay independent. Reset clears the selection;
				leaving and saving retain it.
			</Markdown>
		</>
	);
};

const PlaylistOutcomeFields = ({
	onChangeFn,
	value,
}: OutcomeFieldProps<PlaylistOutcomeSchema.Type>) => {
	const project = useStudioProject();

	const validationIssues = useFormValidationIssues(value);
	return (
		<StudioSearchCombobox
			label="Playlist"
			placeholder="Search playlists…"
			emptyLabel="No matching playlists"
			displaySelectedLabel
			value={value.playlistUid ?? ""}
			error={readStudioFormValidationErrorFn(validationIssues, "playlistUid")}
			options={[
				{
					id: "",
					label: "Global playlist",
					terms: [
						"global",
					],
				},
				...Object.entries(project.config.music?.playlists ?? {}).map(([id, playlist]) => ({
					id,
					label: playlist.title,
					terms: [
						playlist.title,
					],
				})),
			]}
			onChangeFn={(playlistUid) => {
				if (playlistUid === "") {
					const { playlistUid: _playlistUid, ...next } = value;
					onChangeFn(next);
				} else
					onChangeFn({
						...value,
						playlistUid,
					});
			}}
			renderPreviewFn={() => <ListMusic className="size-5 text-accent" />}
		/>
	);
};

/** Controlled Outcome fields remain independent of collection selection and panel placement. */
export const OutcomeFields = ({
	onChangeFn,
	value,
}: {
	readonly onChangeFn: (outcome: OutcomeSchema.Type) => void;
	readonly value: OutcomeSchema.Type;
}) => {
	const validationIssues = useFormValidationIssues(value);
	const conditions = readOutcomeConditionsFn(value);
	const changeOperationFn = (outcome: OutcomeSchema.Type) =>
		onChangeFn({
			...outcome,
			...conditions,
		});
	return (
		<div
			className="grid gap-3"
			data-ui="StudioOutcomeFields"
		>
			{conditions === undefined ? null : (
				<OutcomeConditionsControl
					value={conditions}
					validationIssues={validationIssues}
					description={
						<Markdown>
							**Enable** must pass and **Disable** must fail for this outcome to be
							included. Disable wins. A failed Condition skips this result without
							selecting a replacement. An admitted result that cannot settle blocks
							the complete attempt, including inputs and earlier results.
						</Markdown>
					}
					onChangeFn={(conditions) =>
						onChangeFn({
							...value,
							...conditions,
						})
					}
				/>
			)}
			{match(value)
				.with(
					{
						type: "order",
					},
					(outcome) => (
						<OrderOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "atmosphere",
					},
					(outcome) => (
						<AtmosphereOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "time",
					},
					(outcome) => {
						const error = readStudioFormValidationErrorFn(validationIssues, "time");
						return (
							<StudioValueField
								label="World time"
								required
								error={
									error === undefined ? undefined : "Enter a valid time of day."
								}
								description="Set the clock in every Space and Inventory without advancing work or timers. Enter 6 for 06:00, or 06:30."
							>
								<StudioTimeInput
									time={outcome.time}
									name="outcome-time"
									title="World time"
									clearLabel="Clear"
									invalid={error !== undefined}
									onChangeFn={(time) =>
										changeOperationFn({
											...outcome,
											time,
										})
									}
								/>
							</StudioValueField>
						);
					},
				)
				.with(
					{
						type: "counter",
					},
					(outcome) => (
						<CounterOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "replace",
					},
					(outcome) => (
						<ReplaceOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "remove",
					},
					() => null,
				)
				.with(
					{
						type: "playlist",
					},
					(outcome) => (
						<PlaylistOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "lock",
					},
					(outcome) => (
						<ConditionControl
							label="Unlock when"
							value={outcome.unlock}
							description="Before the next ordinary choice, this Condition releases this pool's Line. Once observed true, the old Lock stays released even if no Line is ready or the attempt blocks. A new Lock still rolls back with failed Outcomes. Other pools keep their own choices. Production cannot use Lock."
							error={readStudioFormValidationErrorFn(validationIssues, "unlock")}
							onChangeFn={(unlock) =>
								changeOperationFn({
									...outcome,
									unlock,
								})
							}
						/>
					),
				)
				.with(
					{
						type: "move",
					},
					(outcome) => (
						<MoveOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "item",
					},
					(outcome) => (
						<ItemOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "space",
					},
					(outcome) => (
						<SpaceOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "space-reset",
					},
					(outcome) => (
						<SpaceResetOutcomeFields
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.exhaustive()}
		</div>
	);
};

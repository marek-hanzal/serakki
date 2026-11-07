import { useContext } from "react";
import { readFormValuePathFn } from "~/item-authoring/fn/readFormValuePathFn";
import { StudioFormDetailPanel } from "~/studio-control/ui/StudioFormDetailPanel";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioPanelOpenButton } from "~/studio-control/ui/StudioPanelOpenButton";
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
	Move,
	Search,
	Target,
} from "lucide-react";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { QuantityControl } from "~/production-authoring/ui/QuantityControl";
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
	const panels = useContext(StudioFormPanelsContext);
	const { values, validationIssues, submissionAttempts } = useLineAuthoring();
	const path = readFormValuePathFn(values, target);
	const firstIssue = validationIssues[0];
	const focusAttempt =
		firstIssue !== undefined && path?.every((part, index) => firstIssue.path[index] === part)
			? submissionAttempts
			: undefined;
	const fields = match(target)
		.with(
			{
				type: "position",
			},
			(target) => (
				<>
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
								min={0}
								value={target[axis]}
								clearLabel="Clear"
								error={readStudioFormValidationErrorFn(issues, "target", axis)}
								onChangeFn={(coordinate) =>
									onChangeFn({
										...target,
										[axis]: coordinate,
									})
								}
							/>
						))}
					</div>
				</>
			),
		)
		.with(
			{
				type: "query",
			},
			(target) => (
				<>
					<SelectorControl
						label="Target"
						value={target.query.selector}
						description="Capture the nearest matching Board Item from the action's actual origin, with stable ties. The placement anchor does not change this search."
						error={readStudioFormValidationErrorFn(
							issues,
							"target",
							"query",
							"selector",
							target.query.selector.type === "item" ? "itemUid" : "group",
						)}
						onChangeFn={(selector) =>
							onChangeFn({
								...target,
								query: {
									...target.query,
									selector,
								},
							})
						}
					/>
					<QueryDistanceControl
						value={target.query.distance}
						error={readStudioFormValidationErrorFn(
							issues,
							"target",
							"query",
							"distance",
						)}
						onChangeFn={(distance) =>
							onChangeFn({
								...target,
								query: {
									...target.query,
									distance,
								},
							})
						}
					/>
				</>
			),
		)
		.with(
			{
				type: "space",
			},
			(target) => (
				<>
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
					<SelectorControl
						label="Target"
						value={target.selector}
						description="Capture one matching Board Item in this global Space, ordered by Y, X and identity. First use initializes a missing Space in the same transaction before selection. There is no relative distance or invented origin."
						error={readStudioFormValidationErrorFn(
							issues,
							"target",
							"selector",
							target.selector.type === "item" ? "itemUid" : "group",
						)}
						onChangeFn={(selector) =>
							onChangeFn({
								...target,
								selector,
							})
						}
					/>
				</>
			),
		)
		.exhaustive();
	if (panels === undefined) return fields;
	return (
		<StudioFormDetailPanel
			title="Target settings"
			icon={Target}
			selectionKey={`drop-target:${target.type}`}
			focusAttempt={focusAttempt}
			triggerFn={(openFn) => (
				<StudioPanelOpenButton
					data-action="open drop target settings"
					label="Edit target"
					icon={Target}
					onOpenFn={openFn}
				/>
			)}
		>
			{() => fields}
		</StudioFormDetailPanel>
	);
};

const ItemOutcomeFields = ({ onChangeFn, value }: OutcomeFieldProps<ItemOutcomeSchema.Type>) => {
	const project = useStudioProject();
	const { selfItem, ownerIsSelf, interaction } = useLineAuthoring();
	const selfCanUseInventory = !ownerIsSelf && interaction?.branch !== "receiver";
	const issues = useFormValidationIssues(value);
	const common = {
		type: value.type,
		placement: value.placement,
	};
	const destination = value.destination;
	const untargetedDestination =
		value.target?.type === "position"
			? {
					type: "space" as const,
					spaceUid: value.target.spaceUid,
				}
			: destination;
	const kind = match(destination)
		.with(undefined, () => "origin" as const)
		.with("previous", () => "previous" as const)
		.otherwise(({ type }) => type);
	const changeDestinationFn = (destination: ItemOutcomeSchema.Type["destination"]) => {
		onChangeFn(
			match(value)
				.returnType<ItemOutcomeSchema.Type>()
				.with(
					{
						subject: "self",
					},
					(value) => ({
						...value,
						destination: coerceSelfDropDestinationFn(destination),
					}),
				)
				.with(
					{
						subject: "item",
					},
					({ target: _target, ...spawn }) => ({
						...spawn,
						destination,
					}),
				)
				.exhaustive(),
		);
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
								destination: coerceSelfDropDestinationFn(untargetedDestination),
							}))
							.with("item", (subject) => ({
								...common,
								subject,
								destination,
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
						const { target: _target, destination: _destination, ...spawn } = outcome;
						return (
							<StudioChoiceControl
								label="Target"
								value={outcome.target?.type ?? "none"}
								error={readStudioFormValidationErrorFn(issues, "target")}
								options={[
									{
										value: "none",
										label: "None",
										icon: MapPin,
										description:
											"Ordinary placement at the selected destination.",
									},
									{
										value: "position",
										label: "Position",
										icon: Target,
										description: "Address coordinates in a global Space.",
									},
									{
										value: "query",
										label: "Query",
										icon: Search,
										description:
											"Address one matching Board Item from the action origin.",
									},
									{
										value: "space",
										label: "Space",
										icon: MapIcon,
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
												destination: untargetedDestination,
											}))
											.with("position", () => ({
												...spawn,
												target: {
													type: "position",
													spaceUid: match(outcome.destination)
														.with(
															{
																type: "space",
															},
															({ spaceUid }) => spaceUid,
														)
														.otherwise(() => ""),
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
							...(selfItem === undefined ||
							(!selfCanUseInventory && value.subject === "self")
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
							(destination) =>
								ownerIsSelf ? null : (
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
															icon: Box,
															description:
																"Use the Inventory owned by the Item running this action.",
														},
													]),
											{
												value: "interaction-target",
												label: "Target Item",
												icon: Target,
												description:
													"Requires an Apply/Receive interaction. The captured target owns this exact room.",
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
						const { destination: _destination, ...spawn } = value;
						onChangeFn({
							...spawn,
							placement: "drop",
							target,
						});
					}}
				/>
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
			description="Remove Self and create a fresh Item in this exact cell. Work and Inventory rooms use ordinary removal cleanup. Later Self operations keep the retired original ID and do nothing."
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
			<StudioNumberControl
				label="Change"
				value={value.delta}
				clearLabel="Clear"
				min={-1_000_000}
				max={1_000_000}
				step={0.01}
				description="A positive value adds to the Counter, a negative value subtracts, and zero leaves it unchanged. Each selected instance is clipped to its definition's fixed bounds before the next Outcome."
				error={readStudioFormValidationErrorFn(validationIssues, "delta")}
				onChangeFn={(delta) =>
					onChangeFn({
						...value,
						delta,
					})
				}
			/>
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
			description={
				<Markdown>
					Smoothly select the Atmosphere for the operation's captured origin room over one
					game minute. Changing it again retargets the current mixture; reapplying its
					target preserves progress. Other rooms stay independent. Reset clears the
					selection; leaving and saving retain it.
				</Markdown>
			}
		/>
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
	const changeOperationFn = (outcome: OutcomeSchema.Type) =>
		onChangeFn({
			...outcome,
			available: value.available,
		});
	return (
		<div
			className="grid gap-3"
			data-ui="StudioOutcomeFields"
		>
			<ConditionControl
				label="Available"
				optional
				value={value.available}
				error={readStudioFormValidationErrorFn(validationIssues, "available")}
				description="Run this outcome only when the selected Condition passes. Without a Condition it is always available."
				onChangeFn={(available) =>
					onChangeFn({
						...value,
						available,
					})
				}
			/>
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

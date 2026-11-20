// long-file: 399 lines; one Item Outcome editor: subject, quantity, drop target and destination choices rewrite one value whose variants constrain each other.
import type { z } from "zod";
import { Backpack, Box, History, Map as MapIcon, MapPin, Move, Target } from "lucide-react";
import { match, P } from "ts-pattern";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { StudioItemReferenceControl } from "~studio/authoring-form/ui/StudioItemReferenceControl";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { DropTargetFields } from "~studio/production-authoring/ui/DropTargetFields";
import { QuantityControl } from "~studio/production-authoring/ui/QuantityControl";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";

const coerceSelfDropDestinationFn = (
	destination: z.infer<typeof ItemOutcomeSchema>["destination"],
) =>
	match(destination)
		.returnType<
			Extract<
				z.infer<typeof ItemOutcomeSchema>,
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

/** Subject, quantity, drop target and destination choices rewrite one Item Outcome together. */
export const ItemOutcomeFields = ({
	onChangeFn,
	value,
}: {
	readonly value: z.infer<typeof ItemOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof ItemOutcomeSchema>) => void;
}) => {
	const project = useStudioProject();
	const { selfItem, ownerIsSelf, interaction } = useLineAuthoring();
	const selfCanUseInventory = !ownerIsSelf && interaction?.branch !== "receiver";
	const issues = useFormValidationIssues(value);
	const common = {
		type: value.type,
		placement: value.placement,
	};
	const destination = value.destination;
	const untargetedDestination = match(value.target)
		.returnType<z.infer<typeof ItemOutcomeSchema>["destination"]>()
		.with(
			{
				type: "position",
			},
			({ spaceUid }) => ({
				type: "space",
				spaceUid,
			}),
		)
		.otherwise(() => destination);
	const kind = match(destination)
		.with(undefined, () => "origin" as const)
		.with("previous", () => "previous" as const)
		.otherwise(({ type }) => type);
	const changeDestinationFn = (destination: z.infer<typeof ItemOutcomeSchema>["destination"]) => {
		onChangeFn(
			match(value)
				.returnType<z.infer<typeof ItemOutcomeSchema>>()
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
							.returnType<z.infer<typeof ItemOutcomeSchema>>()
							.with("self", (subject) => ({
								...common,
								subject,
								destination: coerceSelfDropDestinationFn(untargetedDestination),
							}))
							.with("item", (subject) => ({
								...common,
								subject,
								destination,
								itemUid: 0,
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
								]}
								onChangeFn={(type) =>
									onChangeFn(
										match(type)
											.returnType<z.infer<typeof ItemOutcomeSchema>>()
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
														.otherwise(() => 0),
													x: 0,
													y: 0,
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
								value: "parent",
								label: "Parent Board",
								icon: Backpack,
								description:
									"Leave the origin Inventory beside its owner at its current position.",
							},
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
									.returnType<z.infer<typeof ItemOutcomeSchema>["destination"]>()
									.with("origin", () => undefined)
									.with("previous", () => "previous")
									.with("parent", () => ({
										type: "parent",
									}))
									.with("space", () => ({
										type: "space",
										spaceUid: 0,
									}))
									.with("inventory", () => ({
										type: "inventory",
										owner: "self",
										spaceUid: 0,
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

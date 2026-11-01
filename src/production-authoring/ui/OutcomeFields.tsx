import { Markdown } from "~/ui/ui/Markdown";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import { CounterTargetControl } from "~/counter/ui/CounterTargetControl";
import type { ReactNode } from "react";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { match } from "ts-pattern";
import { StudioItemReferenceControl } from "~/authoring-form/ui/StudioItemReferenceControl";
import { SpaceDestinationControl } from "~/authoring-form/ui/SpaceDestinationControl";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { StackOutcomeSchema } from "~/outcome/schema/StackOutcomeSchema";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { SpaceOutcomeSchema } from "~/outcome/schema/SpaceOutcomeSchema";
import type { SpaceResetOutcomeSchema } from "~/outcome/schema/SpaceResetOutcomeSchema";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import type { PlaylistOutcomeSchema } from "~/outcome/schema/PlaylistOutcomeSchema";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { ListMusic } from "lucide-react";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { QuantityControl } from "~/production-authoring/ui/QuantityControl";
import { OutcomeConditionsControl } from "~/production-authoring/ui/OutcomeConditionsControl";
import { SpaceSelector } from "~/space-authoring/ui/SpaceSelector";

import { SectionEnd } from "~/ui/ui/SectionEnd";

interface OutcomeFieldProps<Value extends OutcomeSchema.Type> {
	readonly onChangeFn: (outcome: OutcomeSchema.Type) => void;
	readonly value: Value;
}

const OutcomeTargetSpaceControl = ({
	onChangeFn,
	value,
	description,
}: OutcomeFieldProps<ItemOutcomeSchema.Type | SpaceResetOutcomeSchema.Type> & {
	readonly description: ReactNode;
}) => {
	const project = useStudioProject();
	const validationIssues = useFormValidationIssues(value);
	const { field, selected } = match(value)
		.with(
			{
				type: "item",
			},
			({ spaceUid }) => ({
				field: "spaceUid",
				selected: spaceUid,
			}),
		)
		.otherwise(({ targetSpaceUid }) => ({
			field: "targetSpaceUid",
			selected: targetSpaceUid,
		}));
	return (
		<StudioSearchCombobox
			emptyLabel="No matching Spaces"
			label="Target Space"
			description={description}
			value={selected ?? ""}
			displaySelectedLabel
			error={readStudioFormValidationErrorFn(validationIssues, field)}
			options={[
				{
					id: "",
					label: "Action origin",
					terms: [
						"origin",
					],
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
			onChangeFn={(uid) =>
				match(value)
					.with(
						{
							type: "item",
						},
						(outcome) => {
							if (uid === "") {
								const { spaceUid: _space, position: _position, ...next } = outcome;
								onChangeFn(next);
							} else
								onChangeFn({
									...outcome,
									spaceUid: uid,
								});
						},
					)
					.otherwise((outcome) => {
						if (uid === "") {
							const { targetSpaceUid: _space, ...next } = outcome;
							onChangeFn(next);
						} else
							onChangeFn({
								...outcome,
								targetSpaceUid: uid,
							});
					})
			}
		/>
	);
};

const ItemOutcomeFields = ({ onChangeFn, value }: OutcomeFieldProps<ItemOutcomeSchema.Type>) => {
	const validationIssues = useFormValidationIssues(value);
	const onChangePositionFn = (axis: "x" | "y", coordinate: number) => {
		if (value.spaceUid === undefined || value.placement !== "drop") return;
		const position = {
			x: value.position?.x ?? Number.NaN,
			y: value.position?.y ?? Number.NaN,
			[axis]: coordinate,
		};
		if (Number.isNaN(position.x) && Number.isNaN(position.y)) {
			const { position: _position, ...next } = value;
			onChangeFn(next);
			return;
		}
		onChangeFn({
			...value,
			spaceUid: value.spaceUid,
			placement: value.placement,
			position,
		});
	};
	return (
		<>
			<StudioItemReferenceControl
				error={readStudioFormValidationErrorFn(validationIssues, "itemUid")}
				label="Item"
				value={value.itemUid}
				onChangeFn={(itemUid) =>
					onChangeFn({
						...value,
						itemUid,
					})
				}
			/>
			<QuantityControl
				minimumError={readStudioFormValidationErrorFn(validationIssues, "quantity", "min")}
				maximumError={readStudioFormValidationErrorFn(validationIssues, "quantity", "max")}
				value={value.quantity}
				onChangeFn={(quantity) =>
					onChangeFn({
						...value,
						quantity,
					})
				}
			/>
			<OutcomeTargetSpaceControl
				value={value}
				onChangeFn={onChangeFn}
				description={
					<Markdown>
						{
							"Leave empty to place the results on the Board where this action happens. To send them to another Board without moving the player, choose its named Space.\n\nItems appear near that Board's return portal or center unless you choose a drop position. A job may wait if there is not enough room for all its results."
						}
					</Markdown>
				}
			/>
			{value.spaceUid === undefined || value.placement !== "drop" ? null : (
				<div
					className="grid gap-2"
					data-ui="OutcomeDropOriginFields"
				>
					<div className="grid grid-cols-2 gap-x-[var(--ak-panel-padding)]">
						<StudioNumberControl
							label="Drop origin X"
							required={value.position !== undefined}
							min={0}
							value={value.position?.x ?? Number.NaN}
							clearLabel="Clear"
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"position",
								"x",
							)}
							onChangeFn={(coordinate) => onChangePositionFn("x", coordinate)}
						/>
						<StudioNumberControl
							label="Drop origin Y"
							required={value.position !== undefined}
							min={0}
							value={value.position?.y ?? Number.NaN}
							clearLabel="Clear"
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"position",
								"y",
							)}
							onChangeFn={(coordinate) => onChangePositionFn("y", coordinate)}
						/>
					</div>
					<Markdown>
						{
							"Choose the starting point for placing these Items on the destination Board. X counts from the left and Y from the top; both start at 0. Leave both empty to use the return portal or the Board's center.\n\nThe Items will use free cells near this point. Choosing a position does not reserve that cell for them."
						}
					</Markdown>
				</div>
			)}
		</>
	);
};

const StackOutcomeFields = ({ onChangeFn, value }: OutcomeFieldProps<StackOutcomeSchema.Type>) => {
	const validationIssues = useFormValidationIssues(value);
	return (
		<StudioItemReferenceControl
			label="Active form"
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
	const { form } = useFormSession();
	const ownerItem = useStore(form.store, ({ values }) => values);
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
						},
						{
							value: "subtract",
							label: "Subtract",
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

const MoveOutcomeFields = ({ onChangeFn, value }: OutcomeFieldProps<MoveOutcomeSchema.Type>) => {
	const descriptions = {
		close: "Choose a cell exactly 1 step away, including diagonals.",
		"near-close": "Choose a cell 1 or 2 steps away, including diagonals.",
		near: "Choose a cell exactly 2 steps away, including diagonals.",
		far: "Choose any other cell on this Board.",
	} as const;
	return (
		<StudioChoiceControl
			label="Move range"
			value={value.distance}
			options={(
				[
					"close",
					"near-close",
					"near",
					"far",
				] as const
			).map((distance) => ({
				value: distance,
				label: BoardDistancePresentation[distance].label,
				description: <Markdown>{descriptions[distance]}</Markdown>,
			}))}
			onChangeFn={(distance) =>
				onChangeFn({
					...value,
					distance,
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

export const OutcomeFields = ({
	onChangeFn,
	value,
}: {
	readonly onChangeFn: (outcome: OutcomeSchema.Type) => void;
	readonly value: OutcomeSchema.Type;
}) => {
	const validationIssues = useFormValidationIssues(value);
	return (
		<div className="grid gap-3">
			{match(value)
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
										onChangeFn({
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
							onChangeFn={onChangeFn}
						/>
					),
				)
				.with(
					{
						type: "stack",
					},
					(outcome) => (
						<StackOutcomeFields
							value={outcome}
							onChangeFn={onChangeFn}
						/>
					),
				)
				.with(
					{
						type: "restore",
					},
					() => (
						<Markdown>
							Restore the preserved predecessor at this form's current location. If
							there is no predecessor, remove this form.
						</Markdown>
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
							onChangeFn={onChangeFn}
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
							onChangeFn={onChangeFn}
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
							onChangeFn={onChangeFn}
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
							onChangeFn={onChangeFn}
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
							onChangeFn={onChangeFn}
						/>
					),
				)
				.exhaustive()}
			<SectionEnd />
			<OutcomeConditionsControl
				value={value}
				validationIssues={validationIssues}
				description={
					<Markdown>
						**Enable** must pass and **Disable** must fail after this outcome's roll
						succeeds. Disable wins. A blocked outcome is skipped; other outcomes can
						still happen. Nothing is rerolled or chosen in its place.
					</Markdown>
				}
				onChangeFn={(conditions) =>
					onChangeFn({
						...value,
						...conditions,
					})
				}
			/>
		</div>
	);
};

import { Sun } from "lucide-react";
import { AtmosphereBackgroundFields } from "~studio/atmosphere-authoring/ui/AtmosphereBackgroundFields";
import { AtmosphereFogFields } from "~studio/atmosphere-authoring/ui/AtmosphereFogFields";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { formatLightingPercentFn } from "~studio/atmosphere-authoring/fn/formatLightingPercentFn";

const readAmbientSummaryFn = ({ board, items }: AtmosphereLightingFrameSchema.Type) => {
	if (!Number.isFinite(board.intensity) || !Number.isFinite(items.intensity)) return "Configured";
	if (board.intensity === 0 && items.intensity === 0) return "No ambient light";
	return `Board ${formatLightingPercentFn(board.intensity)} · Items ${formatLightingPercentFn(items.intensity)}`;
};

const ambientSections = [
	{
		key: "board",
		title: "Board ambient",
		description:
			"Lights the ground beneath Items. Raise this to make the Board easier to see without brightening Item artwork. Nearby Item lights still add to the ground illumination.",
	},
	{
		key: "items",
		title: "Item ambient",
		description:
			"The baseline light on Item artwork. Keep this low for a darker room where lamps stand out, even when the Board ground has stronger ambient light. Material emission and bloom keep their own settings.",
	},
] as const;

const boardOcclusionWhite = "#FFFFFF";

const BoardOcclusionField = ({
	color = boardOcclusionWhite,
	onChangeFn,
}: {
	readonly color?: string;
	readonly onChangeFn: (color: string) => void;
}) => (
	<StudioValueField
		label="Board AO"
		description="The same soft multiply contact shadow as Item AO, beneath the Board's real outline and mask holes. White turns it off. Independent of ambient light, Item lamps and Bloom; uses this transition."
	>
		<div className="flex min-w-0 items-center gap-2">
			<input
				type="color"
				title="Choose Board AO color"
				value={color}
				className={`${StudioInputClassName} min-w-0 flex-1 cursor-pointer p-1`}
				onChange={(event) => onChangeFn(event.currentTarget.value.toUpperCase())}
			/>
			<StudioClearButton
				data-action="reset board ao to white"
				title="Reset to white"
				disabled={color.toUpperCase() === boardOcclusionWhite}
				onClick={(event) => {
					event.preventDefault();
					onChangeFn(boardOcclusionWhite);
				}}
			/>
		</div>
	</StudioValueField>
);

export const AtmosphereLightingFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereLightingFrameSchema.Type;
	readonly onChangeFn: (frame: AtmosphereLightingFrameSchema.Type) => void;
}) => (
	<div
		className="grid gap-6"
		data-ui="AtmosphereLightingFrame"
	>
		<div className="grid grid-cols-2 gap-4">
			<StudioNumberControl
				label="Brightness limit"
				description="The upper brightness of lit surfaces during this phase, even when strong lamps overlap. 1 allows full brightness. The limit follows the same traveling front as the light; Bloom adds its glow afterward."
				value={value.maxBrightness}
				min={0}
				max={1}
				step={0.05}
				onChangeFn={(maxBrightness) =>
					onChangeFn({
						...value,
						maxBrightness,
					})
				}
			/>
			<StudioNumberControl
				label="Sun / Moon strength"
				description="Controls celestial shadow opacity and Material lighting. The game clock moves the Sun and Moon continuously. Clear it to turn them off during this phase."
				required={false}
				value={value.body?.strength ?? Number.NaN}
				min={0}
				max={1}
				step={0.05}
				clearLabel="Turn off the Sun and Moon"
				onClearFn={() =>
					onChangeFn({
						...value,
						body: undefined,
					})
				}
				onChangeFn={(strength) =>
					onChangeFn({
						...value,
						body: {
							strength,
						},
					})
				}
			/>
		</div>
		<div className="grid grid-cols-2 gap-4">
			<StudioNumberControl
				label="Bloom"
				description="Soft glow from the lit Board and artwork. 0 turns the glow off; higher values make this phase shine more strongly."
				value={value.bloom}
				min={0}
				max={4}
				step={0.05}
				onChangeFn={(bloom) =>
					onChangeFn({
						...value,
						bloom,
					})
				}
			/>
			<StudioNumberControl
				label="Saturation"
				description="Color richness where ambient light dominates: 0 is grayscale, 1 preserves saturation, 2 is vivid. Follows the transition and blends with nearby lamps by their light energy, without changing power or shadows."
				value={value.saturation}
				min={0}
				max={2}
				step={0.05}
				onChangeFn={(saturation) =>
					onChangeFn({
						...value,
						saturation,
					})
				}
			/>
		</div>
		<BoardOcclusionField
			color={value.boardOcclusionColor}
			onChangeFn={(boardOcclusionColor) =>
				onChangeFn({
					...value,
					boardOcclusionColor,
				})
			}
		/>
		<StudioFormDetailPanel
			title="Ambient"
			icon={Sun}
			selectionKey="ambient"
			triggerFn={(openFn) => (
				<StudioPanelOpenButton
					data-action="open atmosphere ambient"
					label="Ambient"
					summary={readAmbientSummaryFn(value)}
					icon={Sun}
					onOpenFn={openFn}
				/>
			)}
		>
			{() => (
				<div className="grid gap-6">
					{ambientSections.map(({ key, title, description }) => {
						const ambient = value[key];
						return (
							<section
								key={key}
								className="grid min-w-0 gap-3"
								data-ui="StudioFormSection"
							>
								<FormSectionDivider
									title={title}
									description={description}
									variant="secondary"
								/>
								<div className="grid grid-cols-2 gap-4">
									<StudioValueField
										label="Color"
										description="White preserves the surface's colors. Warm pink can suggest daylight; blue or purple can suggest night. This color applies only to the surface named above."
									>
										<input
											type="color"
											value={ambient.color}
											title={`Choose ${title.toLowerCase()} color`}
											className={`${StudioInputClassName} cursor-pointer p-1`}
											onChange={(event) =>
												onChangeFn({
													...value,
													[key]: {
														...ambient,
														color: event.currentTarget.value.toUpperCase(),
													},
												})
											}
										/>
									</StudioValueField>
									<StudioNumberControl
										label="Intensity"
										description="0 adds no ambient light to this surface; 1 supplies full-strength light. Leave room below the brightness limit if nearby lamps should make a visible difference."
										value={ambient.intensity}
										min={0}
										max={1}
										step={0.05}
										onChangeFn={(intensity) =>
											onChangeFn({
												...value,
												[key]: {
													...ambient,
													intensity,
												},
											})
										}
									/>
								</div>
							</section>
						);
					})}
				</div>
			)}
		</StudioFormDetailPanel>
		<AtmosphereBackgroundFields
			value={value.background}
			onChangeFn={(background) =>
				onChangeFn({
					...value,
					background,
				})
			}
		/>
		<AtmosphereFogFields
			value={value.fog}
			onChangeFn={(fog) =>
				onChangeFn({
					...value,
					fog,
				})
			}
		/>
	</div>
);

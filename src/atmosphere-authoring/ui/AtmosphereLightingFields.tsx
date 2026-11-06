import { CloudFog, PowerOff, Sun, SunMoon } from "lucide-react";
import type { ReactNode } from "react";
import { match } from "ts-pattern";
import { StudioCapabilityTransition } from "~/studio-control/ui/StudioCapabilityTransition";
import { AtmosphereBackgroundFields } from "~/atmosphere-authoring/ui/AtmosphereBackgroundFields";
import type { AtmosphereFogSchema } from "~/atmosphere/schema/AtmosphereFogSchema";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";
import { StudioFormDetailPanel } from "~/studio-control/ui/StudioFormDetailPanel";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioPanelOpenButton } from "~/studio-control/ui/StudioPanelOpenButton";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";

const lightingPercent = new Intl.NumberFormat("en", {
	style: "percent",
	maximumFractionDigits: 1,
});

const readAmbientSummaryFn = ({ board, items }: AtmosphereLightingFrameSchema.Type) => {
	if (!Number.isFinite(board.intensity) || !Number.isFinite(items.intensity)) return "Configured";
	if (board.intensity === 0 && items.intensity === 0) return "No ambient light";
	return `Board ${lightingPercent.format(board.intensity)} · Items ${lightingPercent.format(items.intensity)}`;
};

const FogFields = ({
	value: fog,
	onChangeFn,
	preview,
}: {
	readonly value?: AtmosphereFogSchema.Type;
	readonly onChangeFn: (fog: AtmosphereFogSchema.Type | undefined) => void;
	readonly preview: ReactNode;
}) => (
	<StudioFormDetailPanel
		title="Ground mist"
		icon={CloudFog}
		selectionKey="ground-mist"
		action={
			fog === undefined ? undefined : (
				<LinkButton
					data-action="disable atmosphere ground mist"
					className="inline-flex items-center gap-1.5"
					onClick={() => onChangeFn(undefined)}
				>
					<PowerOff className="size-4" />
					Disable
				</LinkButton>
			)
		}
		triggerFn={(openFn) => (
			<StudioPanelOpenButton
				data-action="open atmosphere ground mist"
				label="Ground mist"
				summary={match(fog)
					.with(undefined, () => "Off")
					.with(
						{
							density: 0,
						},
						() => "No mist",
					)
					.otherwise(({ density }) =>
						Number.isFinite(density) ? `Density ${density}` : "On",
					)}
				icon={CloudFog}
				onOpenFn={openFn}
			/>
		)}
	>
		{() => (
			<StudioCapabilityTransition enabled={fog !== undefined}>
				{fog === undefined ? (
					<Status
						icon={CloudFog}
						size="large"
						variant="flat"
						title="Ground mist disabled"
						action={
							<PrimaryButton
								data-action="enable atmosphere ground mist"
								onClick={() =>
									onChangeFn({
										ambientColor: "#D9E4EC",
										density: 0.2,
										height: 0.6,
									})
								}
							>
								Enable
							</PrimaryButton>
						}
					/>
				) : (
					<div
						className="grid grid-cols-3 gap-4"
						data-ui="AtmosphereFogFields"
					>
						<StudioValueField
							label="Ambient color"
							description="Independent fog ambient color, at the Board ambient intensity. Lamps add their own colors directly."
						>
							<input
								type="color"
								title="Choose fog color"
								value={fog.ambientColor}
								className={`${StudioInputClassName} cursor-pointer p-1`}
								onChange={(event) =>
									onChangeFn({
										...fog,
										ambientColor: event.currentTarget.value.toUpperCase(),
									})
								}
							/>
						</StudioValueField>
						<StudioNumberControl
							label="Density"
							description="Density at ground level. At 0, the mist is invisible."
							value={fog.density}
							min={0}
							max={2}
							step={0.05}
							onChangeFn={(density) =>
								onChangeFn({
									...fog,
									density,
								})
							}
						/>
						<StudioNumberControl
							label="Height (cells)"
							description="Density smoothly falls to zero at this height above the floor."
							value={fog.height}
							min={0.05}
							max={4}
							step={0.05}
							onChangeFn={(height) =>
								onChangeFn({
									...fog,
									height,
								})
							}
						/>
						<div className="col-span-3 min-w-0">{preview}</div>
					</div>
				)}
			</StudioCapabilityTransition>
		)}
	</StudioFormDetailPanel>
);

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

const SunMoonFields = ({
	value,
	onChangeFn,
	preview,
}: {
	readonly value: AtmosphereLightingFrameSchema.Type["body"];
	readonly onChangeFn: (body: AtmosphereLightingFrameSchema.Type["body"]) => void;
	readonly preview: ReactNode;
}) => (
	<StudioFormDetailPanel
		title="Sun / Moon"
		icon={SunMoon}
		selectionKey="sun-moon"
		action={
			value === undefined ? undefined : (
				<LinkButton
					data-action="disable atmosphere sun moon"
					className="inline-flex items-center gap-1.5"
					onClick={() => onChangeFn(undefined)}
				>
					<PowerOff className="size-4" />
					Disable
				</LinkButton>
			)
		}
		triggerFn={(openFn) => (
			<StudioPanelOpenButton
				data-action="open atmosphere sun moon"
				label="Sun / Moon"
				summary={match(value)
					.with(undefined, () => "Off")
					.with(
						{
							strength: 0,
						},
						() => "No shadows",
					)
					.otherwise(({ angle, strength }) =>
						Number.isFinite(angle) && Number.isFinite(strength)
							? `${angle}° · ${lightingPercent.format(strength)} strength`
							: "On",
					)}
				icon={SunMoon}
				onOpenFn={openFn}
			/>
		)}
	>
		{() => (
			<StudioCapabilityTransition enabled={value !== undefined}>
				{value === undefined ? (
					<Status
						icon={SunMoon}
						size="large"
						variant="flat"
						title="Sun / Moon disabled"
						action={
							<PrimaryButton
								data-action="enable atmosphere sun moon"
								onClick={() =>
									onChangeFn({
										angle: 225,
										strength: 0.28,
									})
								}
							>
								Enable
							</PrimaryButton>
						}
					/>
				) : (
					<div className="grid grid-cols-2 gap-4">
						<StudioNumberControl
							label="Shadow direction (degrees)"
							description="The direction shadows point in Board coordinates. 0° points right and 90° points down."
							min={0}
							max={360}
							step={1}
							value={value.angle}
							onChangeFn={(angle) =>
								onChangeFn({
									...value,
									angle,
								})
							}
						/>
						<StudioNumberControl
							label="Strength"
							description="Controls global shadow opacity and how much the Sun or Moon changes the shading of normal-mapped Items."
							min={0}
							max={1}
							step={0.05}
							value={value.strength}
							onChangeFn={(strength) =>
								onChangeFn({
									...value,
									strength,
								})
							}
						/>
						<div className="col-span-2 min-w-0">{preview}</div>
					</div>
				)}
			</StudioCapabilityTransition>
		)}
	</StudioFormDetailPanel>
);

export const AtmosphereLightingFields = ({
	value,
	travellingFront,
	pointPreview,
	onChangeFn,
}: {
	readonly value: AtmosphereLightingFrameSchema.Type;
	readonly travellingFront: ReactNode;
	readonly pointPreview: ReactNode;
	readonly onChangeFn: (frame: AtmosphereLightingFrameSchema.Type) => void;
}) => (
	<div
		className="grid gap-6"
		data-ui="AtmosphereLightingFrame"
	>
		<StudioNumberControl
			label="Brightness limit"
			description="The upper brightness of lit surfaces during this point, even when strong lamps overlap. 1 allows full brightness. The limit follows the same traveling front as the light; Bloom adds its glow afterward."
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
		<div className="grid grid-cols-2 gap-4">
			<StudioNumberControl
				label="Bloom"
				description="Soft glow from the lit Board and artwork. 0 turns the glow off; higher values make this point shine more strongly."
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
		{travellingFront}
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
							<StudioFormSection
								key={key}
								title={title}
								description={description}
								variant="secondary"
							>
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
							</StudioFormSection>
						);
					})}
					{pointPreview}
				</div>
			)}
		</StudioFormDetailPanel>
		<AtmosphereBackgroundFields
			value={value.background}
			preview={pointPreview}
			onChangeFn={(background) =>
				onChangeFn({
					...value,
					background,
				})
			}
		/>
		<FogFields
			value={value.fog}
			preview={pointPreview}
			onChangeFn={(fog) =>
				onChangeFn({
					...value,
					fog,
				})
			}
		/>
		<SunMoonFields
			value={value.body}
			preview={pointPreview}
			onChangeFn={(body) =>
				onChangeFn({
					...value,
					body,
				})
			}
		/>
	</div>
);

// long-file: 284 lines; one Background capability panel: its default, Material-derived controls, bloom availability and enable/disable edit one phase value.
import { AtmosphereBackgroundModeEnumSchema } from "~/atmosphere/schema/AtmosphereBackgroundModeEnumSchema";
import { Button } from "~/primitive/ui/Button";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import { MaterialSelector } from "~studio/material-authoring/ui/MaterialSelector";
import { EyeOff, Image, PowerOff } from "lucide-react";
import type { ReactNode } from "react";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";

const defaultBackground = {
	visible: true,
	mode: "normal",
	scale: 2,
	bloom: 1,
	illumination: {
		color: "#FFFFFF",
		intensity: 0.65,
	},
	maxBrightness: 0.9,
	saturation: 1,
} satisfies AtmosphereBackgroundSchema.Type;

/** Edits one timeline phase's background appearance. */
export const AtmosphereBackgroundFields = ({
	value,
	preview,
	onChangeFn,
}: {
	readonly value?: AtmosphereBackgroundSchema.Type;
	readonly preview: ReactNode;
	readonly onChangeFn: (background: AtmosphereBackgroundSchema.Type | undefined) => void;
}) => {
	const { config } = useStudioProject();
	const enabled = value?.visible === true;
	const background: AtmosphereBackgroundSchema.Type = enabled ? value : defaultBackground;
	const material =
		background.materialUid === undefined
			? undefined
			: readArtworkMaterialFn({
					materials: config.materials,
					uid: background.materialUid,
				});
	const hasBloom = [
		material?.baked?.bloom === undefined ? undefined : material.emissive,
		material?.baked?.glowBloom === undefined ? undefined : material.glow,
	].some(
		(channel) =>
			channel !== undefined &&
			channel.intensity > 0 &&
			channel.bloom.intensity > 0 &&
			channel.bloom.radius > 0,
	);
	const summary = enabled
		? (material?.title ??
			(background.materialUid === undefined ? "Solid color" : "Material missing"))
		: "Off";
	const editFn = (patch: Partial<AtmosphereBackgroundSchema.Type>) =>
		onChangeFn({
			...background,
			...patch,
		});
	const fields = enabled ? (
		<div
			className="grid min-w-0 gap-5"
			data-ui="AtmosphereBackgroundFields"
		>
			<StudioValueField
				label="Background color"
				description="Material transparency reveals this color. An omitted color uses black."
			>
				<input
					type="color"
					title="Choose background color"
					value={background.color ?? "#000000"}
					className={`${StudioInputClassName} cursor-pointer p-1`}
					onChange={(event) =>
						editFn({
							color: event.currentTarget.value.toUpperCase(),
						})
					}
				/>
			</StudioValueField>
			<div className="grid gap-4">
				<div className="min-w-0 only:col-span-2">
					<MaterialSelector
						label="Background Material"
						optional
						value={background.materialUid ?? 0}
						onChangeFn={(materialUid) =>
							editFn({
								materialUid: materialUid || undefined,
							})
						}
						description="Displays the actual Material with its surface maps, emission and Glow. Clear to keep only the color."
					/>
				</div>
				{material === undefined ? null : (
					<StudioValueField
						as="div"
						label="Mode"
						description="Normal centers one image with camera parallax. Repeat tiles the image and applies the Atmosphere's background drift."
					>
						<div className="flex gap-2">
							{AtmosphereBackgroundModeEnumSchema.options.map((mode) => (
								<Button
									key={mode}
									data-action={`set background mode ${mode}`}
									{...readDataUiFn({
										dataUi: "AtmosphereBackgroundMode",
										state: {
											selected: background.mode === mode,
										},
									})}
									className="flex-1 data-[ui-selected=true]:border-accent data-[ui-selected=true]:text-accent"
									onClick={() =>
										editFn({
											mode,
										})
									}
								>
									{mode === "normal" ? "Normal" : "Repeat"}
								</Button>
							))}
						</div>
					</StudioValueField>
				)}
				{material === undefined ? null : (
					<StudioNumberControl
						label="Scale"
						description="The Material image width in Board cells. Both modes preserve its proportions and camera parallax."
						value={background.scale}
						min={0.5}
						max={16}
						step={0.05}
						onChangeFn={(scale) =>
							editFn({
								scale,
							})
						}
					/>
				)}
			</div>
			{material === undefined ? null : (
				<div className="grid grid-cols-2 gap-4">
					<div className="col-span-2 min-w-0">
						<StudioValueField
							label="Material light color"
							description="Tints the light on the background Material."
						>
							<input
								type="color"
								title="Choose background illumination color"
								value={background.illumination.color}
								className={`${StudioInputClassName} cursor-pointer p-1`}
								onChange={(event) =>
									editFn({
										illumination: {
											...background.illumination,
											color: event.currentTarget.value.toUpperCase(),
										},
									})
								}
							/>
						</StudioValueField>
					</div>
					<StudioNumberControl
						label="Material light intensity"
						description="Controls how brightly the background Material is lit. The light combines an even fill with a soft, repeating pattern that brings out surface detail."
						value={background.illumination.intensity}
						min={0}
						max={1}
						step={0.05}
						onChangeFn={(intensity) =>
							editFn({
								illumination: {
									...background.illumination,
									intensity,
								},
							})
						}
					/>
					<StudioNumberControl
						label="Material brightness limit"
						value={background.maxBrightness}
						min={0}
						max={1}
						step={0.05}
						onChangeFn={(maxBrightness) =>
							editFn({
								maxBrightness,
							})
						}
					/>
					<StudioNumberControl
						label="Material saturation"
						value={background.saturation}
						min={0}
						max={2}
						step={0.05}
						onChangeFn={(saturation) =>
							editFn({
								saturation,
							})
						}
					/>
					{hasBloom ? (
						<StudioNumberControl
							label="Bloom"
							description="Multiplies this phase's existing Material halos. Use 0 to turn them off, 1 to preserve their intensity, or up to 4 to increase it. Material owns the maps, tint and halo radius."
							value={background.bloom}
							min={0}
							max={4}
							step={0.05}
							onChangeFn={(bloom) =>
								editFn({
									bloom,
								})
							}
						/>
					) : null}
				</div>
			)}
			{preview}
		</div>
	) : (
		<Status
			icon={EyeOff}
			size="large"
			variant="flat"
			title="Background disabled"
			action={
				<PrimaryButton
					data-action="enable background"
					onClick={() => onChangeFn(defaultBackground)}
				>
					Enable
				</PrimaryButton>
			}
		/>
	);
	return (
		<StudioFormDetailPanel
			title="Background"
			icon={Image}
			selectionKey="background"
			action={
				enabled ? (
					<LinkButton
						data-action="disable background"
						className="inline-flex items-center gap-1.5"
						onClick={() => onChangeFn(undefined)}
					>
						<PowerOff className="size-4" />
						Disable
					</LinkButton>
				) : undefined
			}
			triggerFn={(openFn) => (
				<StudioPanelOpenButton
					data-action="open atmosphere background"
					label="Background"
					summary={summary}
					icon={Image}
					onOpenFn={openFn}
				/>
			)}
		>
			{() => (
				<StudioCapabilityTransition enabled={enabled}>{fields}</StudioCapabilityTransition>
			)}
		</StudioFormDetailPanel>
	);
};

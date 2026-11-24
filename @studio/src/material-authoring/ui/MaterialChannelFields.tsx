// long-file: 560 lines; one enabled-channel editor: every channel's controls patch the same Material draft through the shared map reference, scalar and emission settings controls.
import type { ReactElement } from "react";
import { match } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import type { MaterialEditSection } from "~studio/material-authoring/type/MaterialEditSection";
import { MaterialMapField } from "~studio/material-authoring/ui/MaterialMapField";
import type { useStudioMaterialFormController } from "~studio/material-authoring/ui/useStudioMaterialFormController";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";

type MaterialChannel = Exclude<MaterialEditSection, "artwork">;

const scalarDescription = {
	roughness: "Black is smooth; white is rough. Roughness spreads reflected highlights.",
	metallic:
		"Black is dielectric; white is metal. Metal reflections take their color from the base Artwork.",
	specular:
		"Dielectric reflection strength: black removes reflection; white gives the standard reflection. Metals use the base Artwork color.",
} as const;

const ScalarMapFields = ({
	channel,
	value,
	onChangeFn,
}: {
	readonly channel: "roughness" | "metallic" | "specular";
	readonly value: NonNullable<MaterialSchema.Type["roughness"]>;
	readonly onChangeFn: (value: NonNullable<MaterialSchema.Type["roughness"]>) => void;
}) => (
	<StudioRootCard dataUi="StudioFormCard">
		<MaterialMapField
			label={`${MaterialSectionOptions.find(({ value }) => value === channel)?.label} map`}
			description={scalarDescription[channel]}
			artworkUid={value.artworkUid}
			onChangeFn={(artworkUid) =>
				onChangeFn(
					artworkUid === undefined
						? {
								factor: value.factor,
							}
						: {
								...value,
								factor: value.artworkUid === undefined ? 1 : value.factor,
								artworkUid,
							},
				)
			}
		/>
		<StudioNumberControl
			name={`material-${channel}-factor`}
			label="Factor"
			description={
				value.artworkUid === undefined
					? "Constant surface value (0–1)."
					: "Multiplies the map’s grayscale value (0–1)."
			}
			min={0}
			max={1}
			step={0.05}
			value={value.factor}
			onChangeFn={(factor) =>
				onChangeFn({
					...value,
					factor,
				})
			}
		/>
	</StudioRootCard>
);

const NormalFields = ({
	value,
	onChangeFn,
}: {
	readonly value: NonNullable<MaterialSchema.Type["normal"]>;
	readonly onChangeFn: (value: NonNullable<MaterialSchema.Type["normal"]>) => void;
}) => (
	<StudioRootCard dataUi="StudioFormCard">
		<MaterialMapField
			label="Normal map"
			description="+X right, +Y up, +Z toward the camera. Choose a normal map before saving."
			optional={false}
			artworkUid={value.artworkUid}
			onChangeFn={(artworkUid) =>
				onChangeFn({
					...value,
					artworkUid: artworkUid ?? 0,
				})
			}
		/>
		<div className="grid grid-cols-2 gap-5">
			<StudioNumberControl
				name="material-normal-strength"
				label="Strength"
				description="Surface relief: 0 flat, 1 original, 2 exaggerated."
				min={0}
				max={2}
				step={0.05}
				value={value.strength}
				onChangeFn={(strength) =>
					onChangeFn({
						...value,
						strength,
					})
				}
			/>
			<StudioNumberControl
				name="material-normal-influence"
				label="Influence"
				description="Blend from flat lighting (0) to full normal response (1)."
				min={0}
				max={1}
				step={0.05}
				value={value.influence}
				onChangeFn={(influence) =>
					onChangeFn({
						...value,
						influence,
					})
				}
			/>
		</div>
	</StudioRootCard>
);

type EmissionSettings = Pick<
	NonNullable<MaterialSchema.Type["emissive"]>,
	"color" | "intensity" | "bloom"
>;

const EmissionFields = ({
	channel,
	value,
	onChangeFn,
}: {
	readonly channel: "emissive" | "glow";
	readonly value: EmissionSettings;
	readonly onChangeFn: (change: Partial<EmissionSettings>) => void;
}) => (
	<div className="grid grid-cols-2 gap-5">
		<StudioValueField
			label="Color"
			description="Tints the emission map. White preserves its colors."
		>
			<input
				type="color"
				name={`material-${channel}-color`}
				title="Choose emission color"
				className={`${StudioInputClassName} cursor-pointer p-1`}
				value={value.color}
				onChange={(event) =>
					onChangeFn({
						color: event.currentTarget.value.toUpperCase(),
					})
				}
			/>
		</StudioValueField>
		<StudioNumberControl
			name={`material-${channel}-intensity`}
			label={channel === "emissive" ? "Emission intensity" : "Glow intensity"}
			description="Brightness, independent of lighting: 0 off, 1 standard, higher values brighten the emission."
			min={0}
			max={64}
			step={0.1}
			value={value.intensity}
			onChangeFn={(intensity) =>
				onChangeFn({
					intensity,
				})
			}
		/>
		<StudioNumberControl
			name={`material-${channel}-bloom-intensity`}
			label="Bloom intensity"
			description="Strength of the soft halo derived from this material’s emission. 0 disables the halo."
			min={0}
			max={4}
			step={0.05}
			value={value.bloom.intensity}
			onChangeFn={(intensity) =>
				onChangeFn({
					bloom: {
						...value.bloom,
						intensity,
					},
				})
			}
		/>
		<StudioNumberControl
			name={`material-${channel}-bloom-radius`}
			label="Bloom radius"
			description="Halo spread relative to the full original Artwork width. Follows the Item picture’s scale."
			min={0}
			max={1}
			step={0.01}
			value={value.bloom.radius}
			onChangeFn={(radius) =>
				onChangeFn({
					bloom: {
						...value.bloom,
						radius,
					},
				})
			}
		/>
	</div>
);

type Translucency = NonNullable<MaterialSchema.Type["translucency"]>;

const TranslucencyFields = ({
	value,
	onChangeFn,
}: {
	readonly value: Translucency;
	readonly onChangeFn: (value: Translucency) => void;
}) => {
	return (
		<StudioRootCard dataUi="StudioFormCard">
			<MaterialMapField
				label="Transmission mask"
				description="White passes light. Black keeps the surface opaque."
				artworkUid={value.artworkUid}
				optional={false}
				onChangeFn={(artworkUid) =>
					onChangeFn({
						...value,
						artworkUid: artworkUid ?? 0,
					})
				}
			/>
			<MaterialMapField
				label="Thickness map"
				description="Dark areas are thin. White gives the strongest attenuation."
				artworkUid={value.thicknessArtworkUid}
				optional={false}
				onChangeFn={(artworkUid) =>
					onChangeFn({
						...value,
						thicknessArtworkUid: artworkUid ?? 0,
					})
				}
			/>
			{(
				[
					[
						"strength",
						"Transmission strength",
						4,
						0.05,
					],
					[
						"density",
						"Thickness attenuation",
						12,
						0.1,
					],
				] as const
			).map(([key, label, max, step]) => (
				<StudioNumberControl
					key={key}
					name={`material-translucency-${key}`}
					label={label}
					min={0}
					max={max}
					step={step}
					value={value[key]}
					onChangeFn={(number) =>
						onChangeFn({
							...value,
							[key]: number,
						})
					}
				/>
			))}
			<StudioNumberControl
				name="material-translucency-radius"
				label="Scatter radius (‰)"
				description="In thousandths of the Artwork width. For example, 13 is 1.3%."
				min={0}
				max={100}
				step={1}
				value={Math.round(value.radius * 1000)}
				onChangeFn={(radius) =>
					onChangeFn({
						...value,
						radius: Math.round(radius) / 1000,
					})
				}
			/>
		</StudioRootCard>
	);
};

const SelfLightFields = ({
	value,
	onChangeFn,
}: {
	readonly value: NonNullable<MaterialSchema.Type["selfLight"]>;
	readonly onChangeFn: (value: NonNullable<MaterialSchema.Type["selfLight"]>) => void;
}) => (
	<StudioRootCard dataUi="StudioFormCard">
		<div className="grid grid-cols-2 gap-4">
			{(
				[
					"x",
					"y",
				] as const
			).map((axis) => (
				<StudioNumberControl
					key={axis}
					name={`material-self-light-${axis}`}
					label={`Item light ${axis.toUpperCase()} (%)`}
					description="Position on the original Artwork, measured from the top-left corner."
					min={0}
					max={100}
					step={0.1}
					value={Math.round(value[axis] * 1000) / 10}
					onChangeFn={(position) =>
						onChangeFn({
							...value,
							[axis]: Math.round(position * 10) / 1000,
						})
					}
				/>
			))}
		</div>
		<StudioNumberControl
			name="material-self-light-strength"
			label="Self light strength"
			description="Weights reflected light and transmission from this Item’s own source. Does not change light cast onto other Items."
			min={0}
			max={4}
			step={0.05}
			value={value.strength}
			onChangeFn={(strength) =>
				onChangeFn({
					...value,
					strength,
				})
			}
		/>
	</StudioRootCard>
);

const EmissiveFields = ({
	value: emissive,
	onChangeFn,
}: {
	readonly value: NonNullable<MaterialSchema.Type["emissive"]>;
	readonly onChangeFn: (emissive: NonNullable<MaterialSchema.Type["emissive"]>) => void;
}) => (
	<StudioRootCard dataUi="StudioFormCard">
		<MaterialMapField
			label="Emissive map"
			description="The map supplies emission color; black and transparent areas do not glow. Without a map, Color covers the base Artwork silhouette. Emission and bloom remain visible without ambient light or an Item light source."
			artworkUid={emissive.artworkUid}
			onChangeFn={(artworkUid) =>
				onChangeFn({
					...emissive,
					artworkUid,
				})
			}
		/>
		<EmissionFields
			channel="emissive"
			value={emissive}
			onChangeFn={(change) =>
				onChangeFn({
					...emissive,
					...change,
				})
			}
		/>
	</StudioRootCard>
);

const GlowFields = ({
	value: glow,
	onChangeFn,
}: {
	readonly value: NonNullable<MaterialSchema.Type["glow"]>;
	readonly onChangeFn: (glow: NonNullable<MaterialSchema.Type["glow"]>) => void;
}) => (
	<StudioRootCard dataUi="StudioFormCard">
		<MaterialMapField
			label="Glow map"
			optional={false}
			artworkUid={glow.artworkUid}
			description="Independent light image, including beyond the base Artwork silhouette. Black and transparent areas do not glow. It overlays world Items without casting shadows or lighting the Board and nearby Items."
			onChangeFn={(artworkUid) =>
				onChangeFn({
					...glow,
					artworkUid: artworkUid ?? 0,
				})
			}
		/>
		<StudioNumberControl
			name="material-glow-scale"
			label="Glow scale"
			description="Size of the Glow canvas relative to the base Artwork. 1 keeps its size; 2 doubles it. Enlarges the rays and their bloom around the canvas center; use Offset to align their origin."
			min={0.25}
			max={8}
			step={0.05}
			value={glow.scale}
			onChangeFn={(scale) =>
				onChangeFn({
					...glow,
					scale,
				})
			}
		/>
		<div className="grid grid-cols-2 gap-5">
			<StudioNumberControl
				name="material-glow-offset-x"
				label="Offset X (%)"
				description="Horizontal offset in full Board tiles: 100% is one tile right, −100% one tile left. Independent of Artwork scale."
				min={-100}
				max={100}
				step={1}
				value={glow.offset.x}
				onChangeFn={(x) =>
					onChangeFn({
						...glow,
						offset: {
							...glow.offset,
							x,
						},
					})
				}
			/>
			<StudioNumberControl
				name="material-glow-offset-y"
				label="Offset Y (%)"
				description="Vertical offset in full Board tiles: 100% is one tile down, −100% one tile up. Independent of Artwork scale."
				min={-100}
				max={100}
				step={1}
				value={glow.offset.y}
				onChangeFn={(y) =>
					onChangeFn({
						...glow,
						offset: {
							...glow.offset,
							y,
						},
					})
				}
			/>
		</div>
		<EmissionFields
			channel="glow"
			value={glow}
			onChangeFn={(change) =>
				onChangeFn({
					...glow,
					...change,
				})
			}
		/>
	</StudioRootCard>
);

/** Settings of one enabled Material channel; enabling, disabling and defaults stay with the page. */
export const MaterialChannelFields = ({
	channel,
	material,
	editFn,
}: {
	readonly channel: MaterialChannel;
	readonly material: MaterialSchema.Type;
	readonly editFn: useStudioMaterialFormController.Output["editFn"];
}) => {
	const readChannelFieldsFn = <Channel extends MaterialChannel>(
		channel: Channel,
		renderFn: (value: NonNullable<MaterialSchema.Type[Channel]>) => ReactElement,
	) => {
		const value = material[channel];
		return value === undefined ? null : renderFn(value);
	};
	return match(channel)
		.with("normal", (channel) =>
			readChannelFieldsFn(channel, (value) => (
				<NormalFields
					value={value}
					onChangeFn={(normal) =>
						editFn({
							normal,
						})
					}
				/>
			)),
		)
		.with("translucency", (channel) =>
			readChannelFieldsFn(channel, (value) => (
				<TranslucencyFields
					value={value}
					onChangeFn={(translucency) =>
						editFn({
							translucency,
						})
					}
				/>
			)),
		)
		.with("selfLight", (channel) =>
			readChannelFieldsFn(channel, (value) => (
				<SelfLightFields
					value={value}
					onChangeFn={(selfLight) =>
						editFn({
							selfLight,
						})
					}
				/>
			)),
		)
		.with("emissive", (channel) =>
			readChannelFieldsFn(channel, (value) => (
				<EmissiveFields
					value={value}
					onChangeFn={(emissive) =>
						editFn({
							emissive,
						})
					}
				/>
			)),
		)
		.with("glow", (channel) =>
			readChannelFieldsFn(channel, (value) => (
				<GlowFields
					value={value}
					onChangeFn={(glow) =>
						editFn({
							glow,
						})
					}
				/>
			)),
		)
		.otherwise((channel) =>
			readChannelFieldsFn(channel, (value) => (
				<ScalarMapFields
					channel={channel}
					value={value}
					onChangeFn={(value) =>
						editFn({
							[channel]: value,
						})
					}
				/>
			)),
		);
};

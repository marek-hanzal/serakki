// long-file: 545 lines; one enabled-channel editor: every channel's controls patch the same Material draft through the shared map reference, scalar and emission settings controls.
import type { ReactElement } from "react";
import { match } from "ts-pattern";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import type { MaterialEditSection } from "~studio/material-authoring/type/MaterialEditSection";
import { MaterialMapField } from "~studio/material-authoring/ui/MaterialMapField";
import type { useStudioMaterialFormController } from "~studio/material-authoring/ui/useStudioMaterialFormController";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";

type MaterialChannel = Exclude<MaterialEditSection, "artwork">;

const scalarMapShape = MaterialSchema.shape.roughness.unwrap().shape;
const normalShape = MaterialSchema.shape.normal.unwrap().shape;
const translucencyShape = MaterialSchema.shape.translucency.unwrap().shape;
const selfLightShape = MaterialSchema.shape.selfLight.unwrap().shape;
const emissiveShape = MaterialSchema.shape.emissive.unwrap().shape;
const glowShape = MaterialSchema.shape.glow.unwrap().shape;

/** Studio shows some schema fractions in ‰ or %; their schema bounds convert with the value. */
const scaleBoundFn = (bound: number | undefined, scale: number) =>
	bound === undefined ? undefined : bound * scale;

const radiusMeta = readFieldMetaFn(translucencyShape.radius);
const selfLightMeta = {
	x: readFieldMetaFn(selfLightShape.x),
	y: readFieldMetaFn(selfLightShape.y),
};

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
			field={MaterialSchema.shape[channel]}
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
			field={scalarMapShape.factor}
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
			field={MaterialSchema.shape.normal}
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
				field={normalShape.strength}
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
				field={normalShape.influence}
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
}) => {
	const fields = channel === "emissive" ? emissiveShape : glowShape;
	return (
		<div className="grid grid-cols-2 gap-5">
			<StudioValueField
				label="Color"
				field={fields.color}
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
				field={fields.intensity}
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
				field={fields.bloom.shape.intensity}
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
				field={fields.bloom.shape.radius}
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
};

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
				field={translucencyShape.artworkUid}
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
				field={translucencyShape.thicknessArtworkUid}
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
						0.05,
					],
					[
						"density",
						"Thickness attenuation",
						0.1,
					],
				] as const
			).map(([key, label, step]) => (
				<StudioNumberControl
					key={key}
					name={`material-translucency-${key}`}
					label={label}
					field={translucencyShape[key]}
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
				description={radiusMeta.description}
				min={scaleBoundFn(radiusMeta.min, 1000)}
				max={scaleBoundFn(radiusMeta.max, 1000)}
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
			).map((axis) => {
				const meta = selfLightMeta[axis];
				return (
					<StudioNumberControl
						key={axis}
						name={`material-self-light-${axis}`}
						label={`Item light ${axis.toUpperCase()} (%)`}
						description={meta.description}
						min={scaleBoundFn(meta.min, 100)}
						max={scaleBoundFn(meta.max, 100)}
						step={0.1}
						value={Math.round(value[axis] * 1000) / 10}
						onChangeFn={(position) =>
							onChangeFn({
								...value,
								[axis]: Math.round(position * 10) / 1000,
							})
						}
					/>
				);
			})}
		</div>
		<StudioNumberControl
			name="material-self-light-strength"
			label="Self light strength"
			field={selfLightShape.strength}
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
			field={emissiveShape.artworkUid}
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
			field={glowShape.artworkUid}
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
			field={glowShape.scale}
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
				field={glowShape.offset.shape.x}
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
				field={glowShape.offset.shape.y}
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

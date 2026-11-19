import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Blend, CloudSun, Droplets, Gem, Lightbulb, Mountain, PowerOff } from "lucide-react";
import { type ReactElement, useState } from "react";
import { match } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { MaterialHelp } from "~studio/material-authoring/ui/MaterialHelp";
import { MaterialPreview } from "~studio/material-authoring/ui/MaterialPreview";
import { useStudioMaterialFormController } from "~studio/material-authoring/ui/useStudioMaterialFormController";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { LinkButton } from "~studio/ui/ui/LinkButton";
import { PrimaryButton } from "~studio/ui/ui/PrimaryButton";
import { Tooltip } from "~studio/ui/ui/Tooltip";
import { Status } from "~studio/ui/ui/Status";

const sectionOptions = [
	{
		label: "Artwork",
		value: "artwork",
		shortcut: "a",
	},
	{
		label: "Normals",
		value: "normal",
		shortcut: "n",
	},
	{
		label: "Roughness",
		value: "roughness",
		shortcut: "r",
	},
	{
		label: "Metallic",
		value: "metallic",
		shortcut: "m",
	},
	{
		label: "Specular",
		value: "specular",
		shortcut: "s",
	},
	{
		label: "Translucency",
		value: "translucency",
		shortcut: "t",
	},
	{
		label: "Self light",
		value: "selfLight",
		shortcut: "l",
	},
	{
		label: "Emissive",
		value: "emissive",
		shortcut: "e",
	},
	{
		label: "Glow",
		value: "glow",
		shortcut: "g",
	},
	{
		label: "Delete",
		value: "delete",
		shortcut: "d",
	},
] as const;

const channelPresentation = {
	normal: {
		icon: Mountain,
		title: "Give this surface depth with a normal map.",
		description:
			"The map changes how light follows the surface. Without it, the Artwork stays flat.",
	},
	roughness: {
		icon: Droplets,
		title: "Control how broadly this surface reflects light.",
		description: "Use a constant or a grayscale map, from smooth to rough.",
	},
	metallic: {
		icon: Gem,
		title: "Give this surface a metallic reflection.",
		description:
			"Use a constant or a grayscale map to choose which areas reflect the Artwork color as metal.",
	},
	specular: {
		icon: Blend,
		title: "Add reflected highlights to this surface.",
		description: "Use a constant or a grayscale map to control dielectric reflections.",
	},
	translucency: {
		icon: Droplets,
		title: "Let light pass through thin parts.",
		description:
			"Choose a transmission mask and a thickness map to scatter incident light through the surface.",
	},
	selfLight: {
		icon: Lightbulb,
		title: "Illuminate this surface with its own light.",
		description:
			"Position the Item’s existing light on the Artwork. Works with opaque surfaces and optional Translucency; requires Item Lighting.",
	},
	emissive: {
		icon: Lightbulb,
		title: "Let this surface glow in the dark.",
		description:
			"Add visible emission and bloom. Item Lighting separately controls light cast onto the Board and nearby Items.",
	},
	glow: {
		icon: Lightbulb,
		title: "Glow is disabled",
		description: undefined,
	},
} as const;

const scalarDefaults = {
	roughness: 0.65,
	metallic: 0,
	specular: 1,
} as const;

const scalarDescription = {
	roughness: "Black is smooth; white is rough. Roughness spreads reflected highlights.",
	metallic:
		"Black is dielectric; white is metal. Metal reflections take their color from the base Artwork.",
	specular:
		"Dielectric reflection strength: black removes reflection; white gives the standard reflection. Metals use the base Artwork color.",
} as const;

const MapFields = ({
	label,
	description,
	artworkUid,
	optional = true,
	onChangeFn,
}: {
	readonly label: string;
	readonly description?: string;
	readonly artworkUid: number | undefined;
	readonly optional?: boolean;
	readonly onChangeFn: (artworkUid: number | undefined) => void;
}) => (
	<ResourceReferenceControl
		resourceType="artwork"
		label={label}
		clearLabel={optional ? "Clear" : undefined}
		description={description}
		emptyLabel="No Artwork found"
		optional={optional}
		value={artworkUid ?? 0}
		onChangeFn={(uid) => onChangeFn(uid || undefined)}
	/>
);

const ScalarMapFields = ({
	channel,
	value,
	onChangeFn,
}: {
	readonly channel: "roughness" | "metallic" | "specular";
	readonly value: NonNullable<MaterialSchema.Type["roughness"]>;
	readonly onChangeFn: (value: NonNullable<MaterialSchema.Type["roughness"]>) => void;
}) => (
	<StudioFormCard>
		<MapFields
			label={`${sectionOptions.find(({ value }) => value === channel)?.label} map`}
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
	</StudioFormCard>
);

const NormalFields = ({
	value,
	onChangeFn,
}: {
	readonly value: NonNullable<MaterialSchema.Type["normal"]>;
	readonly onChangeFn: (value: NonNullable<MaterialSchema.Type["normal"]>) => void;
}) => (
	<StudioFormCard>
		<MapFields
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
	</StudioFormCard>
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
		<StudioFormCard>
			<MapFields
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
			<MapFields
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
		</StudioFormCard>
	);
};

const SelfLightFields = ({
	value,
	onChangeFn,
}: {
	readonly value: NonNullable<MaterialSchema.Type["selfLight"]>;
	readonly onChangeFn: (value: NonNullable<MaterialSchema.Type["selfLight"]>) => void;
}) => (
	<StudioFormCard>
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
	</StudioFormCard>
);

const EmissiveFields = ({
	value: emissive,
	onChangeFn,
}: {
	readonly value: NonNullable<MaterialSchema.Type["emissive"]>;
	readonly onChangeFn: (emissive: NonNullable<MaterialSchema.Type["emissive"]>) => void;
}) => (
	<StudioFormCard>
		<MapFields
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
	</StudioFormCard>
);

const GlowFields = ({
	value: glow,
	onChangeFn,
}: {
	readonly value: NonNullable<MaterialSchema.Type["glow"]>;
	readonly onChangeFn: (glow: NonNullable<MaterialSchema.Type["glow"]>) => void;
}) => (
	<StudioFormCard>
		<MapFields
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
	</StudioFormCard>
);

/** Surface tabs share one revision-pinned Material draft. */
export const StudioMaterialForm = createClientOnlyFn(
	(props: useStudioMaterialFormController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioMaterialFormController(props);
		const [section, setSectionFn] =
			useState<(typeof sectionOptions)[number]["value"]>("artwork");
		const material = controller.material;
		const readChannelSectionFn = <Channel extends keyof typeof channelPresentation>(
			channel: Channel,
			renderFn: (value: NonNullable<MaterialSchema.Type[Channel]>) => ReactElement,
		) => {
			const value = material[channel];
			return {
				section: channel,
				fields: value === undefined ? undefined : renderFn(value),
			};
		};
		const activeSection = match(section)
			.with("artwork", (section) => ({
				section,
				fields: undefined,
			}))
			.with("delete", (section) => ({
				section,
				fields: undefined,
			}))
			.with("normal", (channel) =>
				readChannelSectionFn(channel, (value) => (
					<NormalFields
						value={value}
						onChangeFn={(normal) =>
							controller.editFn({
								normal,
							})
						}
					/>
				)),
			)
			.with("translucency", (channel) =>
				readChannelSectionFn(channel, (value) => (
					<TranslucencyFields
						value={value}
						onChangeFn={(translucency) =>
							controller.editFn({
								translucency,
							})
						}
					/>
				)),
			)
			.with("selfLight", (channel) =>
				readChannelSectionFn(channel, (value) => (
					<SelfLightFields
						value={value}
						onChangeFn={(selfLight) =>
							controller.editFn({
								selfLight,
							})
						}
					/>
				)),
			)
			.with("emissive", (channel) =>
				readChannelSectionFn(channel, (value) => (
					<EmissiveFields
						value={value}
						onChangeFn={(emissive) =>
							controller.editFn({
								emissive,
							})
						}
					/>
				)),
			)
			.with("glow", (channel) =>
				readChannelSectionFn(channel, (value) => (
					<GlowFields
						value={value}
						onChangeFn={(glow) =>
							controller.editFn({
								glow,
							})
						}
					/>
				)),
			)
			.otherwise((channel) =>
				readChannelSectionFn(channel, (value) => (
					<ScalarMapFields
						channel={channel}
						value={value}
						onChangeFn={(value) =>
							controller.editFn({
								[channel]: value,
							})
						}
					/>
				)),
			);
		const enabledChannel =
			activeSection.fields === undefined ? undefined : activeSection.section;
		const enableChannelFn = (channel: keyof typeof channelPresentation) => {
			match(channel)
				.with("normal", () =>
					controller.editFn({
						normal: {
							artworkUid: 0,
							strength: 1,
							influence: 0.6,
						},
					}),
				)
				.with("translucency", () =>
					controller.editFn({
						translucency: {
							artworkUid: 0,
							thicknessArtworkUid: 0,
							strength: 1.1,
							density: 2,
							radius: 0.013,
						},
					}),
				)
				.with("selfLight", () =>
					controller.editFn({
						selfLight: {
							x: 0.5,
							y: 0.5,
							strength: 1,
						},
					}),
				)
				.with("emissive", () =>
					controller.editFn({
						emissive: {
							color: "#FFFFFF",
							intensity: 1,
							bloom: {
								intensity: 0.5,
								radius: 0.2,
							},
						},
					}),
				)
				.with("glow", () =>
					controller.editFn({
						glow: {
							scale: 1,
							artworkUid: 0,
							color: "#FFFFFF",
							intensity: 1,
							offset: {
								x: 0,
								y: 0,
							},
							bloom: {
								intensity: 0.5,
								radius: 0.2,
							},
						},
					}),
				)
				.otherwise((scalar) =>
					controller.editFn({
						[scalar]: {
							factor: scalarDefaults[scalar],
						},
					}),
				);
		};
		const blockers = readMaterialUsagesFn(project.config).filter(
			(usage) => usage.materialUid === material.uid,
		);
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		const previewMaps = match(section)
			.with("artwork", () => [
				{
					label: "Base Artwork",
					artworkUid: material.artworkUid,
				},
			])
			.with("delete", () => [])
			.with("selfLight", () => [
				{
					label: "Source canvas",
					artworkUid: material.artworkUid,
				},
			])
			.with("translucency", () => [
				{
					label: "Transmission mask",
					artworkUid: material.translucency?.artworkUid,
				},
				{
					label: "Thickness map",
					artworkUid: material.translucency?.thicknessArtworkUid,
				},
			])
			.otherwise((channel) => [
				{
					label: `${sectionOptions.find(({ value }) => value === channel)?.label} map`,
					artworkUid: material[channel]?.artworkUid,
				},
			]);
		const previewVisible = section === "artwork" || enabledChannel !== undefined;
		return (
			<StudioFormSectionPage
				draft={controller}
				leading={
					<StudioHistoryBackButton
						from={studioEntry}
						to="./materials"
						params={{
							projectId: project.projectId,
						}}
					/>
				}
				title={
					<StudioSectionTitle
						section="Material"
						name={props.material?.title ?? "New"}
					/>
				}
				secondaryNavigation={
					<StudioSectionBar
						help={<StudioPageHelp {...MaterialHelp} />}
						actions={
							enabledChannel === undefined ? undefined : (
								<Tooltip content="Removes this channel’s map and settings. Enable starts from its defaults. Save keeps the removal; Discard restores the saved Material.">
									<LinkButton
										data-action={`disable material ${enabledChannel}`}
										data-ui="MaterialChannelDisable"
										className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
										disabled={disabled}
										onClick={() =>
											controller.editFn({
												[enabledChannel]: undefined,
											})
										}
									>
										<PowerOff className="size-4" />
										Disable
									</LinkButton>
								</Tooltip>
							)
						}
					>
						<StudioSectionShortcutNavigation
							dataUi="MaterialSection"
							value={section}
							onChangeFn={setSectionFn}
							enabled={!disabled}
							options={sectionOptions.filter(
								({ value }) => value !== "delete" || !controller.isNew,
							)}
						/>
					</StudioSectionBar>
				}
				rootCard={false}
				layout="workspace"
				contentMode="viewport"
			>
				<fieldset
					disabled={disabled}
					className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 pt-6"
					data-ui="StudioMaterialForm"
				>
					{section === "delete" ? null : (
						<StudioFormSectionDivider
							title={
								sectionOptions.find(({ value }) => value === section)?.label ??
								"Material"
							}
						/>
					)}
					{controller.validationError !== undefined ? (
						<p className="text-danger">{controller.validationError}</p>
					) : null}
					<MaterialPreview
						material={material}
						maps={previewMaps}
						enabled={previewVisible}
						fullWidth={activeSection.section === "delete"}
					>
						{activeSection.section === "delete" ? (
							<StudioDeleteSection
								dataUi="MaterialDeleteSection"
								entity="material"
								blockedCount={blockers.length}
								description={
									blockers.length > 0
										? "Change these Item or Atmosphere background assignments first."
										: "The Material definition will be removed. Its Artwork stays in the project library."
								}
								confirmation={{
									actionName: `delete material ${material.uid}`,
									name: props.material?.title || String(material.uid),
									disabled,
									pending: controller.pending,
									onConfirmFn: () => void controller.deleteFn(),
								}}
							>
								{blockers.length === 0
									? undefined
									: blockers.map((usage) =>
											match(usage)
												.with(
													{
														kind: "item",
													},
													({ path, ownerUid, title }) => {
														const item =
															project.config.itemById.get(ownerUid);
														return (
															<StudioReferenceRow
																key={path.join(":")}
																title={title}
																detail="Artwork"
																leading={
																	item ===
																	undefined ? undefined : (
																		<StudioItemThumbnail
																			materialUid={
																				item.artwork
																					.materialUid
																			}
																			size="sm"
																		/>
																	)
																}
																link={{
																	"data-action": `open item ${ownerUid} artwork`,
																	from: studioEntry,
																	to: "./items/$itemUid/detail/$sectionId",
																	params: {
																		projectId:
																			project.projectId,
																		itemUid: ownerUid,
																		sectionId: "artwork",
																	},
																}}
															/>
														);
													},
												)
												.with(
													{
														kind: "atmosphere",
													},
													({ path, ownerUid }) => {
														const atmosphere =
															project.config.atmospheres.find(
																({ uid }) => uid === ownerUid,
															);
														const index = path[4];
														const phase =
															typeof index === "number"
																? atmosphere?.lighting.phases[index]
																: undefined;
														return (
															<StudioReferenceRow
																key={path.join(":")}
																title={
																	atmosphere?.title ?? ownerUid
																}
																detail={
																	phase === undefined
																		? "Background"
																		: `${phase.title} · Background`
																}
																leading={
																	<CloudSun className="size-5 text-accent" />
																}
																link={{
																	"data-action": `open atmosphere ${ownerUid}`,
																	from: studioEntry,
																	to: "./atmospheres/$atmosphereUid/detail",
																	params: {
																		projectId:
																			project.projectId,
																		atmosphereUid: ownerUid,
																	},
																}}
															/>
														);
													},
												)
												.exhaustive(),
										)}
							</StudioDeleteSection>
						) : (
							match(activeSection)
								.with(
									{
										section: "artwork",
									},
									() => (
										<StudioFormCard>
											<StudioTextControl
												name="material-title"
												label="Name"
												error={controller.titleError}
												value={material.title}
												onChangeFn={(title) =>
													controller.editFn({
														title,
													})
												}
											/>
											<MapFields
												label="Base Artwork"
												description="Every surface map must match this Artwork’s canvas and surface placement."
												optional={false}
												artworkUid={material.artworkUid}
												onChangeFn={(artworkUid) =>
													controller.editFn({
														artworkUid: artworkUid ?? 0,
													})
												}
											/>
										</StudioFormCard>
									),
								)
								.otherwise(({ section: channel, fields }) => (
									<StudioCapabilityTransition
										key={channel}
										enabled={fields !== undefined}
									>
										{fields ?? (
											<Status
												dataUi="MaterialChannelDisabled"
												icon={channelPresentation[channel].icon}
												size="large"
												variant="flat"
												title={channelPresentation[channel].title}
												description={
													channelPresentation[channel].description
												}
												action={
													<PrimaryButton
														data-action={`enable material ${channel}`}
														disabled={disabled}
														onClick={() => enableChannelFn(channel)}
													>
														Enable
													</PrimaryButton>
												}
											/>
										)}
									</StudioCapabilityTransition>
								))
						)}
					</MaterialPreview>
				</fieldset>
			</StudioFormSectionPage>
		);
	},
);

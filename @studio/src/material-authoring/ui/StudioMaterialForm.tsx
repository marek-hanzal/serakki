// long-file: 363 lines; one Material Edit page: routed section navigation, channel enable and disable with their starting values and the active section's fields share one selected section and one draft.
import type { MaterialEditSection } from "~studio/material-authoring/type/MaterialEditSection";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { useNavigate } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Blend, Droplets, Gem, Lightbulb, Mountain, PowerOff } from "lucide-react";
import { useState } from "react";
import { match } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import { MaterialChannelFields } from "~studio/material-authoring/ui/MaterialChannelFields";
import { MaterialHelp } from "~studio/material-authoring/ui/MaterialHelp";
import { MaterialMapField } from "~studio/material-authoring/ui/MaterialMapField";
import { MaterialPreview } from "~studio/material-authoring/ui/MaterialPreview";
import { useStudioMaterialFormController } from "~studio/material-authoring/ui/useStudioMaterialFormController";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Tooltip } from "~/primitive/ui/Tooltip";
import { Status } from "~/primitive/ui/Status";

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

const editSections = MaterialSectionOptions.filter((option) => option.value !== "delete");

interface StudioMaterialFormProps extends useStudioMaterialFormController.Props {
	readonly section?: MaterialEditSection;
}

/** Surface tabs share one revision-pinned Material draft; a saved Material keeps its tab in the route. */
export const StudioMaterialForm = createClientOnlyFn((props: StudioMaterialFormProps) => {
	const project = useStudioProject();
	const navigation = useStudioShellNavigation();
	const navigate = useNavigate();
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: JSON.stringify([
			"material-form",
			props.materialUid,
		]),
	});
	const [creationSection, setCreationSectionFn] = useState<MaterialEditSection>("artwork");
	const section = props.section ?? creationSection;
	const controller = useStudioMaterialFormController({
		...props,
		section,
	});
	const material = controller.material;
	const activeSection = match(section)
		.with("artwork", (section) => ({
			section,
			fields: undefined,
		}))
		.otherwise((channel) => ({
			section: channel,
			fields:
				material[channel] === undefined ? undefined : (
					<MaterialChannelFields
						channel={channel}
						material={material}
						editFn={controller.editFn}
					/>
				),
		}));
	const enabledChannel = activeSection.fields === undefined ? undefined : activeSection.section;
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
	const disabled = controller.pending || controller.missing || !navigation.enabled;
	const openSectionFn = (section: MaterialEditSection) => {
		if (disabled || !canActFn()) return;
		if (props.materialUid === undefined) {
			setCreationSectionFn(section);
			return;
		}
		void navigate({
			to: "/studio/$projectId/materials/$materialUid/form",
			params: {
				projectId: project.projectId,
				materialUid: material.uid,
			},
			search: {
				section,
			},
			replace: true,
		});
	};
	return (
		<StudioFormSectionPage
			draft={controller}
			leading={
				controller.isNew ? (
					<StudioHistoryBackButton
						to="/studio/$projectId/materials"
						params={{
							projectId: project.projectId,
						}}
					/>
				) : (
					<StudioHistoryBackButton
						to="/studio/$projectId/materials/$materialUid/detail"
						params={{
							projectId: project.projectId,
							materialUid: material.uid,
						}}
						search={{
							section,
						}}
					/>
				)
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
						onChangeFn={openSectionFn}
						enabled={!disabled}
						options={editSections}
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
				<FormSectionDivider
					title={
						MaterialSectionOptions.find(({ value }) => value === section)?.label ??
						"Material"
					}
				/>
				{controller.validationError !== undefined ? (
					<p className="text-danger">{controller.validationError}</p>
				) : null}
				<MaterialPreview
					material={material}
					section={section}
				>
					{match(activeSection)
						.with(
							{
								section: "artwork",
							},
							() => (
								<StudioRootCard dataUi="StudioFormCard">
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
									<MaterialMapField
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
								</StudioRootCard>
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
										description={channelPresentation[channel].description}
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
						))}
				</MaterialPreview>
			</fieldset>
		</StudioFormSectionPage>
	);
});

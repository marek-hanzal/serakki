// long-file: 372 lines; one Material page: section navigation, channel enable and disable with their starting values, preview maps and the active section share one selected section and one draft.
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Blend, Droplets, Gem, Lightbulb, Mountain, PowerOff } from "lucide-react";
import { useState } from "react";
import { match } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import { MaterialChannelFields } from "~studio/material-authoring/ui/MaterialChannelFields";
import { MaterialDeleteSection } from "~studio/material-authoring/ui/MaterialDeleteSection";
import { MaterialHelp } from "~studio/material-authoring/ui/MaterialHelp";
import { MaterialMapField } from "~studio/material-authoring/ui/MaterialMapField";
import { MaterialPreview } from "~studio/material-authoring/ui/MaterialPreview";
import { useStudioMaterialFormController } from "~studio/material-authoring/ui/useStudioMaterialFormController";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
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

/** Surface tabs share one revision-pinned Material draft. */
export const StudioMaterialForm = createClientOnlyFn(
	(props: useStudioMaterialFormController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioMaterialFormController(props);
		const [section, setSectionFn] =
			useState<(typeof MaterialSectionOptions)[number]["value"]>("artwork");
		const material = controller.material;
		const activeSection = match(section)
			.with("artwork", (section) => ({
				section,
				fields: undefined,
			}))
			.with("delete", (section) => ({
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
					label: `${MaterialSectionOptions.find(({ value }) => value === channel)?.label} map`,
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
							options={MaterialSectionOptions.filter(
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
						<FormSectionDivider
							title={
								MaterialSectionOptions.find(({ value }) => value === section)
									?.label ?? "Material"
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
							<MaterialDeleteSection
								materialUid={material.uid}
								name={props.material?.title || String(material.uid)}
								disabled={disabled}
								pending={controller.pending}
								onConfirmFn={() => void controller.deleteFn()}
							/>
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

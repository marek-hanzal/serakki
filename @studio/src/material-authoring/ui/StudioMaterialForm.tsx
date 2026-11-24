// long-file: 307 lines; one Material Edit page: routed section navigation, channel enable and disable with their starting values and the active section's fields share one selected section and one draft.
import type { MaterialEditSection } from "~studio/material-authoring/type/MaterialEditSection";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { useNavigate } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { PowerOff } from "lucide-react";
import { match } from "ts-pattern";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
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
import { Tooltip } from "~/primitive/ui/Tooltip";
import { DisabledCapabilityStatus } from "~studio/studio-control/ui/DisabledCapabilityStatus";

const scalarDefaults = {
	roughness: 0.65,
	metallic: 0,
	specular: 1,
} as const;

const editSections = MaterialSectionOptions.filter((option) => option.value !== "delete");

interface StudioMaterialFormProps extends useStudioMaterialFormController.Props {
	readonly section: MaterialEditSection;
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
	const { section } = props;
	const controller = useStudioMaterialFormController(props);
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
	const enableChannelFn = (channel: Exclude<MaterialEditSection, "artwork">) => {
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
	const sectionLabel =
		MaterialSectionOptions.find(({ value }) => value === section)?.label ?? "Material";
	const disabled = controller.pending || controller.missing || !navigation.enabled;
	const openSectionFn = (section: MaterialEditSection) => {
		if (disabled || !canActFn()) return;
		void (controller.isNew
			? navigate({
					to: "/studio/$projectId/materials/new",
					params: {
						projectId: project.projectId,
					},
					search: {
						section,
					},
					replace: true,
				})
			: navigate({
					to: "/studio/$projectId/materials/$materialUid/form",
					params: {
						projectId: project.projectId,
						materialUid: material.uid,
					},
					search: {
						section,
					},
					replace: true,
				}));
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
				<FormSectionDivider title={sectionLabel} />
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
										field={MaterialSchema.shape.artworkUid}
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
									<DisabledCapabilityStatus
										data-action={`enable material ${channel}`}
										icon={PowerOff}
										title={`${sectionLabel} is disabled`}
										size="large"
										actionLabel="Enable"
										onEnableFn={() => {
											if (!disabled) enableChannelFn(channel);
										}}
									/>
								)}
							</StudioCapabilityTransition>
						))}
				</MaterialPreview>
			</fieldset>
		</StudioFormSectionPage>
	);
});

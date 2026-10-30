import { createClientOnlyFn } from "@tanstack/react-start";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { match } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { DetailReference } from "~/item-authoring/ui/DetailReference";
import { MaterialHelp } from "~/material-authoring/ui/MaterialHelp";
import { useStudioMaterialFormController } from "~/material-authoring/ui/useStudioMaterialFormController";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { DangerButton } from "~/ui/ui/DangerButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Status } from "~/ui/ui/Status";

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
		label: "Delete",
		value: "delete",
		shortcut: "d",
	},
] as const;

const scalarDescription = {
	roughness: "Black is smooth; white is rough. Roughness spreads reflected highlights.",
	metallic:
		"Black is dielectric; white is metal. Metal reflections take their color from the base Artwork.",
	specular:
		"Dielectric reflection strength: black removes reflection; white gives the standard reflection. Metals use the base Artwork color.",
} as const;

const MapFields = ({
	label,
	artworkUid,
	optional = true,
	onChangeFn,
}: {
	readonly label: string;
	readonly artworkUid: string | undefined;
	readonly optional?: boolean;
	readonly onChangeFn: (artworkUid: string | undefined) => void;
}) => (
	<div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-6">
		<div className="grid gap-3">
			<ResourceReferenceControl
				resourceType="artwork"
				label={label}
				emptyLabel="No Artwork found"
				optional={optional}
				value={artworkUid ?? ""}
				onChangeFn={(uid) => onChangeFn(uid || undefined)}
			/>
			{optional && artworkUid !== undefined ? (
				<LinkButton
					data-action={`remove ${label.toLowerCase()}`}
					className="justify-self-start"
					onClick={() => onChangeFn(undefined)}
				>
					Remove map
				</LinkButton>
			) : null}
		</div>
		<StudioResourceThumbnail
			resourceUid={artworkUid}
			size="xl"
		/>
	</div>
);

const ScalarMapFields = ({
	channel,
	value,
	onChangeFn,
}: {
	readonly channel: "roughness" | "metallic" | "specular";
	readonly value: MaterialSchema.Type["roughness"];
	readonly onChangeFn: (value: MaterialSchema.Type["roughness"]) => void;
}) => (
	<StudioFormCard>
		<p className="text-sm text-muted">{scalarDescription[channel]}</p>
		<MapFields
			label={`${sectionOptions.find(({ value }) => value === channel)?.label} map`}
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

/** The five surface tabs share one revision-pinned Material draft. */
export const StudioMaterialForm = createClientOnlyFn(
	(props: useStudioMaterialFormController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioMaterialFormController(props);
		const [section, setSectionFn] =
			useState<(typeof sectionOptions)[number]["value"]>("artwork");
		const material = controller.material;
		const blockers = [
			...project.config.itemById.values(),
		].filter((item) => item.artwork.default.includes(material.uid));
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		return (
			<StudioFormSectionPage
				help={MaterialHelp}
				confirmation={controller.confirmation}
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
					<h1 className="text-xl font-semibold">
						{props.material?.title ?? "New material"}
					</h1>
				}
				secondaryNavigation={
					<StudioSectionBar>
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
				discardFn={async () => controller.discardFn()}
				discardLetterEnabled={controller.isNew}
				saveEnabled={controller.dirty && controller.canSave && !disabled}
				saveFn={controller.saveFn}
				saving={controller.pending}
				error={controller.error}
				notice={controller.missing ? <StudioDraftUnavailableNotice /> : undefined}
				rootCard={false}
			>
				<fieldset
					disabled={disabled}
					className="grid min-w-0 gap-4"
					data-ui="StudioMaterialForm"
				>
					{controller.dirty && controller.validationError !== undefined ? (
						<p className="text-danger">{controller.validationError}</p>
					) : null}
					{match(section)
						.with("artwork", () => (
							<StudioFormCard>
								<StudioTextControl
									name="material-title"
									label="Name"
									value={material.title}
									onChangeFn={(title) =>
										controller.editFn({
											title,
										})
									}
								/>
								<MapFields
									label="Base Artwork"
									optional={false}
									artworkUid={material.artworkUid}
									onChangeFn={(artworkUid) =>
										controller.editFn({
											artworkUid: artworkUid ?? "",
										})
									}
								/>
								<p className="text-sm text-muted">
									Every map must match this Artwork’s canvas and surface
									placement.
								</p>
							</StudioFormCard>
						))
						.with("normal", () => (
							<StudioFormCard>
								<MapFields
									label="Normal map"
									artworkUid={material.normal?.artworkUid}
									onChangeFn={(artworkUid) =>
										controller.editFn({
											normal:
												artworkUid === undefined
													? undefined
													: {
															strength:
																material.normal?.strength ?? 1,
															influence:
																material.normal?.influence ?? 0.6,
															artworkUid,
														},
										})
									}
								/>
								<p className="text-sm text-muted">
									+X right, +Y up, +Z toward the camera. Without a normal map this
									surface uses flat lighting.
								</p>
								{material.normal === undefined ? null : (
									<div className="grid grid-cols-2 gap-5">
										<StudioNumberControl
											name="material-normal-strength"
											label="Strength"
											description="Surface relief: 0 flat, 1 original, 2 exaggerated."
											min={0}
											max={2}
											step={0.05}
											value={material.normal.strength}
											onChangeFn={(strength) => {
												if (material.normal !== undefined)
													controller.editFn({
														normal: {
															...material.normal,
															strength,
														},
													});
											}}
										/>
										<StudioNumberControl
											name="material-normal-influence"
											label="Influence"
											description="Blend from flat lighting (0) to full normal response (1)."
											min={0}
											max={1}
											step={0.05}
											value={material.normal.influence}
											onChangeFn={(influence) => {
												if (material.normal !== undefined)
													controller.editFn({
														normal: {
															...material.normal,
															influence,
														},
													});
											}}
										/>
									</div>
								)}
							</StudioFormCard>
						))
						.with("delete", () => (
							<section
								className="grid gap-3"
								data-ui="MaterialDeleteSection"
							>
								<Status
									icon={blockers.length > 0 ? ShieldAlert : ShieldCheck}
									size="large"
									variant="flat"
									title={
										blockers.length > 0
											? "This material cannot be deleted yet"
											: "This material can be deleted"
									}
									description={
										blockers.length > 0
											? "Assign different Materials to these Items first."
											: "The Material definition will be removed. Its Artwork stays in the project library."
									}
									action={
										blockers.length > 0 ? undefined : (
											<DangerButton
												data-action={`delete material ${material.uid}`}
												disabled={disabled}
												onClick={() => void controller.deleteFn()}
											>
												Delete
											</DangerButton>
										)
									}
								/>
								{blockers.map((item) => (
									<DetailReference
										key={item.uid}
										itemUid={item.uid}
										sectionId="artwork"
									/>
								))}
							</section>
						))
						.otherwise((channel) => (
							<ScalarMapFields
								channel={channel}
								value={material[channel]}
								onChangeFn={(value) =>
									controller.editFn({
										[channel]: value,
									})
								}
							/>
						))}
				</fieldset>
			</StudioFormSectionPage>
		);
	},
);

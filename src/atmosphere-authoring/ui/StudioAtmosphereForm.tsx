import { match } from "ts-pattern";
import { AtmosphereLightingFields } from "~/atmosphere-authoring/ui/AtmosphereLightingFields";
import { createClientOnlyFn } from "@tanstack/react-start";
import { CloudSun, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useStudioAtmosphereFormController } from "~/atmosphere-authoring/ui/useStudioAtmosphereFormController";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";

/** Authors the reusable definition while Template references keep their own owner. */
export const StudioAtmosphereForm = createClientOnlyFn(
	(props: useStudioAtmosphereFormController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioAtmosphereFormController(props);
		const [section, setSectionFn] = useState<"general" | "lighting" | "delete">("general");
		const blockers =
			project.config.templates?.filter(
				({ atmosphereUid }) => atmosphereUid === controller.atmosphereUid,
			) ?? [];
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		return (
			<StudioFormSectionPage
				confirmation={controller.confirmation}
				leading={
					<StudioHistoryBackButton
						from={studioEntry}
						to="./atmospheres"
						params={{
							projectId: project.projectId,
						}}
					/>
				}
				title={
					<h1 className="text-xl font-semibold">
						{props.atmosphere?.title ?? "New atmosphere"}
					</h1>
				}
				secondaryNavigation={
					<StudioSectionBar>
						<StudioSectionShortcutNavigation
							dataUi="AtmosphereSection"
							value={section}
							onChangeFn={setSectionFn}
							enabled={!disabled}
							options={[
								{
									label: "General",
									value: "general",
									shortcut: "g",
								},
								{
									label: "Lighting",
									value: "lighting",
									shortcut: "l",
								},
								...(controller.isNew
									? []
									: [
											{
												label: "Delete",
												value: "delete" as const,
												shortcut: "d",
											},
										]),
							]}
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
				<div
					className="grid gap-4"
					data-ui="StudioAtmosphereForm"
				>
					{match(section)
						.with("general", () => (
							<StudioFormCard>
								<StudioTextControl
									name="atmosphere-title"
									label="Name"
									value={controller.title}
									readOnly={disabled}
									onChangeFn={controller.setTitleFn}
								/>
							</StudioFormCard>
						))
						.with("lighting", () => (
							<AtmosphereLightingFields
								value={controller.lighting}
								error={controller.lightingError}
								onChangeFn={controller.setLightingFn}
							/>
						))
						.with("delete", () => (
							<section
								className="grid gap-3"
								data-ui="AtmosphereDeleteSection"
							>
								<Status
									dataUi="AtmosphereDeleteState"
									size="large"
									variant="flat"
									icon={blockers.length > 0 ? ShieldAlert : ShieldCheck}
									title={
										blockers.length > 0
											? "This atmosphere cannot be deleted yet"
											: "This atmosphere can be deleted"
									}
									description={
										blockers.length > 0
											? "Assign a different Atmosphere to these Templates first."
											: "Deleting this atmosphere removes its definition from the project."
									}
									action={
										blockers.length > 0 ? undefined : (
											<DangerButton
												data-action={`delete atmosphere ${controller.atmosphereUid}`}
												disabled={disabled}
												onClick={() => void controller.deleteFn()}
											>
												Delete
											</DangerButton>
										)
									}
								/>
								{blockers.map((template) => (
									<ButtonLink
										key={template.uid}
										data-action={`edit template atmosphere ${template.uid}`}
										data-ui="AtmosphereDeleteBlocker"
										from={studioEntry}
										to="./templates/$templateUid/form/$sectionId"
										params={{
											projectId: project.projectId,
											templateUid: template.uid,
											sectionId: "atmosphere",
										}}
										className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
									>
										<CloudSun className="size-5 text-accent" />
										{template.title}
									</ButtonLink>
								))}
							</section>
						))
						.exhaustive()}
				</div>
			</StudioFormSectionPage>
		);
	},
);

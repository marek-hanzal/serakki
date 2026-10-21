import { createClientOnlyFn } from "@tanstack/react-start";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { Download, PackageCheck, PackagePlus } from "lucide-react";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioBuildMajorUpdateDialog } from "~/studio-build/ui/StudioBuildMajorUpdateDialog";
import { StudioBuildStatus } from "~/studio-build/ui/StudioBuildStatus";
import { StudioBuildValidation } from "~/studio-build/ui/StudioBuildValidation";
import { useStudioBuildController } from "~/studio-build/ui/useStudioBuildController";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { Button } from "~/ui/ui/Button";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";

const StudioBuildContent = () => {
	const entry = useStudioEntry();
	const controller = useStudioBuildController();
	const outputVersion =
		controller.artifact?.version ?? formatVersionFn(controller.project.version);
	const InstallIcon = controller.installAction === "update" ? PackageCheck : PackagePlus;
	const artifactSummary =
		controller.artifact === undefined
			? undefined
			: `build/ · ${formatByteSizeFn(controller.artifact.size)} · v${controller.artifact.version} · Serakki ${SerakkiAppVersion}`;
	return (
		<StudioSectionPage
			contentMode="viewport"
			header={
				<StudioSectionNavigation
					action={
						<StudioPageHelp
							content={<Mx label="Build help" />}
							title={<Tx label="Build" />}
						/>
					}
					leading={
						<StudioHistoryBackButton
							params={{
								projectId: controller.project.projectId,
							}}
							from={entry}
							to="./items/list"
						/>
					}
					title={
						<h1 className="text-xl font-semibold">
							<Tx label="Build" />
						</h1>
					}
				/>
			}
		>
			<section
				className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3"
				data-ui="StudioBuild"
			>
				<div className="shrink-0">
					<StudioBuildStatus
						buildFailure={controller.buildFailure}
						canBuild={controller.canBuild}
						pending={controller.buildPending}
						stale={controller.buildStatus === "stale"}
						version={controller.version}
						versionError={controller.versionError}
						onMajorChangeFn={controller.setMajorFn}
						onMinorChangeFn={controller.setMinorFn}
						onSuffixChangeFn={controller.setSuffixFn}
						onBuildFn={controller.buildFn}
					/>
				</div>
				{artifactSummary === undefined ? null : (
					<StudioRootCard
						className="gap-0"
						dataUi="StudioBuildOutput"
					>
						<h2 className="text-lg font-semibold">
							<Tx label="Build output" />
						</h2>
						<p className="mt-2 break-all text-sm text-muted">{artifactSummary}</p>
						<div className="mt-4 flex items-center gap-3">
							<PrimaryButton
								data-action={
									controller.installAction === "update"
										? "update game"
										: "install game"
								}
								className="shrink-0 whitespace-nowrap"
								data-ui="StudioBuildInstall"
								disabled={controller.installPending || !controller.installAvailable}
								cursorIntent={controller.installPending ? "progress" : undefined}
								onClick={controller.installArtifactFn}
							>
								<InstallIcon className="mr-2 size-4" />
								<Tx
									label={
										controller.installAction === "update" ? "Update" : "Install"
									}
								/>
							</PrimaryButton>
							{controller.saveArtifactFn === undefined ? null : (
								<Button
									data-action="save game build as"
									className="shrink-0 whitespace-nowrap border-transparent bg-transparent shadow-none hover:border-transparent hover:bg-surface-raised disabled:hover:bg-transparent"
									data-ui="StudioBuildSave"
									disabled={controller.savePending}
									cursorIntent={controller.savePending ? "progress" : undefined}
									onClick={controller.saveArtifactFn}
								>
									<Download className="mr-2 size-4" />
									<Tx label="Save as…" />
								</Button>
							)}
							{controller.installedPackageId === undefined ? null : (
								<p className="ml-auto min-w-0 truncate text-right text-sm text-success">
									<Tx label="Installed as" />{" "}
									<strong>{controller.installedPackageId}</strong>.
								</p>
							)}
						</div>
						{controller.saveError === undefined ? null : (
							<p className="mt-3 text-sm text-danger">{controller.saveError}</p>
						)}
						{controller.installError === undefined ? null : (
							<p className="mt-3 text-sm text-danger">{controller.installError}</p>
						)}
					</StudioRootCard>
				)}
				{controller.validationVisible && controller.diagnostics.length > 0 ? (
					<StudioBuildValidation
						diagnostics={controller.diagnostics}
						project={controller.project}
						version={outputVersion}
						onDismissFn={
							controller.artifact === undefined
								? undefined
								: controller.dismissValidationFn
						}
					/>
				) : null}
				{controller.installConfirmation === undefined ? null : (
					<StudioBuildMajorUpdateDialog
						confirmation={controller.installConfirmation}
						error={controller.installError}
						pending={controller.installPending}
						onCancelFn={controller.cancelInstallFn}
						onConfirmFn={controller.confirmInstallFn}
					/>
				)}
			</section>
		</StudioSectionPage>
	);
};
export const StudioProjectIdBuildView = createClientOnlyFn(() =>
	Option.isNone(RendererRuntime.runSync(Effect.serviceOption(StudioBuildRepository))) ? null : (
		<StudioBuildContent />
	),
);

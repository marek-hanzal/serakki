import { createClientOnlyFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "motion/react";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioBuildRepository } from "~/studio-build/service/StudioBuildRepository";
import { Download, PackageCheck, PackagePlus, RotateCcw } from "lucide-react";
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
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { DirectorySaveFeedback } from "~/browser/ui/DirectorySaveFeedback";

const StudioBuildContent = () => {
	const entry = useStudioEntry();
	const controller = useStudioBuildController();
	const outputVersion =
		controller.artifact?.version ?? formatVersionFn(controller.project.version);
	const InstallIcon = controller.installAction === "update" ? PackageCheck : PackagePlus;
	const artifactSummary =
		controller.artifact === undefined
			? undefined
			: `${formatByteSizeFn(controller.artifact.size)} · v${controller.artifact.version} · Serakki ${SerakkiAppVersion}`;
	const validationVisible = controller.validationVisible && controller.diagnostics.length > 0;
	const resultVisible =
		controller.artifact !== undefined || controller.buildFailure !== undefined;
	const result = resultVisible ? (
		<div
			className="grid justify-items-center gap-4"
			data-ui="StudioBuildOutput"
		>
			{artifactSummary === undefined ? null : (
				<p className="break-all text-sm text-muted">{artifactSummary}</p>
			)}
			<div className="flex items-center justify-center gap-8">
				{controller.artifact === undefined ? null : (
					<>
						{controller.artifact.contentHash === undefined ? null : (
							<PrimaryButton
								data-action={
									controller.installAction === "update"
										? "update game"
										: "install game"
								}
								className="gap-2 whitespace-nowrap"
								data-ui="StudioBuildInstall"
								disabled={controller.installPending || !controller.installAvailable}
								cursorIntent={controller.installPending ? "progress" : undefined}
								onClick={controller.installArtifactFn}
							>
								<InstallIcon className="size-4" />
								<Tx
									label={
										controller.installAction === "update" ? "Update" : "Install"
									}
								/>
							</PrimaryButton>
						)}
						{
							<LinkButton
								data-action="save game build as"
								className="inline-flex items-center gap-2 whitespace-nowrap"
								data-ui="StudioBuildSave"
								disabled={controller.savePending}
								cursorIntent={controller.savePending ? "progress" : undefined}
								onClick={controller.saveArtifactFn}
							>
								<Download className="size-4" />
								<Tx label="Save as…" />
							</LinkButton>
						}
					</>
				)}
				<LinkButton
					data-action="reset project build"
					className="inline-flex items-center gap-2 whitespace-nowrap"
					data-ui="StudioBuildReset"
					disabled={
						controller.buildPending ||
						controller.installPending ||
						controller.savePending
					}
					onClick={controller.resetFn}
				>
					<RotateCcw className="size-4" />
					<Tx label="Reset" />
				</LinkButton>
			</div>
			{controller.installedPackageId === undefined ? null : (
				<p className="text-sm text-success">
					<Tx label="Installed as" /> <strong>{controller.installedPackageId}</strong>.
				</p>
			)}
			{controller.saveError === undefined ? null : (
				<p className="text-sm text-danger">{controller.saveError}</p>
			)}
			{controller.installError === undefined ? null : (
				<p className="text-sm text-danger">{controller.installError}</p>
			)}
		</div>
	) : undefined;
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
				className="group/build relative flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3"
				{...readDataUiFn({
					dataUi: "StudioBuild",
					state: {
						result: resultVisible,
					},
				})}
			>
				<div className="grid shrink-0 grow place-items-center group-data-[ui-result=true]/build:grow-0">
					<motion.div
						className="w-full"
						initial={false}
						layout="position"
						layoutDependency={resultVisible}
						transition={{
							layout: {
								duration: 0.4,
								ease: [
									0.22,
									1,
									0.36,
									1,
								],
							},
						}}
					>
						<StudioBuildStatus
							result={result}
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
					</motion.div>
				</div>
				<AnimatePresence
					initial={false}
					mode="popLayout"
				>
					{validationVisible ? (
						<motion.div
							className="flex min-h-48 flex-1 flex-col"
							data-ui="StudioBuildResult"
							key="validation"
							initial={{
								opacity: 0,
								y: 12,
							}}
							animate={{
								opacity: 1,
								y: 0,
							}}
							exit={{
								opacity: 0,
								y: 12,
								pointerEvents: "none",
							}}
							transition={{
								duration: 0.24,
							}}
						>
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
						</motion.div>
					) : null}
				</AnimatePresence>
				<DirectorySaveFeedback
					state={controller.saveState}
					title={<Tx label="Saving your game…" />}
					successTitle={<Tx label="Saved. Now go show off." />}
					successPending={controller.installPending}
					successDescription={
						<Tx label="Your game is in the folder you picked, ready to play and share. Send it to a friend, put it through its paces, or just admire your handiwork. We won’t judge." />
					}
					onCancelFn={controller.cancelSaveFn}
					onCloseFn={controller.closeSaveFn}
				/>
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

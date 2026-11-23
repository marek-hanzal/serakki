import { Markdown } from "~/primitive/ui/Markdown";
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LoaderCircle, PackageCheck, TriangleAlert } from "lucide-react";
import type { useStudioBuildArtifactController } from "~studio/studio-build/ui/useStudioBuildArtifactController";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";
import type { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";

interface StudioBuildStatusProps {
	readonly result?: ReactNode;
	readonly buildFailure: useStudioBuildArtifactController.Failure | undefined;
	readonly canBuild: boolean;
	readonly pending: boolean;
	readonly stale: boolean;
	readonly version: VersionPartsSchema.Type;
	readonly versionError: string | undefined;
	readonly onBuildFn: () => void;
	readonly onMajorChangeFn: (value: number) => void;
	readonly onMinorChangeFn: (value: number) => void;
	readonly onSuffixChangeFn: (value: string) => void;
}

/** Swaps version intake for the completed build actions without replacing the Status surface. */
export const StudioBuildStatus = ({
	result,
	buildFailure,
	canBuild,
	pending,
	stale,
	version,
	versionError,
	onBuildFn,
	onMajorChangeFn,
	onMinorChangeFn,
	onSuffixChangeFn,
}: StudioBuildStatusProps) => {
	const requestedVersion = canBuild ? formatVersionFn(version) : "…";
	let title = `${stale ? "Build current project" : "Build"} v${requestedVersion}`;
	let description: ReactNode = (
		<Markdown>
			{stale
				? "Your project has moved on. **Build again** to bring the game up to date."
				: "Bring your project to life. We’ll check it over and turn it into a game you can **play and share**."}
		</Markdown>
	);
	if (result !== undefined)
		description = (
			<Markdown>
				{"Your game is ready. Take it for a spin or send it out into the world."}
			</Markdown>
		);
	let icon = PackageCheck;
	if (!pending && buildFailure?.type === "validation") {
		title = "Build blocked by validation";
		description = (
			<Markdown>
				{"Something needs fixing. Check the **errors below**, then give it another go."}
			</Markdown>
		);
		icon = TriangleAlert;
	} else if (!pending && buildFailure?.type === "operational") {
		title = "Build failed";
		description = buildFailure.detail ?? "The build hit a snag. Reset and give it another go.";
		icon = TriangleAlert;
	}

	return (
		<Status
			action={
				<AnimatePresence
					initial={false}
					mode="popLayout"
				>
					<motion.div
						key={result === undefined ? "version" : "result"}
						className="grid justify-items-center gap-4"
						initial={{
							opacity: 0,
							y: 8,
						}}
						animate={{
							opacity: 1,
							y: 0,
						}}
						exit={{
							opacity: 0,
							y: -8,
							pointerEvents: "none",
						}}
						transition={{
							duration: 0.18,
						}}
					>
						{result ?? (
							<>
								<StudioRootCard dataUi="StudioFormCard">
									<fieldset
										disabled={pending}
										className="grid grid-cols-[minmax(0,6rem)_auto_minmax(0,6rem)_auto_minmax(0,12rem)] items-end gap-2 text-left"
										data-ui="StudioBuildVersion"
									>
										<StudioNumberControl
											label="Major"
											min={0}
											max={Number.MAX_SAFE_INTEGER}
											value={version.major}
											onChangeFn={onMajorChangeFn}
										/>
										<span className="pb-2">.</span>
										<StudioNumberControl
											label="Minor"
											min={0}
											max={Number.MAX_SAFE_INTEGER}
											value={version.minor}
											onChangeFn={onMinorChangeFn}
										/>
										<span className="pb-2">-</span>
										<StudioTextControl
											label="Suffix"
											required={false}
											placeholder="Optional"
											value={version.suffix ?? ""}
											onChangeFn={onSuffixChangeFn}
										/>
									</fieldset>
									{versionError === undefined ? null : (
										<p className="text-left text-sm text-danger">
											{versionError}
										</p>
									)}
								</StudioRootCard>
								<PrimaryButton
									data-action="build project"
									className="gap-2"
									disabled={pending || !canBuild}
									onClick={onBuildFn}
								>
									{pending ? (
										<LoaderCircle className="size-4 animate-spin" />
									) : (
										<PackageCheck className="size-4" />
									)}
									Build
								</PrimaryButton>
							</>
						)}
					</motion.div>
				</AnimatePresence>
			}
			dataUi="StudioBuildActionStatus"
			description={description}
			icon={icon}
			title={title}
			variant="flat"
			size="large"
		/>
	);
};

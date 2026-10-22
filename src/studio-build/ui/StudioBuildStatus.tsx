import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { LoaderCircle, PackageCheck, TriangleAlert } from "lucide-react";
import type { useStudioBuildArtifactController } from "~/studio-build/ui/useStudioBuildArtifactController";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";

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
	const translator = useTranslator();
	const requestedVersion = canBuild ? formatVersionFn(version) : "…";
	let title = `${translator.textFn(stale ? "Build current project" : "Build")} v${requestedVersion}`;
	let description: ReactNode = (
		<Mx label={stale ? "Build stale description" : "Build ready description"} />
	);
	if (result !== undefined) description = <Mx label="Build completed description" />;
	let icon = PackageCheck;
	if (!pending && buildFailure?.type === "validation") {
		title = translator.textFn("Build blocked by validation");
		description = <Mx label="Build validation blocked description" />;
		icon = TriangleAlert;
	} else if (!pending && buildFailure?.type === "operational") {
		title = translator.textFn("Build failed");
		description =
			buildFailure.detail ??
			translator.textFn("The build hit a snag. Reset and give it another go.");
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
								<StudioFormCard>
									<fieldset
										disabled={pending}
										className="grid grid-cols-[minmax(0,6rem)_auto_minmax(0,6rem)_auto_minmax(0,12rem)] items-end gap-2 text-left"
										data-ui="StudioBuildVersion"
									>
										<StudioNumberControl
											label={translator.textFn("Major")}
											min={0}
											max={Number.MAX_SAFE_INTEGER}
											value={version.major}
											onChangeFn={onMajorChangeFn}
										/>
										<span className="pb-2">.</span>
										<StudioNumberControl
											label={translator.textFn("Minor")}
											min={0}
											max={Number.MAX_SAFE_INTEGER}
											value={version.minor}
											onChangeFn={onMinorChangeFn}
										/>
										<span className="pb-2">-</span>
										<StudioTextControl
											label={translator.textFn("Suffix")}
											required={false}
											placeholder={translator.textFn("Optional")}
											value={version.suffix ?? ""}
											onChangeFn={onSuffixChangeFn}
										/>
									</fieldset>
									{versionError === undefined ? null : (
										<p className="text-left text-sm text-danger">
											{versionError}
										</p>
									)}
								</StudioFormCard>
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
									<Tx label="Build" />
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

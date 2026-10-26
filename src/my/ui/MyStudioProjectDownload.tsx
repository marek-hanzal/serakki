import { RegistryContext } from "@effect/atom-react";
import { Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Download, LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import { use } from "react";
import { DirectorySaveFeedback } from "~/browser/ui/DirectorySaveFeedback";
import { useDirectorySaveController } from "~/browser/ui/useDirectorySaveController";
import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { buildAndSaveStudioProjectFx } from "~/studio-build/fx/buildAndSaveStudioProjectFx";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Overlay } from "~/ui/ui/Overlay";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";
import { ModalStyle } from "~/ui/constant/ModalStyle";

interface MyStudioProjectDownloadProps {
	readonly candidate: Extract<
		ProjectCandidateSchema.Type,
		{
			readonly type: "valid";
		}
	>;
	readonly disabled: boolean;
	readonly readBlockedFn: () => boolean;
}

/** One catalog receipt owns picker activation and retires its download on Refresh or departure. */
export const MyStudioProjectDownload = ({
	candidate,
	disabled,
	readBlockedFn,
}: MyStudioProjectDownloadProps) => {
	const registry = use(RegistryContext);
	const isCurrentFn = () => {
		const catalog = registry.get(ProjectCatalogAtom);
		return (
			!catalog.waiting &&
			Option.exists(AsyncResult.value(catalog), ({ projects }) =>
				projects.includes(candidate),
			)
		);
	};
	const saver = useDirectorySaveController({
		identity: candidate,
		canStartFn: () => !readBlockedFn() && isCurrentFn(),
		failureMessage: "Couldn’t save your Serapack. Try again.",
		saveFx: (request) =>
			buildAndSaveStudioProjectFx({
				...request,
				projectId: candidate.project.projectId,
				isCurrentFn,
			}),
	});
	const pending = saver.state.type === "picking" || saver.state.type === "running";
	return (
		<>
			<LinkButton
				data-action={`download serapack ${candidate.project.projectId}`}
				title="Download playable Serapack"
				disabled={disabled || pending}
				cursorIntent={pending ? "progress" : undefined}
				className="grid size-9 place-items-center rounded-lg bg-surface/80 text-muted hover:bg-surface hover:text-accent"
				onClick={saver.saveFn}
			>
				{pending ? (
					<LoaderCircle className="size-4 animate-spin" />
				) : (
					<Download className="size-4" />
				)}
			</LinkButton>
			<DirectorySaveFeedback
				state={saver.state}
				title="Saving your Serapack…"
				successTitle="Your Serapack is ready."
				successDescription="Open the saved folder in desktop Serakki to play. Use Studio’s Export to back up the editable project."
				onCancelFn={saver.cancelFn}
				onCloseFn={saver.closeFn}
			/>
			{saver.state.type !== "failure" ? null : (
				<Overlay onCloseFn={saver.closeFn}>
					<div className={`${ModalStyle.panel} w-full max-w-xl`}>
						<Status
							dataUi="MyStudioProjectDownloadFailure"
							variant="flat"
							size="large"
							icon={TriangleAlert}
							title="Your Serapack couldn’t be saved."
							description={saver.state.message}
							action={
								<div className="flex items-center justify-center gap-5">
									<PrimaryButton
										data-action={`retry serapack download ${candidate.project.projectId}`}
										className="gap-2"
										onClick={saver.saveFn}
									>
										<RefreshCw className="size-4" /> Try again
									</PrimaryButton>
									<LinkButton
										data-action="close serapack download"
										onClick={saver.closeFn}
									>
										Back to workshop
									</LinkButton>
								</div>
							}
						/>
					</div>
				</Overlay>
			)}
		</>
	);
};

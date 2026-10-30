import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowRight, Layers3, Plus, SearchX } from "lucide-react";
import { useState } from "react";
import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import { MaterialHelp } from "~/material-authoring/ui/MaterialHelp";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";

/** Projects the canonical Material catalog; search remains a local presentation choice. */
export const StudioMaterials = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const search = query.trim().toLocaleLowerCase();
	const materials = project.config.materials.filter(({ uid, title }) =>
		`${title} ${uid}`.toLocaleLowerCase().includes(search),
	);
	return (
		<StudioSectionPage
			header={
				<header className="flex min-w-0 items-center gap-2">
					<StudioHistoryBackButton
						from={studioEntry}
						to="./items/list"
						params={{
							projectId: project.projectId,
						}}
					/>
					<SearchInput
						value={query}
						onValueChangeFn={setQueryFn}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						placeholder={`Search materials... (${project.config.materials.length})`}
						data-ui="MaterialSearch"
					/>
					<PrimaryButtonLink
						data-action="create material"
						from={studioEntry}
						to="./materials/new"
						params={{
							projectId: project.projectId,
						}}
						className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
					>
						<Plus className="size-4" />
						New material
					</PrimaryButtonLink>
					<StudioPageHelp {...MaterialHelp} />
				</header>
			}
		>
			<div
				className="grid w-full gap-4"
				data-ui="StudioMaterials"
			>
				{materials.length === 0 ? (
					<Status
						icon={project.config.materials.length === 0 ? Layers3 : SearchX}
						size="large"
						variant="flat"
						title={
							project.config.materials.length === 0
								? "No materials yet"
								: "No matching materials"
						}
						description={
							project.config.materials.length === 0
								? "Create a material, then assign it to an Item."
								: "Try a different search."
						}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="MaterialList"
					>
						{materials.map((material) => (
							<li key={material.uid}>
								<ButtonLink
									data-action={`open material ${material.uid}`}
									from={studioEntry}
									to="./materials/$materialUid/detail"
									params={{
										projectId: project.projectId,
										materialUid: material.uid,
									}}
									className="ak-list-row ak-list-row-interactive flex w-full justify-start gap-4 p-4 text-left"
								>
									<StudioResourceThumbnail
										resourceUid={material.artworkUid}
										size="sm"
									/>
									<span className="grid min-w-0 flex-1 gap-1">
										<span className="truncate font-semibold">
											{material.title}
										</span>
										<span className="flex items-center gap-1.5 text-sm font-normal text-muted">
											<span>
												{material.normal === undefined
													? "Flat"
													: "Normal mapped"}
											</span>
											<span>·</span>
											<span>
												{
													[
														...project.config.itemById.values(),
													].filter((item) =>
														item.artwork.default.includes(material.uid),
													).length
												}{" "}
												Items
											</span>
										</span>
									</span>
									<ArrowRight className="size-4 text-muted" />
								</ButtonLink>
							</li>
						))}
					</ul>
				)}
			</div>
		</StudioSectionPage>
	);
});

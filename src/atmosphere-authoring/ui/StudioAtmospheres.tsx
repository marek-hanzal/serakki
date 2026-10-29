import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowRight, CloudSun, Plus, SearchX } from "lucide-react";
import { useState } from "react";
import { match } from "ts-pattern";
import { AtmosphereHelp } from "~/atmosphere-authoring/ui/AtmosphereHelp";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";

/** Projects the canonical Atmosphere catalog; search remains a local presentation choice. */
export const StudioAtmospheres = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const search = query.trim().toLocaleLowerCase();
	const atmospheres = project.config.atmospheres.filter(({ uid, title }) =>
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
						placeholder={`Search atmospheres... (${project.config.atmospheres.length})`}
						data-ui="AtmosphereSearch"
					/>
					<PrimaryButtonLink
						data-action="create atmosphere"
						from={studioEntry}
						to="./atmospheres/new"
						params={{
							projectId: project.projectId,
						}}
						className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
					>
						<Plus className="size-4" />
						New atmosphere
					</PrimaryButtonLink>
					<StudioPageHelp {...AtmosphereHelp} />
				</header>
			}
		>
			<div
				className="grid w-full gap-4"
				data-ui="StudioAtmospheres"
			>
				{atmospheres.length === 0 ? (
					<Status
						icon={project.config.atmospheres.length === 0 ? CloudSun : SearchX}
						size="large"
						variant="flat"
						title={
							project.config.atmospheres.length === 0
								? "No atmospheres yet"
								: "No matching atmospheres"
						}
						description={
							project.config.atmospheres.length === 0
								? "Create an atmosphere, then assign it to a Template."
								: "Try a different search."
						}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="AtmosphereList"
					>
						{atmospheres.map((atmosphere) => (
							<li key={atmosphere.uid}>
								<ButtonLink
									data-action={`open atmosphere ${atmosphere.uid}`}
									from={studioEntry}
									to="./atmospheres/$atmosphereUid/detail"
									params={{
										projectId: project.projectId,
										atmosphereUid: atmosphere.uid,
									}}
									className="ak-list-row ak-list-row-interactive flex w-full justify-start gap-4 p-4 text-left"
								>
									<CloudSun className="size-6 shrink-0 text-accent" />
									<span className="grid min-w-0 flex-1 gap-1">
										<span className="truncate font-semibold">
											{atmosphere.title}
										</span>
										<span className="flex items-center gap-1.5 text-sm font-normal text-muted">
											<span>
												{match(atmosphere.lighting.type)
													.with("off", () => "Off")
													.with("fixed", () => "Fixed")
													.with("cycle", () => "Day / night cycle")
													.exhaustive()}
											</span>
											<span>·</span>
											<span>
												{project.config.templates?.filter(
													({ atmosphereUid }) =>
														atmosphereUid === atmosphere.uid,
												).length ?? 0}{" "}
												Templates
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

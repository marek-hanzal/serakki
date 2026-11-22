import { createClientOnlyFn } from "@tanstack/react-start";
import { CloudOff, CloudSun, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { match } from "ts-pattern";
import { readAtmosphereDeleteBlockersFn } from "~studio/atmosphere-authoring/fn/readAtmosphereDeleteBlockersFn";
import { AtmosphereHelp } from "~studio/atmosphere-authoring/ui/AtmosphereHelp";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioCatalogPage } from "~studio/authoring-shell/ui/StudioCatalogPage";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioCatalogSearch } from "~studio/authoring-shell/ui/useStudioCatalogSearch";

const atmosphereFilters = [
	{
		icon: CloudSun,
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		icon: CloudOff,
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
] as const;

/** Projects the canonical Atmosphere catalog; search remains a local presentation choice. */
export const StudioAtmospheres = createClientOnlyFn(() => {
	const project = useStudioProject();
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	// One walker pass without any Atmosphere leaves each Atmosphere's usage as its blockers.
	const usages = useMemo(
		() =>
			readAtmosphereDeleteBlockersFn(
				project.config,
				new Set(project.config.atmospheres.map(({ uid }) => uid)),
			),
		[
			project.config,
		],
	);
	const search = useStudioCatalogSearch(project.config.atmospheres);
	const atmospheres = search.matches.filter(({ uid }) => filter === "all" || !usages.has(uid));
	return (
		<StudioCatalogPage
			dataUi="StudioAtmospheres"
			title="Atmospheres"
			entity="atmosphere"
			icon={CloudSun}
			count={project.config.atmospheres.length}
			matchCount={atmospheres.length}
			search={search}
			emptyDescription="Create an atmosphere, then assign it to a Space."
			filterEmpty={
				filter === "all"
					? undefined
					: {
							icon: SearchX,
							title: "No unused atmospheres",
							description: "Every Atmosphere is used by a Space, Outcome or Rule.",
						}
			}
			back={
				<StudioHistoryBackButton
					to="/studio/$projectId/items/list"
					params={{
						projectId: project.projectId,
					}}
				/>
			}
			create={{
				"data-action": "create atmosphere",
				to: "/studio/$projectId/atmospheres/new",
				params: {
					projectId: project.projectId,
				},
			}}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...AtmosphereHelp} />}>
					<StudioSectionShortcutNavigation
						dataUi="AtmosphereFilter"
						onChangeFn={setFilterFn}
						options={atmosphereFilters}
						value={filter}
					/>
				</StudioSectionBar>
			}
		>
			<div
				className="ak-list grid"
				data-ui="AtmosphereList"
			>
				{atmospheres.map((atmosphere) => (
					<StudioReferenceRow
						key={atmosphere.uid}
						title={atmosphere.title}
						detail={
							<>
								{match(atmosphere.lighting.phases.length)
									.with(0, () => "Off")
									.with(1, () => "All day")
									.otherwise((count) => `${count} phases`)}
								{` · ${usages.get(atmosphere.uid)?.length ?? 0} references`}
							</>
						}
						leading={<CloudSun className="size-6 shrink-0 text-accent" />}
						link={{
							"data-action": `open atmosphere ${atmosphere.uid}`,
							to: "/studio/$projectId/atmospheres/$atmosphereUid/detail",
							params: {
								projectId: project.projectId,
								atmosphereUid: atmosphere.uid,
							},
						}}
					/>
				))}
			</div>
		</StudioCatalogPage>
	);
});

import { ArrowUpRight, CloudSun, ShieldAlert } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { AtmosphereSelector } from "~studio/atmosphere-authoring/ui/AtmosphereSelector";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { Status } from "~/primitive/ui/Status";

/** Space detail and its draft share the same exact-reference presentation. */
export const SpaceAtmosphereSection = ({
	atmosphereUid,
	onChangeFn,
	error,
}: {
	readonly atmosphereUid: number;
	readonly onChangeFn?: (uid: number) => void;
	readonly error?: string;
}) => {
	const project = useStudioProject();
	const selected = project.config.atmospheres.find(({ uid }) => uid === atmosphereUid);
	return (
		<section
			className="grid gap-4"
			data-ui="SpaceAtmosphereSection"
		>
			<Status
				size="large"
				variant="flat"
				icon={selected === undefined ? ShieldAlert : CloudSun}
				title={selected === undefined ? "Atmosphere required" : "Atmosphere assigned"}
				description={
					selected === undefined ? (
						"Choose an Atmosphere for this Space."
					) : (
						<LinkButtonLink
							data-action={`open atmosphere ${selected.uid}`}
							data-ui="AtmosphereDetailReference"
							to="/studio/$projectId/atmospheres/$atmosphereUid/detail"
							params={{
								projectId: project.projectId,
								atmosphereUid: selected.uid,
							}}
							className="inline-flex items-center gap-1"
						>
							{selected.title}
							<ArrowUpRight className="size-3.5 text-muted" />
						</LinkButtonLink>
					)
				}
			/>
			{onChangeFn === undefined ? null : (
				<AtmosphereSelector
					atmospheres={project.config.atmospheres}
					value={atmosphereUid}
					onChangeFn={onChangeFn}
					error={error}
				/>
			)}
		</section>
	);
};

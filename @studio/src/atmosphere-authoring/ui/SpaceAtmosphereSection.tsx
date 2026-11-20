import { CloudSun, ShieldAlert } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { AtmosphereDetailReference } from "~studio/atmosphere-authoring/ui/AtmosphereDetailReference";
import { AtmosphereSelector } from "~studio/atmosphere-authoring/ui/AtmosphereSelector";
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
						<AtmosphereDetailReference atmosphereUid={selected.uid} />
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

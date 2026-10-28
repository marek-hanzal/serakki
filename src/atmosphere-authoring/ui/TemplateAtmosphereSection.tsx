import { CloudSun, ShieldAlert } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { AtmosphereDetailReference } from "~/atmosphere-authoring/ui/AtmosphereDetailReference";
import { AtmosphereSelector } from "~/atmosphere-authoring/ui/AtmosphereSelector";
import { Status } from "~/ui/ui/Status";

/** Template detail and its draft share the same exact-reference presentation. */
export const TemplateAtmosphereSection = ({
	atmosphereUid,
	onChangeFn,
	error,
}: {
	readonly atmosphereUid: string;
	readonly onChangeFn?: (uid: string) => void;
	readonly error?: string;
}) => {
	const project = useStudioProject();
	const selected = project.config.atmospheres.find(({ uid }) => uid === atmosphereUid);
	return (
		<section
			className="grid gap-4"
			data-ui="TemplateAtmosphereSection"
		>
			<Status
				size="large"
				variant="flat"
				icon={selected === undefined ? ShieldAlert : CloudSun}
				title={selected === undefined ? "Atmosphere required" : "Atmosphere assigned"}
				description={
					selected === undefined ? (
						"Choose an Atmosphere for this Template."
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

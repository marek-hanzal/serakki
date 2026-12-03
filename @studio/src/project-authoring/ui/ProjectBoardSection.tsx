import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";

export const ProjectBoardSection = () => {
	const { value, updateFn, validationIssues, project } = useProjectFormSession();
	return (
		<div data-ui="ProjectBoardSection">
			<SpaceSelector
				label="Starting Space"
				spaces={project.config.spaces}
				value={value.start.currentSpaceUid}
				error={validationIssues.find(({ path }) => path[0] === "start")?.message}
				onChangeFn={(spaceUid) =>
					updateFn((current) => ({
						...current,
						start: {
							...current.start,
							currentSpaceUid: spaceUid,
						},
					}))
				}
			/>
		</div>
	);
};

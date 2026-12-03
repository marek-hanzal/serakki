// @vitest-environment jsdom
import { mountProjectRouteFn } from "./harness";
import { act } from "react";
import { useProjectFormController } from "~studio/project-authoring/ui/useProjectFormController";
import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";
import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
export const mountProjectFormFn = async () => {
	let controller: useProjectFormController.Output | undefined;
	const Probe = ({ sectionId }: { readonly sectionId: ProjectSectionId }) => {
		controller = useProjectFormController({
			sectionId,
		});
		return null;
	};
	const f = await mountProjectRouteFn({
		formViewFn: (_projectId, sectionId) => (
			<Probe
				sectionId={ProjectSections.find(({ id }) => id === sectionId)?.id ?? "general"}
			/>
		),
	});
	await act(async () =>
		f.router.navigate({
			href: "/studio/project-one/project/form/introduction",
		}),
	);
	const readFn = () => {
		if (controller === undefined) throw new Error("Missing Project form.");
		return {
			controller,
		};
	};
	return {
		...f,
		readFn,
	};
};

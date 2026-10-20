import { Layer } from "effect";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { EditorSessionLayer } from "~/authoring-session/layer/EditorSessionLayer";

export const EditorLayer = Layer.mergeAll(
	Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
	EditorSessionLayer,
);

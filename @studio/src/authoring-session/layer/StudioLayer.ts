import { Layer } from "effect";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";

export const StudioLayer = Layer.mergeAll(
	Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
	StudioSessionLayer,
);

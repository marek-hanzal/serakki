import { Layer } from "effect";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { StudioSessionLayer } from "~/authoring-session/layer/StudioSessionLayer";

export const StudioLayer = Layer.mergeAll(
	Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
	StudioSessionLayer,
);

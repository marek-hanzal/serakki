import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

/** One Studio owner that can resolve a build diagnostic. */
export type StudioDiagnosticTarget =
	| {
			readonly kind: "item";
			readonly itemUid: number;
			readonly sectionId: SectionId;
			readonly label: string;
	  }
	| {
			readonly kind: "resource";
			readonly resourceUid: number;
			readonly resourceType: z.infer<typeof ResourceProjectionSchema>["type"];
			readonly label: string;
	  }
	| {
			readonly kind: "project";
			readonly sectionId: ProjectSectionId;
	  };

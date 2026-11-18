import type { SectionId } from "~/item-authoring/type/SectionId";

export interface SectionDescriptor {
	readonly id: SectionId;
	readonly label: string;
	readonly shortcut?: string;
}

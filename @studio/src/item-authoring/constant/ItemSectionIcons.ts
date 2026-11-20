import {
	Factory,
	GitBranch,
	Image,
	Inbox,
	Lightbulb,
	Package,
	Repeat2,
	Send,
	Tags,
	Trash2,
	type LucideIcon,
} from "lucide-react";
import type { SectionId } from "~studio/item-authoring/type/SectionId";

/** Item navigation and section headings share the same visual identities. */
export const ItemSectionIcons = {
	identity: Package,
	groups: Tags,
	artwork: Image,
	lighting: Lightbulb,
	conditions: GitBranch,
	apply: Send,
	receive: Inbox,
	production: Factory,
	interval: Repeat2,
	delete: Trash2,
} as const satisfies Record<SectionId, LucideIcon>;

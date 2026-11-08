import {
	ClipboardCheck,
	Factory,
	GitBranch,
	Image,
	Inbox,
	Lightbulb,
	Link2,
	Network,
	Package,
	Repeat2,
	Route,
	Send,
	StickyNote,
	Tags,
	Trash2,
	type LucideIcon,
} from "lucide-react";
import type { SectionId } from "~/item-authoring/type/SectionId";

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
	chain: Link2,
	paths: Route,
	connections: Network,
	diagnostics: ClipboardCheck,
	notes: StickyNote,
	delete: Trash2,
} as const satisfies Record<SectionId, LucideIcon>;

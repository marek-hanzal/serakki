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
} from "lucide-react";

/**
 * Item sections in navigation order, shared by the View, the Edit form and their headings.
 * Conditions opens only from a Condition reference, so it has no shortcut or navigation link;
 * Delete exists only in the View.
 */
export const ItemSections = [
	{
		value: "identity",
		label: "Item",
		title: "Item detail",
		shortcut: "i",
		icon: Package,
	},
	{
		value: "artwork",
		label: "Artwork",
		title: "Artwork",
		shortcut: "a",
		icon: Image,
	},
	{
		value: "groups",
		label: "Group",
		title: "Group",
		shortcut: "q",
		icon: Tags,
	},
	{
		value: "lighting",
		label: "Lighting",
		title: "Lighting",
		shortcut: "g",
		icon: Lightbulb,
	},
	{
		value: "apply",
		label: "Apply",
		title: "Apply",
		shortcut: "m",
		icon: Send,
	},
	{
		value: "receive",
		label: "Receive",
		title: "Receive",
		shortcut: "y",
		icon: Inbox,
	},
	{
		value: "production",
		label: "Production",
		title: "Production",
		shortcut: "p",
		icon: Factory,
	},
	{
		value: "interval",
		label: "Intervals",
		title: "Intervals",
		shortcut: "t",
		icon: Repeat2,
	},
	{
		value: "conditions",
		label: "Condition",
		title: "Condition",
		shortcut: undefined,
		icon: GitBranch,
	},
	{
		value: "delete",
		label: "Delete",
		title: "Delete item",
		shortcut: "d",
		icon: Trash2,
	},
] as const;

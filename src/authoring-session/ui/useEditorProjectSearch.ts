import { EditorProjectContext } from "~/authoring-session/ui/EditorProjectContext";
import { useContext } from "react";
import type { EditorProjectSearch } from "~/project-search/type/EditorProjectSearch";

/** Shares catalog indexes across all consumers of the exact mounted publication. */
export const useEditorProjectSearch = (): EditorProjectSearch => {
	const project = useContext(EditorProjectContext);
	if (project === undefined) throw new Error("Editor project provider is missing.");
	return project.search;
};

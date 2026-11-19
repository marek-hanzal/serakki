import { createContext } from "react";
import type { createProjectResourceUrlStoreFx } from "~studio/authoring-session/fx/createProjectResourceUrlStoreFx";

export const ResourceUrlContext = createContext<createProjectResourceUrlStoreFx.Output | undefined>(
	undefined,
);

import type { PropsWithChildren } from "react";

import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";

/** Provides a consistent root-object surface shared by Studio forms. */
export const StudioFormCard = ({ children }: PropsWithChildren) => (
	<StudioRootCard dataUi="StudioFormCard">{children}</StudioRootCard>
);

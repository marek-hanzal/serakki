import { StudioGraphContext } from "~/graph/ui/StudioGraphContext";
import { type PropsWithChildren } from "react";
import { useStudioGraphController } from "~/graph/ui/useStudioGraphController";

/** Publishes the exact route-owned graph session without owning its worker lifecycle. */
export const StudioGraphProvider = ({ children }: PropsWithChildren) => {
	const session = useStudioGraphController();
	return <StudioGraphContext value={session}>{children}</StudioGraphContext>;
};

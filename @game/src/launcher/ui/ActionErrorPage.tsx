import type { PropsWithChildren } from "react";
import { FailureScreen } from "~/primitive/ui/FailureScreen";

interface ActionErrorPageProps extends PropsWithChildren {
	readonly description: string;
	readonly title: string;
}

/** Keeps one route-action failure visible with only its explicitly supplied actions. */
export const ActionErrorPage = ({ description, title, children }: ActionErrorPageProps) => (
	<FailureScreen
		dataUi="ActionErrorPage"
		panelDataUi="ActionErrorPanel"
		title={title}
		description={description}
		action={<div className="flex flex-wrap justify-center gap-3">{children}</div>}
	/>
);

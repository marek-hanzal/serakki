import { Scrollable } from "~/primitive/ui/Scrollable";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Status } from "./Status";

interface FailureScreenProps {
	readonly title: ReactNode;
	readonly description: ReactNode;
	readonly action?: ReactNode;
	readonly dataUi: string;
	readonly panelDataUi?: string;
	readonly viewport?: boolean;
}

/** Shared failure presentation accepts product copy and existing actions, never raw errors. */
export const FailureScreen = ({
	title,
	description,
	action,
	dataUi,
	panelDataUi,
	viewport = false,
}: FailureScreenProps) => (
	<div
		className="size-full min-h-0 data-[ui-viewport=true]:min-h-dvh"
		{...readDataUiFn({
			dataUi,
			state: {
				viewport,
			},
		})}
	>
		<div
			className="relative isolate size-full min-h-0 overflow-hidden bg-[var(--serakki-plum)] text-foreground before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:bg-[radial-gradient(ellipse_at_25%_25%,var(--serakki-failure-glow),transparent_65%)]"
			data-ui="FailureScreen"
		>
			<Scrollable className="grid size-full place-items-center p-6">
				<div className="w-full max-w-xl">
					<Status
						dataUi={panelDataUi}
						icon={CircleAlert}
						iconTone="muted"
						size="large"
						title={title}
						description={description}
						action={action}
					/>
				</div>
			</Scrollable>
		</div>
	</div>
);

import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import type { PropsWithChildren } from "react";

import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";

export const StudioFormContent = ({
	children,
	error,
	fill = false,
	rootCard = true,
	saveFn,
}: PropsWithChildren<{
	readonly error: unknown;
	readonly fill?: boolean;
	readonly rootCard?: boolean;
	readonly saveFn: () => Promise<boolean>;
}>) => (
	<form
		className="min-h-0 flex-1"
		noValidate
		onSubmit={(event) => {
			event.preventDefault();
			event.stopPropagation();
			void saveFn().catch(() => undefined);
		}}
	>
		{rootCard ? (
			<StudioRootCard dataUi="StudioFormCard">
				<StudioFormError error={error} />
				{children}
			</StudioRootCard>
		) : (
			<div
				className="grid gap-3 data-[ui-fill=true]:flex data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:flex-col"
				{...readDataUiFn({
					dataUi: "StudioFormFields",
					state: {
						fill,
					},
				})}
			>
				<StudioFormError error={error} />
				{children}
			</div>
		)}
	</form>
);

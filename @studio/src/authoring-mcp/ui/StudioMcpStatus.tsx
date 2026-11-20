import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

type StudioMcpStatusTone = "danger" | "muted" | "success";

export const StudioMcpStatus = ({
	message,
	tone = "muted",
}: {
	readonly message: string;
	readonly tone?: StudioMcpStatusTone;
}) => (
	<p
		className="text-sm data-[ui-tone=danger]:text-danger data-[ui-tone=muted]:text-muted data-[ui-tone=success]:text-success"
		{...readDataUiFn({
			dataUi: "StudioMcpStatus",
			state: {
				tone,
			},
		})}
	>
		{message}
	</p>
);

import { match } from "ts-pattern";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { Laptop } from "lucide-react";
import type { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";

import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";
import { CopyButton } from "~studio/studio-control/ui/CopyButton";
import { StudioMcpStatus } from "./StudioMcpStatus";

interface StudioMcpServerProps {
	readonly onStartLocalFn: () => void;
	readonly onStopLocalFn: () => void;
	readonly overview: StudioMcpOverviewSchema.Type;
	readonly pending: boolean;
	readonly startingLocal: boolean;
}

export const StudioMcpServer = ({
	onStartLocalFn,
	onStopLocalFn,
	overview,
	pending,
	startingLocal,
}: StudioMcpServerProps) => {
	const localUrl = `http://127.0.0.1:${overview.port}/api/mcp`;
	return (
		<div
			className="mx-auto w-full max-w-xl"
			data-ui="StudioMcpTransports"
		>
			<StudioRootCard dataUi="StudioMcpLocalTransport">
				<Status
					variant="flat"
					size="large"
					icon={Laptop}
					iconTone={match({
						type: overview.local.type,
						startingLocal,
					})
						.with(
							{
								type: "ready",
							},
							() => "primary" as const,
						)
						.with(
							{
								startingLocal: true,
							},
							() => "warning" as const,
						)
						.otherwise(() => "muted" as const)}
					title="Local MCP"
					action={
						<div className="grid justify-items-center gap-4">
							<div className="flex w-full min-w-0 items-center justify-center gap-2 text-sm text-muted">
								<span className="min-w-0 truncate">{localUrl}</span>
								<CopyButton
									value={localUrl}
									title="Copy URL"
								/>
							</div>
							{overview.local.type === "unavailable" ? (
								<StudioMcpStatus
									message={overview.local.message}
									tone="danger"
								/>
							) : null}
							{overview.local.type === "ready" ? (
								<PrimaryButton
									data-action="stop local mcp server"
									disabled={pending}
									onClick={onStopLocalFn}
								>
									Stop Local MCP
								</PrimaryButton>
							) : (
								<PrimaryButton
									data-action="start local mcp server"
									disabled={pending}
									onClick={onStartLocalFn}
								>
									Start Local MCP
								</PrimaryButton>
							)}
						</div>
					}
				/>
			</StudioRootCard>
		</div>
	);
};

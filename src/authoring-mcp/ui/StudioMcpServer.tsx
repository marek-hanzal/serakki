import { match } from "ts-pattern";
import { Tx } from "~/translation/ui/Tx";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { Laptop } from "lucide-react";
import type { StudioMcpOverviewSchema } from "~/authoring-mcp/schema/StudioMcpOverviewSchema";

import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";
import { CopyButton } from "~/ui/ui/CopyButton";
import { useTranslator } from "~/translation/ui/useTranslator";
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
	const translator = useTranslator();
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
					title={<Tx label="Local MCP" />}
					action={
						<div className="grid justify-items-center gap-4">
							<div className="flex w-full min-w-0 items-center justify-center gap-2 text-sm text-muted">
								<span className="min-w-0 truncate">{localUrl}</span>
								<CopyButton
									value={localUrl}
									title={translator.textFn("Copy URL")}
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
									<Tx label="Stop Local MCP" />
								</PrimaryButton>
							) : (
								<PrimaryButton
									data-action="start local mcp server"
									disabled={pending}
									onClick={onStartLocalFn}
								>
									<Tx label="Start Local MCP" />
								</PrimaryButton>
							)}
						</div>
					}
				/>
			</StudioRootCard>
		</div>
	);
};

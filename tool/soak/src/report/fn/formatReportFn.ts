import type { ReplySchema } from "../../worker/schema/ReplySchema";

/** Keeps each terminal line readable while the full sample goes to the run log. */
export const formatReportFn = ({
	kind,
	phase,
	elapsedMs,
	ticks,
	world,
	rssBytes,
	rssDeltaBytes,
	cpuPercent,
	p95TickMs,
	pending,
	pendingMs,
	detail,
}: {
	kind: string;
	phase: string;
	elapsedMs: number;
	ticks: number;
	world: ReplySchema.Type["world"];
	rssBytes: number;
	rssDeltaBytes?: number;
	cpuPercent?: number;
	p95TickMs?: number;
	pending?: string;
	pendingMs?: number;
	detail?: string;
}) => {
	const counts = world ? ` · ${world.spaces} Spaces · ${world.items} Items` : "";
	const latency = p95TickMs === undefined ? "" : ` · p95 ${p95TickMs.toFixed(2)} ms`;
	const delta =
		rssDeltaBytes === undefined ? "" : ` · Δ RSS ${(rssDeltaBytes / 2 ** 20).toFixed(1)} MiB`;
	const cpu = cpuPercent === undefined ? "" : ` · CPU ${cpuPercent.toFixed(0)}%`;
	const waiting =
		pending && pendingMs !== undefined
			? ` · ${pending} pending ${(pendingMs / 1000).toFixed(1)}s`
			: "";
	return (
		`[${(elapsedMs / 1000).toFixed(1)}s] ${kind} ${phase} | Tick #${ticks}${counts}${latency}` +
		` | RSS ${(rssBytes / 2 ** 20).toFixed(1)} MiB${delta}${cpu}${waiting}` +
		(detail ? ` | ${detail}` : "")
	);
};

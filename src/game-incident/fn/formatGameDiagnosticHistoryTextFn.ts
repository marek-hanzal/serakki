import { formatGameDiagnosticItemPointerTextFn } from "~/game-incident/fn/formatGameDiagnosticItemPointerTextFn";
import { formatGameDiagnosticItemReferenceTextFn } from "~/game-incident/fn/formatGameDiagnosticItemReferenceTextFn";
import { formatGameDiagnosticValueTextFn } from "~/game-incident/fn/formatGameDiagnosticValueTextFn";
import { type GameDiagnosticHistory } from "~/game-incident/type/GameDiagnosticHistory";
const indentTextFn = (value: string, indentation = "  ") =>
	value
		.split("\n")
		.map((line) => `${indentation}${line}`)
		.join("\n");

const hasDiagnosticDetailFn = (value: unknown): boolean => {
	if (value === null) return false;
	if (Array.isArray(value)) return value.length > 0;
	if (typeof value === "object") return Object.keys(value).length > 0;
	return true;
};

export const formatGameDiagnosticHistoryTextFn = (history: GameDiagnosticHistory) => {
	const lines = [
		"# Semantic history",
		"",
		`Retained ${history.entries.length} of ${history.totalEntries} records; limit ${history.retainedLimit}.`,
	];
	const truncatedEntries = history.entries.filter((entry) => entry.truncated).length;
	if (history.totalEntries > history.entries.length) {
		lines.push(
			`${history.totalEntries - history.entries.length} older semantic records were omitted by the bounded history.`,
		);
	}
	if (truncatedEntries > 0) {
		lines.push(
			`${truncatedEntries} retained record${truncatedEntries === 1 ? " contains" : "s contain"} truncated or unavailable detail.`,
		);
	}
	const itemReferences = history.entries.flatMap((entry) => [
		...entry.events.flatMap((event) => event.relatedItems),
		...entry.jobsAdded.map((job) => job.owner),
		...entry.jobsRemoved.map((job) => job.owner),
		...entry.queueAdded.map((request) => request.owner),
		...entry.queueRemoved.map((request) => request.owner),
		...entry.defaultProductionsChanged.map((change) => change.owner),
		...entry.deliveries.map((delivery) => delivery.item),
	]);
	const seenItemReferences = new Set<string>();
	const uniqueItemReferences = itemReferences.filter((reference) => {
		const key = formatGameDiagnosticItemPointerTextFn(reference);
		if (seenItemReferences.has(key)) return false;
		seenItemReferences.add(key);
		return true;
	});
	if (uniqueItemReferences.length > 0) {
		lines.push("", "## Item identities", "");
		for (const reference of uniqueItemReferences) {
			lines.push(`- ${formatGameDiagnosticItemReferenceTextFn(reference)}`);
		}
	}
	for (const entry of history.entries) {
		lines.push(
			"",
			`## Sequence ${entry.sequence} · ${entry.observedAt}${entry.elapsedSincePreviousMs === null ? "" : ` · +${entry.elapsedSincePreviousMs} ms`}`,
			"",
			...(entry.initial
				? [
						"Initial observed snapshot.",
					]
				: []),
			`State: ${entry.itemCount} items, ${entry.jobCount} jobs, ${entry.queueCount} queued requests.`,
		);
		if (entry.events.length > 0) {
			lines.push("", "Events:");
			for (const event of entry.events) {
				lines.push(`- ${event.type}`);
				for (const item of event.relatedItems) {
					lines.push(`  - Item: ${formatGameDiagnosticItemPointerTextFn(item)}`);
				}
				if (hasDiagnosticDetailFn(event.details)) {
					lines.push(indentTextFn(formatGameDiagnosticValueTextFn(event.details), "  "));
				}
			}
		}
		const appendJobsFn = (
			label: string,
			jobs: typeof entry.jobsAdded | typeof entry.jobsRemoved,
		) => {
			if (jobs.length === 0) return;
			lines.push("", `${label}:`);
			for (const job of jobs) {
				lines.push(
					`- ${job.jobId} · line ${job.lineUid ?? job.executionUid} · owner ${formatGameDiagnosticItemPointerTextFn(job.owner)}`,
				);
			}
		};
		appendJobsFn("Jobs added", entry.jobsAdded);
		appendJobsFn("Jobs removed", entry.jobsRemoved);
		const appendQueueFn = (
			label: string,
			requests: typeof entry.queueAdded | typeof entry.queueRemoved,
		) => {
			if (requests.length === 0) return;
			lines.push("", `${label}:`);
			for (const request of requests) {
				lines.push(
					`- ${request.requestId} · execution ${request.executionUid} · owner ${formatGameDiagnosticItemPointerTextFn(request.owner)}`,
				);
			}
		};
		appendQueueFn("Queue added", entry.queueAdded);
		appendQueueFn("Queue removed", entry.queueRemoved);
		if (entry.defaultProductionsChanged.length > 0) {
			lines.push("", "Default Productions changed:");
			for (const change of entry.defaultProductionsChanged) {
				lines.push(
					`- ${formatGameDiagnosticItemPointerTextFn(change.owner)} · ${change.previousProductionUid ?? "none"} → ${change.productionUid ?? "none"}`,
				);
			}
		}
		if (entry.deliveries.length > 0) {
			lines.push("", "Active deliveries:");
			for (const delivery of entry.deliveries) {
				lines.push(
					`- ${formatGameDiagnosticItemPointerTextFn(delivery.item)} · ${delivery.phase} generation ${delivery.generation}`,
				);
			}
		}
	}
	return lines.join("\n");
};

import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { match } from "ts-pattern";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { encodeGameConfigJsonFn } from "~/game-config/fn/encodeGameConfigJsonFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readMissingDefaultProductionDiagnosticsFn } from "./readMissingDefaultProductionDiagnosticsFn";

export namespace readItemDiagnosticsFn {
	export interface Props {
		readonly config: GameConfig;
		readonly projectId: string;
		readonly revision: number;
		readonly itemUid: string;
	}

	export interface Source {
		readonly itemUid: string;
		readonly section: "identity" | "production" | "lines" | "conditions" | "counters";
		readonly definitionUid?: string;
		readonly label: string;
		readonly path: DiagnosticPathSchema.Type;
	}

	export interface Finding {
		readonly id: string;
		readonly code: "item:missing-default-production" | "production:payment-live-gate";
		readonly severity: typeof DiagnosticSeverityEnumSchema.enum.Warning;
		readonly title: string;
		readonly detail: string;
		readonly evidence: string;
		readonly recommendation: string;
		readonly sources: readonly Source[];
	}

	export interface Report {
		readonly projectId: string;
		readonly projectTitle: string;
		readonly revision: number;
		readonly itemUid: string;
		readonly itemTitle: string;
		readonly snapshotId: string;
		readonly findings: readonly Finding[];
		readonly coverage: readonly string[];
	}
}

const readSourceFn = (
	item: ItemSchema.Type,
	section: readItemDiagnosticsFn.Source["section"],
	label: string,
	path: DiagnosticPathSchema.Type,
	definitionUid?: string,
): readItemDiagnosticsFn.Source => ({
	itemUid: item.uid,
	section,
	definitionUid,
	label,
	path: [
		"items",
		item.uid,
		...path,
	],
});

const readFindingIdFn = (...parts: string[]) =>
	parts.map((part) => part.replaceAll("%", "%25").replaceAll("/", "%2F")).join("/");

const readPaymentOverlapFn = (
	itemUid: string,
	input: CounterInputSchema.Type,
	rule: CounterRuleSchema.Type,
): "exact" | "possible" | undefined => {
	if (input.counterUid !== rule.counterUid) return undefined;
	const { target } = input;
	if (target.type === "self") return "exact";
	// Only these reaches include the producer's own cell.
	return target.itemUid === itemUid && (target.distance === "any" || target.distance === "self")
		? "possible"
		: undefined;
};

/** Enumerates structural dependencies of one live gate, without evaluating its boolean result. */
const readPaymentDependenciesFn = (
	item: ItemSchema.Type,
	input: CounterInputSchema.Type,
	condition: ConditionSchema.Type,
) => {
	const sources = new Map<string, readItemDiagnosticsFn.Source>();
	let possible = false;
	const conditionIndex = item.conditions.findIndex(({ uid }) => uid === condition.uid);
	const negated = new Map<ConditionSchema.Group, boolean>();
	for (const { node, parent, index, path } of readConditionNodesFn(condition.root)) {
		const inverted =
			(parent === undefined ? false : (negated.get(parent) ?? false)) !== (node.not ?? false);
		if (node.type === "group") negated.set(node, inverted);
		if (node.type !== "counter") continue;
		// A decrease can falsify a minimum or satisfy a maximum; NOT reverses the direction.
		if ((inverted ? node.max : node.min) === undefined) continue;
		const overlap = readPaymentOverlapFn(item.uid, input, node);
		if (overlap === undefined) continue;
		possible ||= overlap === "possible";
		sources.set(
			readFindingIdFn(condition.uid, JSON.stringify(path), String(inverted)),
			readSourceFn(
				item,
				"conditions",
				`${parent === undefined ? readSingleLineValueFn(condition.title) : `Group ${readSingleLineValueFn(parent.title)} (${readSingleLineValueFn(parent.uid)})`}, ${inverted ? "NOT " : ""}Counter Rule ${index + 1}`,
				[
					"conditions",
					conditionIndex,
					...path,
				],
				condition.uid,
			),
		);
	}

	return {
		sources: [
			...sources.values(),
		],
		possible,
	};
};

const readPaymentFindingsFn = (
	config: GameConfig,
	item: ItemSchema.Type,
): readItemDiagnosticsFn.Finding[] => {
	const findings: readItemDiagnosticsFn.Finding[] = [];
	for (const [productionIndex, production] of (item.production?.lines ?? []).entries()) {
		const line = production;
		for (const [inputIndex, input] of line.input.entries()) {
			if (input.type !== "counter") continue;
			const payerItemUid = input.target.type === "self" ? item.uid : input.target.itemUid;
			const counterItem = config.itemById.get(payerItemUid);
			const counter = counterItem?.counters?.find(({ uid }) => uid === input.counterUid);
			if (counterItem === undefined || counter === undefined) continue;
			if (production.available !== undefined) {
				const gate = "available";
				const conditionIndex = item.conditions.findIndex(
					({ uid }) => uid === production[gate],
				);
				const condition = item.conditions[conditionIndex];
				if (condition === undefined) continue;
				const dependencies = readPaymentDependenciesFn(item, input, condition);
				if (dependencies.sources.length === 0) continue;
				findings.push({
					id: readFindingIdFn(
						"production:payment-live-gate",
						item.uid,
						production.uid,
						String(inputIndex),
						gate,
					),
					code: "production:payment-live-gate",
					severity: DiagnosticSeverityEnumSchema.enum.Warning,
					title: "Paid Counter also controls continuation",
					detail: `Production ${readSingleLineValueFn(production.uid)} uses Line ${readSingleLineValueFn(line.title)} and pays ${input.cost} ${readSingleLineValueFn(counter.title)} from ${readSingleLineValueFn(counterItem.title)} at start. Its live Available Condition also reads that Counter. If the complete gate becomes blocking after payment, an already paid Job can pause. Affordability is not checked again during progress.`,
					evidence: `${dependencies.possible ? "The payment query can select the producer, whose Counter the Rule checks." : "Payment and Rule use the same runtime instance and Item-local Counter."} Condition ${readSingleLineValueFn(condition.title)} retains its authored AND, OR and NOT operators. Whether the Job pauses depends on the complete gate.`,
					recommendation:
						"If this gate only checks affordability, remove the redundant balance requirement through normal Production/Condition editing: the Counter Input already checks and pays the cost at start. Keep the gate when ongoing balance should deliberately control progress.",
					sources: [
						readSourceFn(
							item,
							"production",
							`Production use ${readSingleLineValueFn(production.uid)}`,
							[
								"production",
								"lines",
								productionIndex,
							],
							production.uid,
						),
						readSourceFn(
							item,
							"production",
							`Line ${readSingleLineValueFn(line.title)} (${readSingleLineValueFn(line.uid)}), Counter Input ${inputIndex + 1}`,
							[
								"production",
								"lines",
								productionIndex,
								"input",
								inputIndex,
							],
							production.uid,
						),
						readSourceFn(
							item,
							"production",
							`Production Available binding`,
							[
								"production",
								"lines",
								productionIndex,
								gate,
							],
							production.uid,
						),
						readSourceFn(
							item,
							"conditions",
							`Condition ${readSingleLineValueFn(condition.title)} (${readSingleLineValueFn(condition.uid)})`,
							[
								"conditions",
								conditionIndex,
							],
							condition.uid,
						),
						readSourceFn(
							counterItem,
							"counters",
							`Paid Counter ${readSingleLineValueFn(counter.title)} (${readSingleLineValueFn(counter.uid)}) on ${readSingleLineValueFn(counterItem.title)}`,
							[
								"counters",
								(counterItem.counters ?? []).findIndex(
									({ uid }) => uid === counter.uid,
								),
							],
							counter.uid,
						),
						...dependencies.sources,
					],
				});
			}
		}
	}
	return findings;
};

/** Read one accepted config snapshot; no Runtime, Condition evaluation, cache or authoring mutation. */
export const readItemDiagnosticsFn = ({
	config,
	projectId,
	revision,
	itemUid,
}: readItemDiagnosticsFn.Props): readItemDiagnosticsFn.Report | undefined => {
	const item = config.itemById.get(itemUid);
	if (item === undefined) return undefined;
	const missingDefault = readMissingDefaultProductionDiagnosticsFn(itemUid, item).map(
		(diagnostic): readItemDiagnosticsFn.Finding => {
			const metadata = match(diagnostic)
				.with(
					{
						purpose: "ui",
					},
					() => ({
						recommendation:
							"Select the intended Default in Production, or choose Detail, Reaction or full Production UI in Item settings.",
						sourceLabel: "Item UI",
					}),
				)
				.with(
					{
						purpose: "trigger",
					},
					() => ({
						recommendation:
							"Select the intended Default in Production, or choose the Open trigger in Item settings.",
						sourceLabel: "Item trigger",
					}),
				)
				.exhaustive();
			return {
				id: readFindingIdFn(diagnostic.code, item.uid, diagnostic.purpose),
				code: diagnostic.code,
				severity: diagnostic.severity,
				title: "Missing Default Production",
				detail: diagnostic.message,
				evidence:
					"Authored structural absence. Hidden, running, unaffordable or unavailable Defaults are still configured and do not produce this advisory.",
				recommendation: metadata.recommendation,
				sources: [
					readSourceFn(item, "identity", metadata.sourceLabel, [
						diagnostic.purpose,
					]),
					readSourceFn(item, "production", "Default selection", [
						"production",
					]),
				],
			};
		},
	);
	const findings = new Map(
		[
			...missingDefault,
			...readPaymentFindingsFn(config, item),
		].map((finding) => [
			finding.id,
			finding,
		]),
	);
	return {
		projectId,
		projectTitle: config.meta.title,
		revision,
		itemUid,
		itemTitle: item.title,
		snapshotId: `sha256:${bytesToHex(sha256(new TextEncoder().encode(encodeGameConfigJsonFn(config))))}`,
		findings: [
			...findings.values(),
		].sort((left, right) => {
			if (left.id === right.id) return 0;
			return left.id < right.id ? -1 : 1;
		}),
		coverage: [
			"Checks: missing authored Default for Simple Production UI / Default Production trigger; Production Counter payment versus live Enable/Disable Counter Rules.",
			"Payment checks follow local Condition tree references and exact Counter namespaces, retaining OR/AND/NOT/veto uncertainty and query overlap. They exclude Show/Hide, immediate consumers and decreases that cannot make that Rule block progress. They do not evaluate the complete gate or future duration Influences.",
			"No supported findings is not proof of safe or complete gameplay. Advisories never block Save/Build, change content or advance a Board.",
		],
	};
};

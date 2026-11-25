// long-file: 375 lines; one native report resolves the selected LLVM source spans for Churn assertions.
import { Effect } from "effect";
import { ActionBranches } from "../constant/ActionBranches";
import { AdvanceBranches } from "../constant/AdvanceBranches";
import { AllocationBranches } from "../constant/AllocationBranches";
import { ConditionBranches } from "../constant/ConditionBranches";
import { DeadlineBranches } from "../constant/DeadlineBranches";
import { DropBranches } from "../constant/DropBranches";
import { HoldBranches } from "../constant/HoldBranches";
import { IntervalBranches } from "../constant/IntervalBranches";
import { NavigationBranches } from "../constant/NavigationBranches";
import { OrderBranches } from "../constant/OrderBranches";
import { OutcomeBranches } from "../constant/OutcomeBranches";
import { PatternBranches } from "../constant/PatternBranches";
import { PlacementBranches } from "../constant/PlacementBranches";
import { PresenceBranches } from "../constant/PresenceBranches";
import { QueryBranches } from "../constant/QueryBranches";
import { ReachBranches } from "../constant/ReachBranches";
import { ReceiveBranches } from "../constant/ReceiveBranches";
import { RestoreBranches } from "../constant/RestoreBranches";
import { RoutingBranches } from "../constant/RoutingBranches";
import { SettlementBranches } from "../constant/SettlementBranches";
import { ViewBranches } from "../constant/ViewBranches";
import { readProfileFx } from "./readProfileFx";

/** Reads the native comparisons that correspond to the probe's verified pulse expectations. */
export const readNativeCoverageFx = ({
	addon,
	output,
	branchProfile,
}: {
	addon: string;
	output: string;
	branchProfile: string;
}) =>
	Effect.gen(function* () {
		const sourceFn = yield* readProfileFx(addon, output, branchProfile);
		const condition = sourceFn(ConditionBranches);
		const reach = sourceFn(ReachBranches);
		const pattern = sourceFn(PatternBranches);
		const presence = sourceFn(PresenceBranches);
		const outcome = sourceFn(OutcomeBranches);
		const advance = sourceFn(AdvanceBranches);
		const order = sourceFn(OrderBranches.apply);
		const start = sourceFn(OrderBranches.start);
		const contact = sourceFn(ReceiveBranches.contact);
		const move = sourceFn(ReceiveBranches.move);
		const interval = sourceFn(IntervalBranches);
		const restore = sourceFn(RestoreBranches.restore);
		const query = sourceFn(QueryBranches);
		const command = sourceFn(HoldBranches.command);
		const complete = sourceFn(HoldBranches.complete);
		const cancel = sourceFn(HoldBranches.cancel);
		const target = sourceFn(HoldBranches.target);
		const swap = sourceFn(HoldBranches.swap);
		const collect = sourceFn(ViewBranches.collect);
		const hint = sourceFn(ViewBranches.hint);
		const detail = sourceFn(ViewBranches.detail);
		const layout = sourceFn(ViewBranches.layout);
		const inspect = sourceFn(ViewBranches.inspect);
		const instances = sourceFn(ViewBranches.instances);
		const transfer = sourceFn(SettlementBranches.transfer);
		const playlist = sourceFn(SettlementBranches.playlist);
		const uiActivation = sourceFn(ActionBranches.ui);
		const boardActivation = sourceFn(ActionBranches.tool);
		const cancelProduction = sourceFn(ActionBranches.cancel);
		const drop = sourceFn(DropBranches.execute);
		const classifyDrop = sourceFn(DropBranches.classify);
		const preview = sourceFn(DropBranches.preview);
		const allocation = sourceFn(AllocationBranches.match);
		const productionFailure = sourceFn(AllocationBranches.failure);
		const relocate = sourceFn(AllocationBranches.relocate);
		const gameStart = sourceFn(NavigationBranches.start);
		const artwork = sourceFn(NavigationBranches.artwork);
		const navigation = sourceFn(NavigationBranches.navigation);
		const routing = sourceFn(RoutingBranches.search);
		const placement = sourceFn(PlacementBranches);
		const admission = sourceFn(RoutingBranches.admission);
		const status = sourceFn(RoutingBranches.status);
		const deadlines = sourceFn(DeadlineBranches);
		const { branches } = ConditionBranches;
		const boundFn = (bound: (typeof branches.counterRange)["minimum" | "maximum"]) => ({
			present: condition.branchFn(bound.present),
			inclusive: condition.branchFn(bound.inclusive),
			rejected: condition.branchFn(bound.rejected),
		});
		return {
			source: condition.source,
			sourceSha256: condition.sourceSha256,
			counterRange: {
				valueSnapshot: condition.branchFn(branches.counterRange.valueSnapshot),
				minimum: boundFn(branches.counterRange.minimum),
				maximum: boundFn(branches.counterRange.maximum),
			},
			prerequisites: {
				snapshot: condition.branchFn(branches.prerequisites.snapshot),
				withoutExplanation: condition.branchFn(branches.prerequisites.withoutExplanation),
				fitsMask: condition.branchFn(branches.prerequisites.fitsMask),
				maskMatches: condition.branchFn(branches.prerequisites.maskMatches),
				hasCounter: condition.branchFn(branches.prerequisites.hasCounter),
				firstMissing: condition.branchFn(branches.prerequisites.firstMissing),
				missingWithoutExplanation: condition.branchFn(
					branches.prerequisites.missingWithoutExplanation,
				),
				missingHasHint: condition.branchFn(branches.prerequisites.missingHasHint),
				missing: condition.branchFn(branches.prerequisites.missing),
			},
			hasCounterCase: condition.branchFn(branches.hasCounterCase),
			hasCounterSnapshot: condition.branchFn(branches.hasCounterSnapshot),
			timeBounds: condition.branchFn(branches.timeBounds),
			linearFrom: condition.branchFn(branches.linearFrom),
			linearUntil: condition.branchFn(branches.linearUntil),
			wrappedFrom: condition.branchFn(branches.wrappedFrom),
			wrappedUntil: condition.branchFn(branches.wrappedUntil),
			populationReach: condition.branchFn(branches.populationReach),
			populationSnapshot: condition.branchFn(branches.populationSnapshot),
			populationMinimum: condition.branchFn(branches.populationMinimum),
			populationMaximum: condition.branchFn(branches.populationMaximum),
			spaceDefinition: condition.branchFn(branches.spaceDefinition),
			spaceSnapshot: condition.branchFn(branches.spaceSnapshot),
			patternSnapshot: condition.branchFn(branches.patternSnapshot),
			logic: {
				isAnd: condition.branchFn(branches.logic.isAnd),
				undecided: condition.branchFn(branches.logic.undecided),
				nextChild: condition.branchFn(branches.logic.nextChild),
				orRejected: condition.branchFn(branches.logic.orRejected),
				withoutExplanation: condition.branchFn(branches.logic.withoutExplanation),
				blockingHint: condition.branchFn(branches.logic.blockingHint),
				noLastHint: condition.branchFn(branches.logic.noLastHint),
				pastLastHint: condition.branchFn(branches.logic.pastLastHint),
			},
			atmosphere: {
				snapshot: condition.branchFn(branches.atmosphere.snapshot),
				namedSpace: condition.branchFn(branches.atmosphere.namedSpace),
				missingSpace: condition.branchFn(branches.atmosphere.missingSpace),
				differentAtmosphere: condition.branchFn(branches.atmosphere.differentAtmosphere),
				noPhase: condition.branchFn(branches.atmosphere.noPhase),
				phase: condition.branchFn(branches.atmosphere.phase),
			},
			reach: {
				source: reach.source,
				sourceSha256: reach.sourceSha256,
				self: reach.branchFn(ReachBranches.branches.self),
				far: reach.branchFn(ReachBranches.branches.far),
				close: reach.branchFn(ReachBranches.branches.close),
				near: reach.branchFn(ReachBranches.branches.near),
			},
			pattern: {
				source: pattern.source,
				sourceSha256: pattern.sourceSha256,
				occupancy: pattern.branchFn(PatternBranches.branches.occupancy),
				required: pattern.branchFn(PatternBranches.branches.required),
				empty: pattern.branchFn(PatternBranches.branches.empty),
				rejected: pattern.branchFn(PatternBranches.branches.rejected),
			},
			presence: {
				source: presence.source,
				sourceSha256: presence.sourceSha256,
				mask: presence.branchFn(PresenceBranches.branches.mask),
				listMatch: presence.branchFn(PresenceBranches.branches.listMatch),
			},
			outcome: {
				source: outcome.source,
				sourceSha256: outcome.sourceSha256,
				precomputed: outcome.branchFn(OutcomeBranches.branches.precomputed),
				gated: {
					dispatch: outcome.branchFn(OutcomeBranches.branches.gated),
					unavailable: outcome.branchFn(OutcomeBranches.branches.unavailable),
					noEligible: outcome.branchFn(OutcomeBranches.branches.noEligible),
					oneEligible: outcome.branchFn(OutcomeBranches.branches.oneEligible),
					boundary: outcome.branchFn(OutcomeBranches.branches.weightBoundary),
				},
				guaranteed: outcome.branchFn(OutcomeBranches.branches.guaranteed),
				nonzero: outcome.branchFn(OutcomeBranches.branches.nonzero),
				chanceTicket: outcome.branchFn(OutcomeBranches.branches.chanceTicket),
			},
			runWhile: {
				source: advance.source,
				sourceSha256: advance.sourceSha256,
				runnable: advance.branchFn(AdvanceBranches.branches.runnable),
				ready: advance.branchFn(AdvanceBranches.branches.ready),
			},
			order: {
				source: order.source,
				sourceSha256: order.sourceSha256,
				startSource: start.source,
				startSourceSha256: start.sourceSha256,
				self: order.branchFn(OrderBranches.apply.branches.self),
				accepted: order.branchFn(OrderBranches.apply.branches.accepted),
				candidate: order.branchFn(OrderBranches.apply.branches.candidate),
				busy: start.branchFn(OrderBranches.start.branches.busy),
				shortage: start.branchFn(OrderBranches.start.branches.shortage),
			},
			receive: {
				source: contact.source,
				sourceSha256: contact.sourceSha256,
				moveSource: move.source,
				moveSourceSha256: move.sourceSha256,
				applyOwner: contact.branchFn(ReceiveBranches.contact.branches.applyOwner),
				missingSubject: contact.branchFn(ReceiveBranches.contact.branches.missingSubject),
				refused: move.branchFn(ReceiveBranches.move.branches.refused),
			},
			interval: {
				source: interval.source,
				sourceSha256: interval.sourceSha256,
				settled: interval.branchFn(IntervalBranches.branches.settled),
				retiredOwner: advance.branchFn(AdvanceBranches.branches.retiredOwner),
				retiredBeforePulse: advance.branchFn(AdvanceBranches.branches.retiredBeforePulse),
			},
			restore: {
				source: restore.source,
				sourceSha256: restore.sourceSha256,
				querySource: query.source,
				querySourceSha256: query.sourceSha256,
				validated: query.branchFn(QueryBranches.branches.validate),
				atmospheres: restore.branchFn(RestoreBranches.restore.branches.atmospheres),
			},
			hold: {
				sources: [
					command,
					complete,
					cancel,
					target,
					swap,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				start: command.branchFn(HoldBranches.command.branches.start),
				job: complete.branchFn(HoldBranches.complete.branches.heldOwner),
				pulse: advance.branchFn(AdvanceBranches.branches.heldOwner),
				cancel: cancel.branchFn(HoldBranches.cancel.branches.gesture),
				target: target.branchFn(HoldBranches.target.branches.stale),
				swap: swap.branchFn(HoldBranches.swap.branches.sameBoard),
			},
			view: {
				sources: [
					query,
					collect,
					hint,
					detail,
					layout,
					inspect,
					instances,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				watchedJob: collect.branchFn(ViewBranches.collect.branches.watchedJob),
				paid: hint.branchFn(ViewBranches.hint.branches.paid),
				unseenMaterial: hint.branchFn(ViewBranches.hint.branches.unseenMaterial),
				unavailable: detail.branchFn(ViewBranches.detail.branches.missing),
				retiredCounters: detail.branchFn(ViewBranches.detail.branches.retiredCounters),
				board: query.branchFn(QueryBranches.branches.board),
				world: query.branchFn(QueryBranches.branches.world),
				missingLayout: layout.branchFn(ViewBranches.layout.branches.missing),
				missingItem: inspect.branchFn(ViewBranches.inspect.branches.missing),
				duplicateInstance: instances.branchFn(ViewBranches.instances.branches.duplicate),
				missingInstance: instances.branchFn(ViewBranches.instances.branches.missing),
				instanceOnBoard: instances.branchFn(ViewBranches.instances.branches.onBoard),
			},
			settlement: {
				sources: [
					transfer,
					playlist,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				differentCounter: transfer.branchFn(SettlementBranches.transfer.branches.different),
				unchangedPlaylist: playlist.branchFn(SettlementBranches.playlist.branches.unchanged),
			},
			action: {
				sources: [
					uiActivation,
					boardActivation,
					cancelProduction,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				stale: uiActivation.branchFn(ActionBranches.ui.branches.stale),
				open: uiActivation.branchFn(ActionBranches.ui.branches.open),
				started: uiActivation.branchFn(ActionBranches.ui.branches.started),
				manyRecipes: boardActivation.branchFn(ActionBranches.tool.branches.manyRecipes),
				missingJob: cancelProduction.branchFn(ActionBranches.cancel.branches.missing),
				disabledCancel: cancelProduction.branchFn(ActionBranches.cancel.branches.disabled),
			},
			drop: {
				sources: [
					drop,
					classifyDrop,
					command,
					preview,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				reject: drop.branchFn(DropBranches.execute.branches.reject),
				ignore: drop.branchFn(DropBranches.execute.branches.ignore),
				move: drop.branchFn(DropBranches.execute.branches.move),
				contact: drop.branchFn(DropBranches.execute.branches.contact),
				exactIgnore: classifyDrop.branchFn(DropBranches.classify.branches.exactIgnore),
				exactSource: classifyDrop.branchFn(DropBranches.classify.branches.exactSource),
				exactTarget: classifyDrop.branchFn(DropBranches.classify.branches.exactTarget),
				semantic: command.branchFn(HoldBranches.command.branches.semanticDrop),
				exact: command.branchFn(HoldBranches.command.branches.exactDrop),
				assistance: preview.branchFn(DropBranches.preview.branches.assistance),
			},
			allocation: {
				sources: [
					allocation,
					productionFailure,
					relocate,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				heldMaterial: allocation.branchFn(AllocationBranches.match.branches.heldMaterial),
				chainRoot: allocation.branchFn(AllocationBranches.match.branches.chainRoot),
				shortage: productionFailure.branchFn(AllocationBranches.failure.branches.missing),
				retiredMaterial: relocate.branchFn(AllocationBranches.relocate.branches.retired),
			},
			navigation: {
				sources: [
					gameStart,
					artwork,
					navigation,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				secondStart: gameStart.branchFn(NavigationBranches.start.branches.alreadyStarted),
				artwork: artwork.branchFn(NavigationBranches.artwork.branches.selected),
				global: navigation.branchFn(NavigationBranches.navigation.branches.global),
				noPrevious: navigation.branchFn(NavigationBranches.navigation.branches.noPrevious),
			},
			routing: {
				sources: [
					routing,
					placement,
					admission,
					status,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				groupTargets: routing.branchFn(RoutingBranches.search.branches.groupTargets),
				earlierTarget: routing.branchFn(RoutingBranches.search.branches.earlierTarget),
				noChoice: routing.branchFn(RoutingBranches.search.branches.noChoice),
				masked: routing.branchFn(RoutingBranches.search.branches.masked),
				positioned: placement.branchFn(PlacementBranches.branches.explicit),
				hidden: admission.branchFn(RoutingBranches.admission.branches.hidden),
				shown: status.branchFn(RoutingBranches.status.branches.shown),
			},
			deadlines: {
				source: deadlines.source,
				sourceSha256: deadlines.sourceSha256,
				expansion: deadlines.branchFn(DeadlineBranches.branches.expansion),
				candidate: deadlines.branchFn(DeadlineBranches.branches.candidate),
			},
			transport: {
				sources: [
					advance,
					placement,
				].map(({ source, sourceSha256 }) => ({
					source,
					sourceSha256,
				})),
				loop: advance.branchFn(AdvanceBranches.branches.loop),
				inventory: placement.branchFn(PlacementBranches.branches.inventory),
				previous: placement.branchFn(PlacementBranches.branches.previous),
			},
		};
	});

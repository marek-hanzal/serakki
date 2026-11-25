import { ActionBranches } from "./ActionBranches";
import { AdvanceBranches } from "./AdvanceBranches";
import { AllocationBranches } from "./AllocationBranches";
import { ConditionBranches } from "./ConditionBranches";
import { DeadlineBranches } from "./DeadlineBranches";
import { DropBranches } from "./DropBranches";
import { HoldBranches } from "./HoldBranches";
import { IntervalBranches } from "./IntervalBranches";
import { NavigationBranches } from "./NavigationBranches";
import { OrderBranches } from "./OrderBranches";
import { OutcomeBranches } from "./OutcomeBranches";
import { PatternBranches } from "./PatternBranches";
import { PlacementBranches } from "./PlacementBranches";
import { PresenceBranches } from "./PresenceBranches";
import { QueryBranches } from "./QueryBranches";
import { ReachBranches } from "./ReachBranches";
import { ReceiveBranches } from "./ReceiveBranches";
import { RestoreBranches } from "./RestoreBranches";
import { RoutingBranches } from "./RoutingBranches";
import { SettlementBranches } from "./SettlementBranches";
import { ViewBranches } from "./ViewBranches";

/** The same source files are frozen for replay and selected from the LLVM export. */
export const CoverageSources = [
	ConditionBranches,
	ReachBranches,
	PatternBranches,
	PresenceBranches,
	OutcomeBranches,
	AdvanceBranches,
	OrderBranches.apply,
	OrderBranches.start,
	ReceiveBranches.contact,
	ReceiveBranches.move,
	IntervalBranches,
	QueryBranches,
	RestoreBranches.restore,
	...Object.values(RoutingBranches),
	PlacementBranches,
	DeadlineBranches,
	...Object.values(HoldBranches),
	...Object.values(ViewBranches),
	...Object.values(SettlementBranches),
	...Object.values(ActionBranches),
	...Object.values(DropBranches),
	...Object.values(AllocationBranches),
	...Object.values(NavigationBranches),
] as const;

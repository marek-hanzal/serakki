#pragma once

#include "outcome/type/prepared_table.hpp"
#include "production_job/service/start_line.hpp"

namespace serakki {
[[nodiscard]] OutcomeStatus apply_order(RuntimeDraft &draft, const ResolvedOrder &order,
                                        const PreparedTable &table, const GameConfig &config,
                                        RuntimeIdentity &identity, ConditionEvaluator &conditions,
                                        MaterialAllocationScratch &materials,
                                        EngineProfile *profile = nullptr);
} // namespace serakki

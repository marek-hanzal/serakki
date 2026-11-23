#include "production/fn/failure.hpp"

#include "error/failure.hpp"
#include "production/schema/start_block.hpp"
#include "production/schema/start_refusal.hpp"

#include <cstdint>
#include <string>
#include <utility>

namespace serakki::production {

neon::Failure failure(StartRefusal refusal) {
    using neon::Failure;
    using neon::FailureField;
    using neon::SingleJobRef;
    using neon::WireErrorCode;

    switch (refusal.block) {
    case StartBlock::held:
        return Failure(
            WireErrorCode::item_held,
            {{FailureField::item_id, refusal.owner}},
            "The Item is held by an interaction."
        );
    case StartBlock::busy:
        return Failure(
            WireErrorCode::job_owner_busy,
            {{FailureField::owner_item_id, refusal.owner},
             {FailureField::job_ids, SingleJobRef{refusal.blocking_job}}},
            "Production owner already has paid work."
        );
    case StartBlock::available:
    case StartBlock::run_while:
        return Failure(
            WireErrorCode::line_run_unavailable,
            {{FailureField::owner_item_id, refusal.owner},
             {FailureField::production_uid, refusal.recipe},
             {FailureField::reason, "disabled"}},
            "Production cannot start."
        );
    case StartBlock::shortage:
        return Failure(
            WireErrorCode::line_run_unavailable,
            {{FailureField::owner_item_id, refusal.owner},
             {FailureField::production_uid, refusal.recipe},
             {FailureField::reason, "input-unavailable"},
             {FailureField::input_index, static_cast<std::uint64_t>(refusal.input_index)}},
            "Production cannot start."
        );
    }
    std::unreachable();
}

}

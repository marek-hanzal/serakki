#pragma once

#include "board-location/schema/location.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "identity/schema/identity.hpp"
#include "error/failure.hpp"
#include "config/config_types.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::runtime {
class Runtime;
}

namespace neon {
class Config;

struct EvalFrame {
    serakki::runtime::Runtime &world;
    serakki::runtime::undo::Mark pop_mark = 0;     // undo_mark of pinned population snapshot
    serakki::runtime::undo::Mark ctx_mark = 0;     // undo_mark of pre-effect context snapshot (usually == pop_mark)
    serakki::runtime::undo::Mark self_mark = 0;    // undo_mark where self_slot was captured (usually == ctx_mark)
    serakki::slot::Slot self_slot = kNoSlot;     // captured Self slot (kNoSlot if none)
    serakki::identity::Identity subject_id = 0;
    std::optional<serakki::board::location::Location> origin;
    DefRef author{};
};

class ConditionEvaluator {
  public:
    explicit ConditionEvaluator(const Config &cfg);

    [[nodiscard]] ConditionResult evaluate(DefRef cond, const EvalFrame &frame, bool explain = false);
    [[nodiscard]] ConditionResult evaluate_uid(serakki::uid::Uid uid, const EvalFrame &frame, bool explain = false);

    /* Construct has bound this Condition index to the Item definition in frame.author. */
    [[nodiscard]] ConditionResult evaluate_bound(DefIdx condition_idx, const EvalFrame &frame, bool explain = false);

  private:
    struct GroupFrame {
        std::uint32_t head = 0;
        std::uint32_t first = kNoDef;
        std::uint32_t rejected = kNoDef;
    };

    ConditionResult execute(const CondProgram *prog, serakki::uid::Uid uid, const EvalFrame &frame, bool explain);

    const Config &cfg_;
    std::vector<GroupFrame> groups_;
};

} // namespace neon

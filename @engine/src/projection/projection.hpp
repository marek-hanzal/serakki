#pragma once

#include "board-view/schema/view.hpp"
#include "condition/schema/result.hpp"
#include "detail-view/schema/view.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "detail-view/schema/line.hpp"

#include <optional>

namespace serakki {
namespace detail {
namespace subject {
struct Subject;
}  // namespace subject
}  // namespace detail
}  // namespace serakki

namespace serakki::runtime {
class Runtime;
}

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::condition {
struct Scratch;
}

namespace neon {
class Config;
struct ItemDef;

class ProjectionService {
  public:
    ProjectionService(
        const Config &cfg,
        serakki::condition::Scratch &condition_scratch,
        serakki::production::input::Scratch &input_scratch
    )
        : cfg_(cfg), condition_scratch_(condition_scratch), input_scratch_(input_scratch) {}

    [[nodiscard]] serakki::uid::Uid material_for(serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot);
    [[nodiscard]] bool shortcut_available(serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot);
    [[nodiscard]] bool control_enabled(
        serakki::runtime::Runtime &world,
        serakki::slot::Slot owner_slot,
        DefIdx recipe_idx,
        std::optional<serakki::identity::Identity> job_id = {}
    );

    [[nodiscard]] serakki::board::view::View build_board(serakki::runtime::Runtime &world, serakki::identity::Identity space_id);

    /*
     * Computes the Detail for a live or retained Item and orders visible
     * lines for the host. A watch with no subject has no Detail.
     */
    [[nodiscard]] std::optional<serakki::detail::view::View>
    build_detail(serakki::runtime::Runtime &world, const serakki::detail::subject::Subject &subject);

    /*
     * Evaluates a Recipe's bound Condition on its live owner. An omitted
     * gate is open. Detail and Studio request the failed rule when needed.
     */
    [[nodiscard]] serakki::condition::Result
    eval_recipe_gate(serakki::runtime::Runtime &world, serakki::slot::Slot owner_slot, DefIdx condition_idx, bool explain);

  private:
    serakki::detail::view::Line build_detail_line(
        serakki::runtime::Runtime &world,
        const ItemDef &item,
        DefIdx recipe_idx,
        serakki::slot::Slot owner_slot,
        std::optional<serakki::slot::Slot> active_job_slot
    );

    const Config &cfg_;
    serakki::condition::Scratch &condition_scratch_;
    serakki::production::input::Scratch &input_scratch_;
};

} // namespace neon

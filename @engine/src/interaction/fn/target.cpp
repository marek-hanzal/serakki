#include "interaction/fn/target.hpp"

#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/target.hpp"
#include "interaction-view/schema/view.hpp"

#include <cstdint>
#include <optional>
#include <utility>

namespace serakki::interaction {

    void target(
        std::optional<view::View> &active,
        std::uint64_t interaction_id,
        std::uint64_t revision,
        std::optional<view::Target> destination
    ) noexcept {
        if (!active || active->id != interaction_id || active->invalidated != view::Invalidation::none ||
            revision <= active->target_rev) {
            return;
        }
        active->target_rev = revision;
        active->target = std::move(destination);
    }

} // namespace serakki::interaction

#include "outcome/fn/apply.hpp"

#include "board-location/schema/location.hpp"
#include "config/config_types.hpp"
#include "counter/fn/apply.hpp"
#include "counter-transfer/fn/apply.hpp"
#include "error/failure.hpp"
#include "item-remove/fn/apply.hpp"
#include "item-replace/fn/apply.hpp"
#include "item-replace/schema/replacement.hpp"
#include "kernel/types.hpp"
#include "move/fn/execute.hpp"
#include "outcome-placement/fn/apply.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/scratch.hpp"
#include "production-order/fn/apply.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime/service/runtime.hpp"
#include "space-navigation/fn/apply.hpp"
#include "space-reset/fn/apply.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <cstdint>
#include <expected>
#include <optional>
#include <string>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::move {
struct Selection;
}

namespace serakki::outcome::plan {
struct Atmosphere;
struct Counter;
struct Navigation;
struct Order;
struct Placement;
struct Playlist;
struct Remove;
struct Replace;
struct Reset;
struct Time;
struct Transfer;
}

namespace serakki::outcome {

neon::OutcomeStatus apply(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const plan::Plan &plan,
    serakki::random::RandomService &random,
    Scratch &scratch,
    serakki::production::input::Scratch &inputs
) {
    if (plan.effects.empty()) return {};
    const auto &spaces = runtime.spaces();
    const auto origin_slot = spaces.find(plan.origin.space);
    if (origin_slot == neon::kNoSlot) return {};
    std::uint16_t remaining_moves = neon::kMoveAllowance;
    std::optional<serakki::item::replace::Replacement> last_replacement;

    for (const auto &effect : plan.effects) {
        /* Retired Space slots stay reserved until the enclosing transaction settles. */
        if (!spaces[origin_slot].alive) break;
        auto status = std::visit(
            [&](const auto &selected) -> neon::OutcomeStatus {
                using Effect = std::decay_t<decltype(selected)>;

                if constexpr (std::is_same_v<Effect, plan::Counter>) {
                    const auto owner_slot = runtime.items().find(selected.owner_id);
                    if (owner_slot == neon::kNoSlot || runtime.items().definition_index(owner_slot) != plan.owner_def.idx)
                        return {};
                    if (runtime.items().hold(owner_slot) != 0) return std::unexpected(held(selected.owner_id));
                    serakki::counter::apply(runtime, records, owner_slot, selected);
                    return {};
                } else if constexpr (std::is_same_v<Effect, plan::Transfer>) {
                    return serakki::counter::transfer::apply(runtime, selected, last_replacement);
                } else if constexpr (std::is_same_v<Effect, plan::Time>) {
                    runtime.set_time(selected.time);
                    return {};
                } else if constexpr (std::is_same_v<Effect, plan::Atmosphere>) {
                    if (spaces.find(selected.space) == neon::kNoSlot) return {};
                    runtime.select_atmosphere(selected.space, selected.atmosphere_uid, selected.duration_ms);
                    return {};
                } else if constexpr (std::is_same_v<Effect, plan::Playlist>) {
                    if (!selected.playlist.found()) {
                        throw neon::Failure(
                            neon::WireErrorCode::invalid_runtime,
                            "Playlist Outcome references an unknown playlist."
                        );
                    }
                    runtime.set_playlist(selected.playlist.uid);
                    return {};
                } else if constexpr (std::is_same_v<Effect, plan::Remove>) {
                    return serakki::item::remove::apply(runtime, records, selected, plan.owner_def.idx);
                } else if constexpr (std::is_same_v<Effect, plan::Replace>) {
                    auto replacement = serakki::item::replace::apply(runtime, records, selected, plan.owner_def.idx);
                    if (!replacement) return std::unexpected(std::move(replacement.error()));
                    if (*replacement) last_replacement = std::move(*replacement);
                    return {};
                } else if constexpr (std::is_same_v<Effect, plan::Navigation>) {
                    return serakki::space::navigation::apply(runtime, records, selected);
                } else if constexpr (std::is_same_v<Effect, plan::Reset>) {
                    return serakki::space::reset::apply(runtime, records, selected);
                } else if constexpr (std::is_same_v<Effect, serakki::move::Selection>) {
                    return serakki::move::execute(
                        runtime, records, selected, plan.population_mark, random, remaining_moves, scratch, inputs
                    );
                } else if constexpr (std::is_same_v<Effect, plan::Order>) {
                    return serakki::production::order::apply(
                        runtime, records, selected, plan, scratch.condition, inputs
                    );
                } else if constexpr (std::is_same_v<Effect, plan::Placement>) {
                    return serakki::outcome::placement::apply(
                        runtime, records, selected, plan.owner_def.idx, random, scratch.placement
                    );
                }
            },
            effect
        );
        if (!status) return status;
    }

    return {};
}

}

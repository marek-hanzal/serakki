#include "outcome/fn/apply.hpp"
#include "atmosphere/fn/override.hpp"
#include "board-location/schema/location.hpp"
#include "clock/fn/set.hpp"
#include "counter-transfer/fn/apply.hpp"
#include "counter/fn/apply.hpp"
#include "definition/schema/reference.hpp"
#include "item-remove/fn/apply.hpp"
#include "item-replace/fn/apply.hpp"
#include "item-replace/schema/replacement.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "move/fn/execute.hpp"
#include "outcome-placement/fn/apply.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/refusal.hpp"
#include "outcome/schema/scratch.hpp"
#include "playlist/fn/select.hpp"
#include "production-order/fn/apply.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-navigation/fn/apply.hpp"
#include "space-reset/fn/apply.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/spaces.hpp"

#include <cstdint>
#include <expected>
#include <optional>
#include <type_traits>
#include <utility>
#include <vector>

namespace serakki::move {
    struct Selection;
}

namespace serakki::outcome {
    struct Playlist;
    struct Time;
} // namespace serakki::outcome

namespace serakki::outcome::plan {
    struct Atmosphere;
    struct Counter;
    struct Navigation;
    struct Order;
    struct Placement;
    struct Remove;
    struct Replace;
    struct Reset;
    struct Transfer;
} // namespace serakki::outcome::plan

namespace serakki::outcome {

    Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const plan::Plan &plan,
        serakki::random::State &random,
        Scratch &scratch,
        serakki::production::input::Scratch &inputs
    ) {
        if (plan.effects.empty()) {
            return {};
        }
        const auto &spaces = session.spaces;
        const auto origin_slot = serakki::space::find(spaces, plan.origin.space);
        if (origin_slot == slot::kNoSlot) {
            return {};
        }
        /*
         * One application can attempt this many Move effects. Each nested
         * Outcome application counts its own attempts.
         */
        constexpr std::uint16_t kMoveAllowance = 128;
        std::uint16_t remaining_moves = kMoveAllowance;
        std::optional<serakki::item::replace::Replacement> last_replacement;

        for (const auto &effect : plan.effects) {
            /* Retired Space slots stay reserved until the enclosing transaction settles. */
            if (!spaces.rows[origin_slot].alive) {
                break;
            }
            auto status = std::visit(
                [&](const auto &selected) -> Status {
                    using Effect = std::decay_t<decltype(selected)>;

                    if constexpr (std::is_same_v<Effect, plan::Counter>) {
                        const auto owner_slot = serakki::item::find(session.items, selected.owner_id);
                        if (owner_slot == slot::kNoSlot ||
                            session.items.definitions[owner_slot] != plan.owner_def.index) {
                            return {};
                        }
                        if (session.items.holds[owner_slot] != 0) {
                            return std::unexpected(held(selected.owner_id));
                        }
                        serakki::counter::apply(session, records, owner_slot, selected);
                        return {};
                    } else if constexpr (std::is_same_v<Effect, plan::Transfer>) {
                        return serakki::counter::transfer::apply(session, selected, last_replacement);
                    } else if constexpr (std::is_same_v<Effect, Time>) {
                        serakki::clock::set(session, selected.time);
                        return {};
                    } else if constexpr (std::is_same_v<Effect, plan::Atmosphere>) {
                        const auto space_slot = serakki::space::find(spaces, selected.space);
                        if (space_slot == slot::kNoSlot) {
                            return {};
                        }
                        serakki::atmosphere::select(session, space_slot, selected.atmosphere_idx, selected.duration_ms);
                        return {};
                    } else if constexpr (std::is_same_v<Effect, Playlist>) {
                        serakki::playlist::select(session, selected.playlist_uid);
                        return {};
                    } else if constexpr (std::is_same_v<Effect, plan::Remove>) {
                        return serakki::item::remove::apply(session, records, selected, plan.owner_def.index);
                    } else if constexpr (std::is_same_v<Effect, plan::Replace>) {
                        auto replacement =
                            serakki::item::replace::apply(session, records, selected, plan.owner_def.index);
                        if (!replacement) {
                            return std::unexpected(std::move(replacement.error()));
                        }
                        if (*replacement) {
                            last_replacement = std::move(*replacement);
                        }
                        return {};
                    } else if constexpr (std::is_same_v<Effect, plan::Navigation>) {
                        return serakki::space::navigation::apply(session, records, selected);
                    } else if constexpr (std::is_same_v<Effect, plan::Reset>) {
                        return serakki::space::reset::apply(session, records, selected);
                    } else if constexpr (std::is_same_v<Effect, serakki::move::Selection>) {
                        return serakki::move::execute(
                            session,
                            records,
                            selected,
                            plan.population_mark,
                            random,
                            remaining_moves,
                            scratch,
                            inputs
                        );
                    } else if constexpr (std::is_same_v<Effect, plan::Order>) {
                        return serakki::production::order::apply(
                            session,
                            records,
                            selected,
                            plan,
                            scratch.condition,
                            inputs
                        );
                    } else if constexpr (std::is_same_v<Effect, plan::Placement>) {
                        return serakki::outcome::placement::apply(
                            session,
                            records,
                            selected,
                            plan.owner_def.index,
                            random,
                            scratch.placement
                        );
                    }
                },
                effect
            );
            if (!status) {
                return status;
            }
        }

        return {};
    }

} // namespace serakki::outcome

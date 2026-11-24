#include "presentation-hint/fn/select.hpp"

#include "board-location/schema/location.hpp"
#include "board-observation/schema/actor.hpp"
#include "board-observation/schema/board.hpp"
#include "board-view/schema/actor.hpp"
#include "board-view/schema/view.hpp"
#include "detail-subject/schema/subject.hpp"
#include "identity/schema/identity.hpp"
#include "item-reference/schema/board.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "location/schema/location.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation-fact/schema/job_started.hpp"
#include "presentation-hint/schema/hint.hpp"
#include "presentation-hint/schema/observation.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <optional>
#include <span>
#include <type_traits>
#include <variant>
#include <vector>

namespace serakki::presentation::fact {
    struct Audio;
    struct MaterialConsumed;
    struct MoveContact;
    struct Placement;
} // namespace serakki::presentation::fact

namespace serakki::presentation::hint {

    using serakki::identity::Identity;
    using serakki::presentation::fact::Audio;
    using serakki::presentation::fact::Fact;
    using serakki::presentation::fact::JobStarted;
    using serakki::presentation::fact::MaterialConsumed;
    using serakki::presentation::fact::MoveContact;
    using serakki::presentation::fact::Placement;
    using serakki::slot::Slot;
    using serakki::uid::Uid;

    namespace {

        /* Match the captured Item and its definition across the two actor lists. */
        template <typename Actor>
        const Actor *find_actor(const std::vector<Actor> &actors, Identity id, Uid uid) noexcept {
            for (const auto &actor : actors) {
                if (actor.id == id && actor.item_uid == uid) {
                    return &actor;
                }
            }
            return nullptr;
        }

        /* Prefer the material the host already rendered, including for retired actors. */
        std::optional<Uid> find_material(
            const serakki::board::observation::Board &previous,
            const serakki::board::view::View &board,
            const serakki::item::reference::Board &actor
        ) noexcept {
            if (const auto *seen = find_actor(previous.actors, actor.id, actor.def_uid)) {
                return seen->material_uid;
            }
            if (const auto *current = find_actor(board.actors, actor.id, actor.def_uid)) {
                return current->material_uid;
            }
            return std::nullopt;
        }

    } // namespace

    std::vector<Hint> select(
        std::span<const Fact> facts,
        const serakki::item::Items &items,
        const Observation &observation
    ) {
        if (observation.reset_pending || facts.empty()) {
            return {};
        }
        std::vector<Hint> selected;
        if (!observation.board) {
            const auto *watched = observation.watched;
            if (!watched || watched->removed) {
                return selected;
            }
            selected.reserve(facts.size());
            for (const auto &fact : facts) {
                const auto *started = std::get_if<JobStarted>(&fact.payload);
                if (started && started->owner == watched->item_id) {
                    selected.push_back({fact, 0, 0, nullptr});
                }
            }
            return selected;
        }

        const auto *previous = observation.previous;
        if (!previous || previous->epoch != observation.epoch) {
            return selected;
        }
        const auto &board = *observation.board;
        const Identity space = board.space;
        const auto on_board = [&](Identity id) noexcept {
            const Slot slot = serakki::item::find(items, id);
            return slot != slot::kNoSlot && items.locations[slot].space == space;
        };
        selected.reserve(facts.size());
        for (const auto &fact : facts) {
            if (fact.space != space) {
                continue;
            }
            std::visit(
                [&](const auto &payload) {
                    using Type = std::decay_t<decltype(payload)>;
                    if constexpr (std::is_same_v<Type, JobStarted> || std::is_same_v<Type, Audio>) {
                        selected.push_back({fact, 0, 0, nullptr});
                    } else if constexpr (std::is_same_v<Type, MaterialConsumed>) {
                        if (previous->space != space ||
                            !find_actor(previous->actors, payload.source, payload.item_uid) ||
                            on_board(payload.source) || !on_board(payload.owner)) {
                            return;
                        }
                        selected.push_back({fact, 0, 0, nullptr});
                    } else if constexpr (std::is_same_v<Type, MoveContact>) {
                        const auto source_material = find_material(*previous, board, payload.source);
                        const auto target_material = find_material(*previous, board, payload.target);
                        if (!source_material || !target_material) {
                            return;
                        }
                        selected.push_back({fact, *source_material, *target_material, nullptr});
                    } else if constexpr (std::is_same_v<Type, Placement>) {
                        const auto *actor = find_actor(board.actors, payload.item.id, payload.item.def_uid);
                        if (!actor || actor->position != payload.item.location) {
                            return;
                        }
                        const bool show_origin = payload.origin && payload.origin->location.space == space &&
                                                 (std::ranges::any_of(
                                                      previous->actors,
                                                      [&](const serakki::board::observation::Actor &seen) {
                                                          return seen.id == payload.origin->item;
                                                      }
                                                  ) ||
                                                  on_board(payload.origin->item));
                        selected.push_back({fact, actor->material_uid, 0, show_origin ? &*payload.origin : nullptr});
                    }
                },
                fact.payload
            );
        }
        return selected;
    }

} // namespace serakki::presentation::hint

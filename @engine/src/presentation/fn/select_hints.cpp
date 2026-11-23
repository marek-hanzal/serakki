#include "board-observation/schema/board.hpp"
#include "board-view/schema/view.hpp"
#include "session/presentation.hpp"
#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "item-reference/schema/board.hpp"
#include "presentation-hint/schema/hint.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"
#include "board-observation/schema/actor.hpp"
#include "board-view/schema/actor.hpp"
#include "detail-subject/schema/subject.hpp"
#include "item-state/schema/item_state.hpp"
#include "location/schema/location.hpp"

#include <algorithm>
#include <optional>
#include <type_traits>
#include <variant>
#include <vector>

namespace neon {

using serakki::identity::Identity;
using serakki::runtime::Runtime;
using serakki::slot::Slot;
using serakki::uid::Uid;

namespace {

template <typename Actor>
const Actor *find_actor(const std::vector<Actor> &actors, Identity id, Uid uid) noexcept {
    for (const auto &a : actors) {
        if (a.id == id && a.item_uid == uid) return &a;
    }
    return nullptr;
}

std::optional<Uid> find_material(
    const serakki::board::observation::Board &prev,
    const serakki::board::view::View &cur,
    const serakki::item::reference::Board &actor
) noexcept {
    if (const auto *b = find_actor(prev.actors, actor.id, actor.def_uid)) return b->material_uid;
    if (const auto *a = find_actor(cur.actors, actor.id, actor.def_uid)) return a->material_uid;
    return {};
}

}

std::vector<serakki::presentation::hint::Hint> Presentation::select_hints(
    const Runtime &world, const serakki::board::view::View *board, const serakki::board::observation::Board *previous
) const {
    const Identity space = world.current_space();
    auto on_board = [&](Identity id) noexcept {
        const Slot s = world.items().find(id);
        return s != kNoSlot && world.items().location(s).space == space;
    };

    std::vector<serakki::presentation::hint::Hint> emitted;

    if (!reset_) {
        emitted.reserve(facts_.size());
        for (const auto &fact : facts_) {
            if (board) {
                if (!previous || previous->epoch != epoch_ || fact.space != space) continue;
            } else {
                const auto *ps = std::get_if<ProdStartedFact>(&fact.payload);
                if (!ps || !watch_ || subject_.removed || ps->owner != subject_.item_id) continue;
            }
            std::visit(
                [&](const auto &v) {
                    using T = std::decay_t<decltype(v)>;
                    if constexpr (std::is_same_v<T, ProdStartedFact> || std::is_same_v<T, AudioFact>) {
                        emitted.push_back({fact, 0, 0, nullptr});
                    } else if constexpr (std::is_same_v<T, MatConsumedFact>) {
                        if (previous->space != space || !find_actor(previous->actors, v.source, v.item_uid) ||
                            on_board(v.source) || !on_board(v.owner))
                            return;
                        emitted.push_back({fact, 0, 0, nullptr});
                    } else if constexpr (std::is_same_v<T, MoveContactFact>) {
                        const auto sm = find_material(*previous, *board, v.source);
                        const auto tm = find_material(*previous, *board, v.target);
                        if (!sm || !tm) return;
                        emitted.push_back({fact, *sm, *tm, nullptr});
                    } else if constexpr (std::is_same_v<T, PlaceOriginFact>) {
                        const auto *vis = find_actor(board->actors, v.item.id, v.item.def_uid);
                        if (!vis || vis->position != v.item.location) return;
                        const bool show_orig =
                            v.origin && v.origin->location.space == space &&
                            (std::ranges::any_of(previous->actors, [&](const serakki::board::observation::Actor &a) {
                                 return a.id == v.origin->item;
                             }) ||
                             on_board(v.origin->item));
                        emitted.push_back({fact, vis->material_uid, 0, show_orig ? &*v.origin : nullptr});
                    }
                },
                fact.payload
            );
        }
    }

    return emitted;
}

}

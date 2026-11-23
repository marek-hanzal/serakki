#include "skb3-hint/fn/write.hpp"

#include "board-location/schema/location.hpp"
#include "item-reference/schema/board.hpp"
#include "presentation-hint/schema/hint.hpp"
#include "session/presentation.hpp"
#include "uid/schema/uid.hpp"
#include "skb3-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <type_traits>
#include <variant>

namespace serakki::skb3::hint {
namespace {

void write_hint_actor(Writer &writer, const serakki::item::reference::Board &actor, serakki::uid::Uid material_uid) {
    writer::varint(writer, actor.id);
    location::write(writer, actor.location);
    writer::varint(writer, actor.def_uid);
    writer::varint(writer, material_uid);
}

}

void write(Writer &writer, const serakki::presentation::hint::Hint &hint) {
    const auto &fact = hint.fact;
    std::visit(
        [&](const auto &v) {
            using T = std::decay_t<decltype(v)>;
            if constexpr (std::is_same_v<T, neon::Presentation::ProdStartedFact>) {
                writer::u8(writer, 0);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                writer::varint(writer, v.owner);
                writer::varint(writer, v.recipe);
            } else if constexpr (std::is_same_v<T, neon::Presentation::AudioFact>) {
                writer::u8(writer, 1);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                writer::u8(writer, static_cast<std::uint8_t>(v.event));
                writer::u8(writer, v.strength_quarters);
            } else if constexpr (std::is_same_v<T, neon::Presentation::MatConsumedFact>) {
                writer::u8(writer, 2);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                writer::varint(writer, v.source);
                writer::varint(writer, v.owner);
            } else if constexpr (std::is_same_v<T, neon::Presentation::MoveContactFact>) {
                writer::u8(writer, 3);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                write_hint_actor(writer, v.source, hint.source_material);
                write_hint_actor(writer, v.target, hint.target_material);
            } else if constexpr (std::is_same_v<T, neon::Presentation::PlaceOriginFact>) {
                writer::u8(writer, 4);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                write_hint_actor(writer, v.item, hint.source_material);
                writer::boolean(writer, hint.origin != nullptr);
                if (const auto *origin = hint.origin) {
                    writer::varint(writer, origin->item);
                    location::write(writer, origin->location);
                }
            }
        },
        fact.payload
    );
}

}

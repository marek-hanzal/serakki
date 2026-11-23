#include "skb3-hint/fn/write.hpp"

#include "board-location/schema/location.hpp"
#include "item-reference/schema/board.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation-fact/schema/origin.hpp"
#include "presentation-hint/schema/hint.hpp"
#include "uid/schema/uid.hpp"
#include "skb3-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <type_traits>
#include <variant>

namespace serakki::presentation::fact {
struct Audio;
struct JobStarted;
struct MaterialConsumed;
struct MoveContact;
struct Placement;
}

namespace serakki::skb3::hint {

using serakki::presentation::fact::Audio;
using serakki::presentation::fact::JobStarted;
using serakki::presentation::fact::MaterialConsumed;
using serakki::presentation::fact::MoveContact;
using serakki::presentation::fact::Placement;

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
        [&](const auto &payload) {
            using Type = std::decay_t<decltype(payload)>;
            if constexpr (std::is_same_v<Type, JobStarted>) {
                writer::u8(writer, 0);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                writer::varint(writer, payload.owner);
                writer::varint(writer, payload.recipe);
            } else if constexpr (std::is_same_v<Type, Audio>) {
                writer::u8(writer, 1);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                writer::u8(writer, static_cast<std::uint8_t>(payload.sound));
                writer::u8(writer, payload.strength_quarters);
            } else if constexpr (std::is_same_v<Type, MaterialConsumed>) {
                writer::u8(writer, 2);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                writer::varint(writer, payload.source);
                writer::varint(writer, payload.owner);
            } else if constexpr (std::is_same_v<Type, MoveContact>) {
                writer::u8(writer, 3);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                write_hint_actor(writer, payload.source, hint.source_material);
                write_hint_actor(writer, payload.target, hint.target_material);
            } else if constexpr (std::is_same_v<Type, Placement>) {
                writer::u8(writer, 4);
                writer::varint(writer, fact.sequence);
                writer::varint(writer, fact.space);
                write_hint_actor(writer, payload.item, hint.source_material);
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

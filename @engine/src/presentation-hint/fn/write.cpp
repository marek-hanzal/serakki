#include "presentation-hint/fn/write.hpp"

#include "board-location/fn/write.hpp"
#include "board-location/schema/location.hpp"
#include "item-reference/schema/board.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation-fact/schema/origin.hpp"
#include "presentation-hint/schema/hint.hpp"
#include "skb3-writer/fn/write.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <type_traits>
#include <variant>

namespace serakki::presentation::fact {
    struct Audio;
    struct JobStarted;
    struct MaterialConsumed;
    struct MoveContact;
    struct Placement;
} // namespace serakki::presentation::fact

namespace serakki::presentation::hint::skb3 {

    namespace wire = serakki::skb3;

    using serakki::presentation::fact::Audio;
    using serakki::presentation::fact::JobStarted;
    using serakki::presentation::fact::MaterialConsumed;
    using serakki::presentation::fact::MoveContact;
    using serakki::presentation::fact::Placement;

    namespace {

        void write_hint_actor(
            serakki::skb3::Writer &writer,
            const serakki::item::reference::Board &actor,
            serakki::uid::Uid material_uid
        ) {
            wire::writer::varint(writer, actor.id);
            serakki::board::location::skb3::write(writer, actor.location);
            wire::writer::varint(writer, actor.def_uid);
            wire::writer::varint(writer, material_uid);
        }

    } // namespace

    void write(serakki::skb3::Writer &writer, const serakki::presentation::hint::Hint &hint) {
        const auto &fact = hint.fact;
        std::visit(
            [&](const auto &payload) {
                using Type = std::decay_t<decltype(payload)>;
                if constexpr (std::is_same_v<Type, JobStarted>) {
                    wire::writer::u8(writer, 0);
                    wire::writer::varint(writer, fact.sequence);
                    wire::writer::varint(writer, fact.space);
                    wire::writer::varint(writer, payload.owner);
                    wire::writer::varint(writer, payload.recipe);
                } else if constexpr (std::is_same_v<Type, Audio>) {
                    wire::writer::u8(writer, 1);
                    wire::writer::varint(writer, fact.sequence);
                    wire::writer::varint(writer, fact.space);
                    wire::writer::u8(writer, static_cast<std::uint8_t>(payload.sound));
                    wire::writer::u8(writer, payload.strength_quarters);
                } else if constexpr (std::is_same_v<Type, MaterialConsumed>) {
                    wire::writer::u8(writer, 2);
                    wire::writer::varint(writer, fact.sequence);
                    wire::writer::varint(writer, fact.space);
                    wire::writer::varint(writer, payload.source);
                    wire::writer::varint(writer, payload.owner);
                } else if constexpr (std::is_same_v<Type, MoveContact>) {
                    wire::writer::u8(writer, 3);
                    wire::writer::varint(writer, fact.sequence);
                    wire::writer::varint(writer, fact.space);
                    write_hint_actor(writer, payload.source, hint.source_material);
                    write_hint_actor(writer, payload.target, hint.target_material);
                } else if constexpr (std::is_same_v<Type, Placement>) {
                    wire::writer::u8(writer, 4);
                    wire::writer::varint(writer, fact.sequence);
                    wire::writer::varint(writer, fact.space);
                    write_hint_actor(writer, payload.item, hint.source_material);
                    wire::writer::boolean(writer, hint.origin != nullptr);
                    if (const auto *origin = hint.origin) {
                        wire::writer::varint(writer, origin->item);
                        serakki::board::location::skb3::write(writer, origin->location);
                    }
                }
            },
            fact.payload
        );
    }

} // namespace serakki::presentation::hint::skb3

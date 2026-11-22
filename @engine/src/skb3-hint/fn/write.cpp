#include "skb3-hint/fn/write.hpp"
#include "skb3/service/writer.hpp"
#include "board-location/schema/location.hpp"
#include "movement/movement.hpp"
#include "presentation-hint/schema/hint.hpp"
#include "session/presentation.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <type_traits>
#include <variant>

namespace serakki::skb3::hint {
namespace {

void write_hint_actor(Writer &writer, const neon::SemanticDropSource &actor, serakki::uid::Uid material_uid) {
    writer.varint(actor.id);
    writer.write_loc(actor.location);
    writer.varint(actor.def_uid);
    writer.varint(material_uid);
}

}

void write(Writer &writer, const serakki::presentation::hint::Hint &hint) {
    const auto &fact = hint.fact;
    std::visit(
        [&](const auto &v) {
            using T = std::decay_t<decltype(v)>;
            if constexpr (std::is_same_v<T, neon::Presentation::ProdStartedFact>) {
                writer.u8(0);
                writer.varint(fact.sequence);
                writer.varint(fact.space);
                writer.varint(v.owner);
                writer.varint(v.recipe);
            } else if constexpr (std::is_same_v<T, neon::Presentation::AudioFact>) {
                writer.u8(1);
                writer.varint(fact.sequence);
                writer.varint(fact.space);
                writer.u8(static_cast<std::uint8_t>(v.event));
                writer.u8(v.strength_quarters);
            } else if constexpr (std::is_same_v<T, neon::Presentation::MatConsumedFact>) {
                writer.u8(2);
                writer.varint(fact.sequence);
                writer.varint(fact.space);
                writer.varint(v.source);
                writer.varint(v.owner);
            } else if constexpr (std::is_same_v<T, neon::Presentation::MoveContactFact>) {
                writer.u8(3);
                writer.varint(fact.sequence);
                writer.varint(fact.space);
                write_hint_actor(writer, v.source, hint.source_material);
                write_hint_actor(writer, v.target, hint.target_material);
            } else if constexpr (std::is_same_v<T, neon::Presentation::PlaceOriginFact>) {
                writer.u8(4);
                writer.varint(fact.sequence);
                writer.varint(fact.space);
                write_hint_actor(writer, v.item, hint.source_material);
                writer.bool_val(hint.origin != nullptr);
                if (const auto *origin = hint.origin) {
                    writer.varint(origin->item);
                    writer.write_loc(origin->location);
                }
            }
        },
        fact.payload
    );
}

}

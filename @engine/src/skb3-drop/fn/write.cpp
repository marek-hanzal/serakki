#include "skb3-drop/fn/write.hpp"
#include "skb3/service/writer.hpp"
#include "skb3-drop/schema/kind.hpp"

#include "board-location/schema/location.hpp"
#include "config/config_types.hpp"

#include <cstdint>
#include <optional>
#include <type_traits>
#include <variant>

namespace serakki::skb3::drop {
namespace {

/*
 * Writes the revision issued by relocation and both Board cells. A Swap
 * writes this layout once for each participant.
 */
void write_moved(Writer &writer, const neon::MovedActor &actor) {
    writer.varint(actor.id);
    writer.varint(actor.rev);
    writer.write_loc(actor.previous);
    writer.write_loc(actor.location);
}

/*
 * Writes the Item reference from before contact. The optional current
 * reference follows when that Item survived the interaction.
 */
void write_interacted_actor(Writer &writer, const neon::InteractedActor &actor) {
    writer.varint(actor.id);
    writer.varint(actor.prev_rev);
    writer.write_loc(actor.previous);
    writer.bool_val(actor.current.has_value());
    if (actor.current) {
        writer.varint(actor.current->id);
        writer.varint(actor.current->def_uid);
        writer.varint(actor.current->rev);
        writer.write_loc(actor.current->location);
    }
}

}

void write(Writer &writer, const neon::DropResult &result) {
    std::visit(
        [&](const auto &entry) {
            using ResultType = std::decay_t<decltype(entry)>;
            if constexpr (std::is_same_v<ResultType, neon::DropMoved>) {
                writer.u8(static_cast<std::uint8_t>(Kind::move));
                write_moved(writer, entry.actor);
            } else if constexpr (std::is_same_v<ResultType, neon::DropSwapped>) {
                writer.u8(static_cast<std::uint8_t>(Kind::swap));
                write_moved(writer, entry.source);
                write_moved(writer, entry.target);
            } else if constexpr (std::is_same_v<ResultType, neon::DropInteracted>) {
                writer.u8(static_cast<std::uint8_t>(Kind::interaction));
                writer.varint(entry.rule_uid);
                writer.u8(entry.on == neon::ContactOn::apply ? 0U : 1U);
                write_interacted_actor(writer, entry.source);
                write_interacted_actor(writer, entry.target.actor);
                writer.varint(entry.target.def_uid);
            } else if constexpr (std::is_same_v<ResultType, neon::DropIgnored>) {
                writer.u8(static_cast<std::uint8_t>(Kind::ignored));
                writer.varint(entry.id);
                writer.write_loc(entry.location);
            } else if constexpr (std::is_same_v<ResultType, neon::DropRejected>) {
                writer.u8(static_cast<std::uint8_t>(Kind::reject));
                writer.u8(static_cast<std::uint8_t>(entry.reason));
                writer.varint(entry.id);
                writer.bool_val(entry.target != 0);
                if (entry.target) writer.varint(entry.target);
            }
        },
        result
    );
}

}

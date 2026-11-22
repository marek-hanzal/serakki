#include "skb3-drop/fn/write.hpp"

#include "skb3-drop/schema/kind.hpp"
#include "board-location/schema/location.hpp"
#include "config/config_types.hpp"
#include "skb3-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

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
    writer::varint(writer, actor.id);
    writer::varint(writer, actor.rev);
    location::write(writer, actor.previous);
    location::write(writer, actor.location);
}

/*
 * Writes the Item reference from before contact. The optional current
 * reference follows when that Item survived the interaction.
 */
void write_interacted_actor(Writer &writer, const neon::InteractedActor &actor) {
    writer::varint(writer, actor.id);
    writer::varint(writer, actor.prev_rev);
    location::write(writer, actor.previous);
    writer::boolean(writer, actor.current.has_value());
    if (actor.current) {
        writer::varint(writer, actor.current->id);
        writer::varint(writer, actor.current->def_uid);
        writer::varint(writer, actor.current->rev);
        location::write(writer, actor.current->location);
    }
}

}

void write(Writer &writer, const neon::DropResult &result) {
    std::visit(
        [&](const auto &entry) {
            using ResultType = std::decay_t<decltype(entry)>;
            if constexpr (std::is_same_v<ResultType, neon::DropMoved>) {
                writer::u8(writer, static_cast<std::uint8_t>(Kind::move));
                write_moved(writer, entry.actor);
            } else if constexpr (std::is_same_v<ResultType, neon::DropSwapped>) {
                writer::u8(writer, static_cast<std::uint8_t>(Kind::swap));
                write_moved(writer, entry.source);
                write_moved(writer, entry.target);
            } else if constexpr (std::is_same_v<ResultType, neon::DropInteracted>) {
                writer::u8(writer, static_cast<std::uint8_t>(Kind::interaction));
                writer::varint(writer, entry.rule_uid);
                writer::u8(writer, entry.on == neon::ContactOn::apply ? 0U : 1U);
                write_interacted_actor(writer, entry.source);
                write_interacted_actor(writer, entry.target.actor);
                writer::varint(writer, entry.target.def_uid);
            } else if constexpr (std::is_same_v<ResultType, neon::DropIgnored>) {
                writer::u8(writer, static_cast<std::uint8_t>(Kind::ignored));
                writer::varint(writer, entry.id);
                location::write(writer, entry.location);
            } else if constexpr (std::is_same_v<ResultType, neon::DropRejected>) {
                writer::u8(writer, static_cast<std::uint8_t>(Kind::reject));
                writer::u8(writer, static_cast<std::uint8_t>(entry.reason));
                writer::varint(writer, entry.id);
                writer::boolean(writer, entry.target != 0);
                if (entry.target) writer::varint(writer, entry.target);
            }
        },
        result
    );
}

}

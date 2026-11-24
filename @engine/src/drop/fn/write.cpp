#include "drop/fn/write.hpp"

#include "board-location/fn/write.hpp"
#include "board-location/schema/location.hpp"
#include "contact/schema/direction.hpp"
#include "drop/schema/current_actor.hpp"
#include "drop/schema/interacted_actor.hpp"
#include "drop/schema/kind.hpp"
#include "drop/schema/moved_actor.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <optional>
#include <type_traits>
#include <variant>

namespace serakki {
    namespace drop {
        struct Ignored;
        struct Interacted;
        struct Moved;
        struct Rejected;
        struct Swapped;
    } // namespace drop
} // namespace serakki

namespace serakki::drop::skb3 {

    namespace wire = serakki::skb3;

    using serakki::drop::Kind;

    namespace {

        /*
         * Writes the revision issued by relocation and both Board cells. A Swap
         * writes this layout once for each participant.
         */
        void write_moved(serakki::skb3::Writer &writer, const serakki::drop::MovedActor &actor) {
            wire::writer::varint(writer, actor.id);
            wire::writer::varint(writer, actor.revision);
            serakki::board::location::skb3::write(writer, actor.previous);
            serakki::board::location::skb3::write(writer, actor.location);
        }

        /*
         * Writes the Item reference from before contact. The optional current
         * reference follows when that Item survived the interaction.
         */
        void write_interacted_actor(serakki::skb3::Writer &writer, const serakki::drop::InteractedActor &actor) {
            wire::writer::varint(writer, actor.id);
            wire::writer::varint(writer, actor.previous_revision);
            serakki::board::location::skb3::write(writer, actor.previous);
            wire::writer::boolean(writer, actor.current.has_value());
            if (actor.current) {
                wire::writer::varint(writer, actor.current->id);
                wire::writer::varint(writer, actor.current->def_uid);
                wire::writer::varint(writer, actor.current->revision);
                serakki::board::location::skb3::write(writer, actor.current->location);
            }
        }

    } // namespace

    void write(serakki::skb3::Writer &writer, const serakki::drop::Result &result) {
        std::visit(
            [&](const auto &entry) {
                using ResultType = std::decay_t<decltype(entry)>;
                if constexpr (std::is_same_v<ResultType, serakki::drop::Moved>) {
                    wire::writer::u8(writer, static_cast<std::uint8_t>(Kind::move));
                    write_moved(writer, entry.actor);
                } else if constexpr (std::is_same_v<ResultType, serakki::drop::Swapped>) {
                    wire::writer::u8(writer, static_cast<std::uint8_t>(Kind::swap));
                    write_moved(writer, entry.source);
                    write_moved(writer, entry.target);
                } else if constexpr (std::is_same_v<ResultType, serakki::drop::Interacted>) {
                    wire::writer::u8(writer, static_cast<std::uint8_t>(Kind::interaction));
                    wire::writer::varint(writer, entry.rule_uid);
                    wire::writer::u8(writer, entry.on == serakki::contact::Direction::apply ? 0U : 1U);
                    write_interacted_actor(writer, entry.source);
                    write_interacted_actor(writer, entry.target.actor);
                    wire::writer::varint(writer, entry.target.def_uid);
                } else if constexpr (std::is_same_v<ResultType, serakki::drop::Ignored>) {
                    wire::writer::u8(writer, static_cast<std::uint8_t>(Kind::ignored));
                    wire::writer::varint(writer, entry.id);
                    serakki::board::location::skb3::write(writer, entry.location);
                } else if constexpr (std::is_same_v<ResultType, serakki::drop::Rejected>) {
                    wire::writer::u8(writer, static_cast<std::uint8_t>(Kind::reject));
                    wire::writer::u8(writer, static_cast<std::uint8_t>(entry.reason));
                    wire::writer::varint(writer, entry.id);
                    wire::writer::boolean(writer, entry.target != 0);
                    if (entry.target) {
                        wire::writer::varint(writer, entry.target);
                    }
                }
            },
            result
        );
    }

} // namespace serakki::drop::skb3

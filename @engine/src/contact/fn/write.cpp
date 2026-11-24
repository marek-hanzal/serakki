#include "contact/fn/write.hpp"

#include "condition/schema/result.hpp"
#include "condition/schema/rule_index.hpp"
#include "condition/schema/witness.hpp"
#include "contact/schema/refusal.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki::contact::skb3 {

    namespace wire = serakki::skb3;

    void write(serakki::skb3::Writer &writer, const Refusal &refusal) {
        wire::writer::varint(writer, refusal.rule_uid);
        wire::writer::u8(writer, refusal.receiver ? 1U : 0U);
        if (refusal.changed_item) {
            wire::writer::u8(writer, 0);
            wire::writer::varint(writer, refusal.changed_item);
            return;
        }

        wire::writer::u8(writer, 1);
        const auto &condition = refusal.condition;
        const std::uint8_t flags = static_cast<std::uint8_t>(
            (condition.active ? 1U : 0U) | (condition.has_hint ? 2U : 0U) | (condition.condition_uid ? 4U : 0U) |
            (condition.witness.group_uid ? 8U : 0U) |
            (condition.witness.rule_index != serakki::condition::kNoRule ? 16U : 0U)
        );
        wire::writer::u8(writer, flags);
        if (condition.condition_uid) {
            wire::writer::varint(writer, condition.condition_uid);
        }
        if (condition.witness.group_uid) {
            wire::writer::varint(writer, condition.witness.group_uid);
        }
        if (condition.witness.rule_index != serakki::condition::kNoRule) {
            wire::writer::varint(writer, condition.witness.rule_index);
        }
    }

} // namespace serakki::contact::skb3

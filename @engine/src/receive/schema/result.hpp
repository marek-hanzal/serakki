#pragma once

#include "item-record/schema/interaction_record.hpp"

#include <cstdint>
#include <optional>

namespace serakki::receive {

    /*
     * Successful internal.applyReceive result. Snapshot indices refer to the
     * same command's Records and let SKB3 publish the participants as they
     * looked on either side of the contact, even if one was removed.
     */
    struct Result {
        /*
         * Contact record with the original participant identities and chosen rule.
         */
        serakki::item::record::InteractionRecord interaction{};

        /*
         * Index of the source capture taken before any contact writes.
         */
        std::uint32_t source_before = 0;

        /*
         * Index of the target capture taken before any contact writes.
         */
        std::uint32_t target_before = 0;

        /*
         * Capture index of the source if that identity survives the contact.
         */
        std::optional<std::uint32_t> source_after;

        /*
         * Capture index of the target if that identity survives the contact.
         */
        std::optional<std::uint32_t> target_after;
    };

} // namespace serakki::receive

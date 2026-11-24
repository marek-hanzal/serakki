#include "group/fn/compile.hpp"

#include "config/fn/claim.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "group/fn/find.hpp"
#include "group/schema/catalog.hpp"
#include "group/schema/membership.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <array>
#include <string>
#include <vector>

namespace serakki::group {

    namespace value = skb3::value;

    using serakki::error::WireErrorCode;

    Catalog compile(skb3::value::Value authored, serakki::config::Builder &builder) {
        if (!value::is_array(authored)) {
            throw error::make(WireErrorCode::invalid_message, "groups must be array.");
        }
        if (value::size(authored) > Membership::kLimit) {
            throw error::make(WireErrorCode::invalid_message, "Too many Group definitions.");
        }

        Catalog catalog;
        catalog.uids.reserve(value::size(authored));
        for (const auto entry : authored) {
            const uid::Uid group_uid = uid::read(value::tuple<1>(entry).front());
            config::claim(builder, group_uid);
            catalog.uids.push_back(group_uid);
        }
        return catalog;
    }

    Membership compile(skb3::value::Value authored, const Catalog &catalog) {
        if (!value::is_array(authored)) {
            throw error::make(WireErrorCode::invalid_message, "item.groups must be array.");
        }

        Membership membership;
        bool has_duplicate = false;
        for (const auto entry : authored) {
            const auto index = find(catalog, uid::read(entry));
            if (index == definition::kNoIndex) {
                throw error::make(WireErrorCode::invalid_message, "Item references a missing Group.");
            }
            const auto bit = Membership::Mask{1} << index;
            has_duplicate |= (membership.mask & bit) != 0;
            membership.mask |= bit;
        }
        /*
         * UID reads and catalog lookup take precedence over duplicate diagnosis,
         * including for entries after the first repeated Group.
         */
        if (has_duplicate) {
            throw error::make(WireErrorCode::invalid_message, "Item Group memberships must be unique.");
        }
        return membership;
    }

} // namespace serakki::group

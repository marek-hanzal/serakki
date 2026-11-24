#include "playlist/fn/compile.hpp"

#include "config/fn/claim.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "playlist/schema/catalog.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <unordered_set>

namespace serakki::playlist {

    namespace value = skb3::value;

    using serakki::config::Builder;
    using serakki::error::WireErrorCode;

    Catalog compile(skb3::value::Value authored, Builder &builder) {
        if (!value::is_object(authored)) {
            throw error::make(WireErrorCode::invalid_message, "music must be object.");
        }

        Catalog catalog;
        if (const auto playlists = value::find(authored, "playlists")) {
            if (!value::is_object(*playlists)) {
                throw error::make(WireErrorCode::invalid_message, "music.playlists must be object.");
            }
            catalog.uids.reserve(value::size(*playlists));
            for (const auto entry : *playlists) {
                const auto uid = uid::read(entry.key);
                config::claim(builder, uid);
                catalog.uids.insert(uid);
            }
        }
        catalog.default_uid = uid::read(authored, "defaultPlaylistUid", true);
        if (catalog.default_uid != 0 && !catalog.uids.contains(catalog.default_uid)) {
            throw error::make(WireErrorCode::invalid_message, "Default playlist definition is missing.");
        }
        return catalog;
    }

} // namespace serakki::playlist

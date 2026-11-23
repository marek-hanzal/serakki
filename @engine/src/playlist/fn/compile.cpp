#include "playlist/fn/compile.hpp"

#include "config/config_builder.hpp"
#include "error/failure.hpp"
#include "playlist/schema/catalog.hpp"
#include "skb3-value/schema/value.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <unordered_set>

namespace serakki::playlist {

using neon::ConfigBuilder;
using neon::Failure;
using neon::WireErrorCode;

Catalog compile(skb3::value::Value authored, ConfigBuilder &builder) {
    if (!authored.is_object()) throw Failure(WireErrorCode::invalid_message, "music must be object.");

    Catalog catalog;
    if (const auto playlists = authored.find("playlists")) {
        if (!playlists->is_object())
            throw Failure(WireErrorCode::invalid_message, "music.playlists must be object.");
        catalog.uids.reserve(playlists->size());
        for (const auto entry : *playlists) {
            const auto uid = ConfigBuilder::read_uid_key(entry.key());
            builder.own_uid(uid);
            catalog.uids.insert(uid);
        }
    }
    catalog.default_uid = ConfigBuilder::read_opt_uid(authored, "defaultPlaylistUid", true);
    if (catalog.default_uid != 0 && !catalog.uids.contains(catalog.default_uid))
        throw Failure(WireErrorCode::invalid_message, "Default playlist definition is missing.");
    return catalog;
}

}

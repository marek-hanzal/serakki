#pragma once

namespace serakki::config {
    struct Builder;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::playlist {

    struct Catalog;

    /*
     * Registers the authored Music playlists in the project's UID pool and
     * admits the optional default against that collection.
     */
    [[nodiscard]] Catalog compile(skb3::value::Value authored, serakki::config::Builder &builder);

} // namespace serakki::playlist

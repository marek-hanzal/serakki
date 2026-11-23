#pragma once

namespace neon {
struct ConfigBuilder;
}

namespace serakki::skb3::value {
class Value;
}

namespace serakki::playlist {

struct Catalog;

/*
 * Registers the authored Music playlists in the project's UID pool and
 * admits the optional default against that collection.
 */
[[nodiscard]] Catalog compile(skb3::value::Value authored, neon::ConfigBuilder &builder);

}

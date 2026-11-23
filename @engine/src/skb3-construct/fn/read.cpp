#include "skb3-construct/fn/read.hpp"
#include "skb3-tree/fn/read.hpp"
#include "skb3-tree/fn/root.hpp"
#include "skb3-tree/schema/tree.hpp"
#include "skb3-message/schema/kind.hpp"
#include "error/failure.hpp"
#include "checkpoint/fn/read.hpp"
#include "skb3-construct/schema/request.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "config/config.hpp"
#include "random/service/random_service.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"

#include <cstdint>
#include <limits>
#include <memory>
#include <utility>
#include <string>
#include <variant>

namespace serakki::skb3::construct {
namespace {

[[noreturn]] void invalid_message(const char *reason) {
    throw neon::Failure(neon::WireErrorCode::invalid_message, reason);
}

}

Request read(std::string_view bytes) {
    using serakki::random::RandomService;
    auto r = reader::open(bytes);
    reader::header(r, serakki::skb3::message::Kind::construct);
    tree::Tree config_tree;
    tree::read(r, config_tree);
    const bool simple = reader::boolean(r);
    const std::uint8_t init_kind = reader::u8(r);
    if (r.failed) reader::require_complete(r);

    if (init_kind == 0U) {
        RandomService::Words words{};
        for (std::uint32_t i = 0; i < 4; ++i) {
            const auto encoded_word = reader::safe_int(r, false);
            if (encoded_word > std::numeric_limits<RandomService::Word>::max())
                invalid_message("Random word out of u32 range.");
            words[i] = static_cast<RandomService::Word>(encoded_word);
        }
        reader::require_complete(r);
        auto cfg = std::make_unique<neon::Config>(neon::Config::compile(tree::root(config_tree)));
        (void)RandomService(words);
        return {std::move(cfg), words, simple};
    }
    if (init_kind == 1U) {
        auto cfg = std::make_unique<neon::Config>(neon::Config::compile(tree::root(config_tree)));
        auto checkpoint = serakki::checkpoint::skb3::read(r, *cfg);
        return {std::move(cfg), std::move(checkpoint), simple};
    }
    invalid_message("Unknown initial world kind.");
}

}

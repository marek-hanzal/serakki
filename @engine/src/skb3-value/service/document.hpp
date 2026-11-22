#pragma once

#include "skb3-value/schema/member.hpp"
#include "skb3-value/schema/node.hpp"
#include "skb3-value/schema/value.hpp"

#include <cstdint>
#include <string_view>
#include <vector>

namespace serakki::skb3 {
struct Reader;
}

namespace serakki::skb3::value {

/**
 * Holds the parsed SKB3 value while the authored Config is compiled.
 * Its keys and strings refer to the input bytes for the document's lifetime.
 */
class Document {
  public:
    Document() = default;

    void parse_value(Reader &reader);
    void parse_standalone(std::string_view bytes);

    [[nodiscard]] Value root() const noexcept {
        return nodes_.empty() ? Value{} : Value{this, 0};
    }

  private:
    friend class Value;
    const char *raw_base_ = nullptr;
    std::vector<Node> nodes_;
    std::vector<std::uint32_t> array_items_;
    std::vector<Member> object_members_;
};

}

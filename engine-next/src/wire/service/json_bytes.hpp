#pragma once

#include <cstddef>
#include <cstdint>
#include <nlohmann/json.hpp>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::next {

struct JsonBytesStatistics {
    std::size_t bytes = 0, capacity = 0, growths = 0;
};

// One synchronous producer owns byte capacity and DOM traversal scratch. Views
// borrow until mutation; the host copies them into JS ownership before complete.
// Growths count byte-buffer capacity increases in the current response, not
// traversal allocations, Runtime pages or process RSS.
class JsonBytes {
  public:
    JsonBytes() = default;
    JsonBytes(const JsonBytes &) = delete;
    JsonBytes &operator=(const JsonBytes &) = delete;
    JsonBytes(JsonBytes &&) = delete;
    JsonBytes &operator=(JsonBytes &&) = delete;

    void clear() noexcept;
    void raw(std::string_view text);
    void character(char value);
    void integer(std::uint64_t value);
    void number(double value);
    void boolean(bool value);
    void value(const nlohmann::ordered_json &root);
    [[nodiscard]] std::string_view view() const noexcept { return bytes_; }
    void release() noexcept;
    [[nodiscard]] JsonBytesStatistics last_completed() const noexcept { return completed_; }
    void complete() noexcept;

  private:
    struct Cursor {
        nlohmann::ordered_json::const_iterator next, end;
        bool object = false, separator = false;
    };
    void quoted(std::string_view text);
    void signed_integer(std::int64_t value);

    std::string bytes_;
    std::vector<Cursor> cursors_;
    std::size_t growths_ = 0;
    JsonBytesStatistics completed_;
};

// Input owns numeric values and UTF-8 strings. Object-close normalization gives
// JS array-index enumeration without a second traversal of the completed DOM.
// A lexical -0 integer is retained as floating negative zero before admission.
[[nodiscard]] nlohmann::ordered_json parse_numeric_json(std::string_view source);

} // namespace serakki::next

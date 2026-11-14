#pragma once

#include "runtime_memory/service/runtime_memory.hpp"

#include <cstddef>
#include <cstdint>
#include <memory_resource>
#include <nlohmann/json.hpp>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace serakki {
struct JsonOutputStatistics {
    std::size_t bytes = 0, capacity = 0, growths = 0;
};
struct JsonRecordRow {
    std::string_view key;
    std::size_t index;
};

// One synchronous producer owns bytes and scratch. A completed view is consumed
// by the NAPI copy before another begin()/append/free; no global or arena lease.
class JsonOutput {
  public:
    JsonOutput();
    // The byte allocator points at this owner's counter resource.
    JsonOutput(const JsonOutput &) = delete;
    JsonOutput &operator=(const JsonOutput &) = delete;
    JsonOutput(JsonOutput &&) = delete;
    JsonOutput &operator=(JsonOutput &&) = delete;
    void begin() noexcept;
    void complete() noexcept;
    void release() noexcept;
    void raw(std::string_view trusted_json);
    void character(char value);
    void string(std::string_view utf8);
    void signed_integer(std::int64_t value);
    void unsigned_integer(std::uint64_t value);
    void number(double value);
    void boolean(bool value);
    void value(const nlohmann::ordered_json &value);
    [[nodiscard]] std::string_view view() const noexcept;
    [[nodiscard]] JsonOutputStatistics last_completed() const noexcept;
    // This named WireJsonSource -> captured DOM boundary currently admits UTF-8.
    // A future UTF-16 codec must capture escapes here, not feed lone surrogates
    // directly to nlohmann's scalar-only UTF-8 parser.
    [[nodiscard]] nlohmann::ordered_json captured_dom_from_wire() const;

    // Record views borrow pinned input only until finish_record(). A duplicate
    // keeps its first position and selects its last row without a history map.
    void begin_record() noexcept;
    void record_key(std::string_view key);
    [[nodiscard]] std::span<const JsonRecordRow> record_rows();
    void finish_record() noexcept;

  private:
    struct DomCursor {
        const nlohmann::ordered_json *source;
        nlohmann::ordered_json::const_iterator next;
        bool object, comma = false;
    };
    CountingMemoryResource bytes_memory_;
    std::pmr::string bytes_;
    std::pmr::vector<DomCursor> cursors_;
    std::pmr::vector<JsonRecordRow> record_;
    std::pmr::vector<std::size_t> record_order_;
    std::size_t allocations_at_begin_ = 0;
    JsonOutputStatistics completed_;
};
} // namespace serakki

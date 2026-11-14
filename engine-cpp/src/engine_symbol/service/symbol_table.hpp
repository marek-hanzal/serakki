#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_memory/service/runtime_memory.hpp"

#include <compare>
#include <deque>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>

namespace serakki {

// Owns exact UTF-8 strings and their ordinal UTF-16 comparison keys. Every hot
// reference is a Symbol; neither lexical order nor equality depend on hash values.
class SymbolTable {
  public:
    explicit SymbolTable(std::shared_ptr<RuntimeMemory> memory);
    SymbolTable(const SymbolTable &) = delete;
    SymbolTable &operator=(const SymbolTable &) = delete;

    Symbol intern(std::string_view text);
    [[nodiscard]] std::optional<Symbol> find(std::string_view text) const;
    [[nodiscard]] std::string_view text(Symbol symbol) const;
    [[nodiscard]] std::strong_ordering compare(Symbol first, Symbol second) const;
    [[nodiscard]] std::size_t size() const noexcept;

  private:
    struct Entry {
        Entry(std::string_view source, std::pmr::memory_resource *memory);
        std::pmr::string text;
        std::pmr::u16string order;
    };

    std::shared_ptr<RuntimeMemory> memory_;
    // Deque growth preserves the string objects referenced by the lookup keys.
    std::pmr::deque<Entry> entries_;
    std::pmr::unordered_map<std::string_view, Symbol> by_text_;
};

} // namespace serakki

#include "engine_symbol/service/symbol_table.hpp"

#include <cstdint>
#include <limits>
#include <stdexcept>
#include <utility>

namespace serakki {
namespace {
std::shared_ptr<RuntimeMemory> checked_memory(std::shared_ptr<RuntimeMemory> memory) {
    if (!memory) {
        throw std::invalid_argument("SymbolTable requires a memory owner");
    }
    return memory;
}
} // namespace

SymbolTable::Entry::Entry(std::string_view source, std::pmr::memory_resource *memory)
    : text(source, memory), order(memory) {
    for (std::size_t index = 0; index < source.size();) {
        const auto lead = static_cast<unsigned char>(source[index++]);
        std::uint32_t codepoint = lead;
        std::uint32_t minimum = 0;
        unsigned int continuation = 0;
        if (lead >= 0xC2 && lead <= 0xDF) {
            codepoint = lead & 0x1FU;
            minimum = 0x80;
            continuation = 1;
        } else if (lead >= 0xE0 && lead <= 0xEF) {
            codepoint = lead & 0x0FU;
            minimum = 0x800;
            continuation = 2;
        } else if (lead >= 0xF0 && lead <= 0xF4) {
            codepoint = lead & 0x07U;
            minimum = 0x10000;
            continuation = 3;
        } else if (lead >= 0x80) {
            throw std::invalid_argument("Identity is not valid UTF-8");
        }
        for (unsigned int part = 0; part < continuation; ++part) {
            if (index == source.size()) {
                throw std::invalid_argument("Identity has a truncated UTF-8 sequence");
            }
            const auto byte = static_cast<unsigned char>(source[index++]);
            if ((byte & 0xC0U) != 0x80U) {
                throw std::invalid_argument("Identity has an invalid UTF-8 continuation");
            }
            codepoint = (codepoint << 6U) | (byte & 0x3FU);
        }
        if (codepoint < minimum || codepoint > 0x10FFFF ||
            (codepoint >= 0xD800 && codepoint <= 0xDFFF)) {
            throw std::invalid_argument("Identity has a noncanonical UTF-8 scalar");
        }
        if (codepoint <= 0xFFFF) {
            order.push_back(static_cast<char16_t>(codepoint));
        } else {
            codepoint -= 0x10000;
            order.push_back(static_cast<char16_t>(0xD800U + (codepoint >> 10U)));
            order.push_back(static_cast<char16_t>(0xDC00U + (codepoint & 0x3FFU)));
        }
    }
}

SymbolTable::SymbolTable(std::shared_ptr<RuntimeMemory> memory)
    : memory_(checked_memory(std::move(memory))), entries_(memory_.get()), by_text_(memory_.get()) {
}

Symbol SymbolTable::intern(std::string_view text) {
    if (const auto found = by_text_.find(text); found != by_text_.end()) {
        return found->second;
    }
    if (entries_.size() >= std::numeric_limits<std::uint32_t>::max()) {
        throw std::length_error("Interned identity capacity exhausted");
    }
    const Symbol symbol{static_cast<std::uint32_t>(entries_.size())};
    entries_.emplace_back(text, memory_.get());
    try {
        by_text_.emplace(std::string_view(entries_.back().text), symbol);
    } catch (...) {
        entries_.pop_back();
        throw;
    }
    return symbol;
}

std::optional<Symbol> SymbolTable::find(std::string_view text) const {
    const auto found = by_text_.find(text);
    if (found == by_text_.end()) {
        return std::nullopt;
    }
    return found->second;
}

std::string_view SymbolTable::text(Symbol symbol) const { return entries_.at(symbol.index).text; }

std::strong_ordering SymbolTable::compare(Symbol first, Symbol second) const {
    return entries_.at(first.index).order <=> entries_.at(second.index).order;
}

std::size_t SymbolTable::size() const noexcept { return entries_.size(); }

} // namespace serakki

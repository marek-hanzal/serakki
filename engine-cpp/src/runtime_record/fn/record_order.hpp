#pragma once

#include <algorithm>
#include <charconv>
#include <cstdint>
#include <optional>
#include <string_view>

namespace serakki {

// JS property records enumerate canonical array indices before ordinary keys.
// Leading-zero forms and UINT32_MAX remain ordinary insertion-ordered strings.
inline std::optional<std::uint32_t> record_array_index(std::string_view key) {
    if (key.empty() || key.size() > 10 || (key.size() > 1 && key.front() == '0'))
        return {};
    std::uint32_t index{};
    const auto result = std::from_chars(key.data(), key.data() + key.size(), index);
    if (result.ec != std::errc{} || result.ptr != key.data() + key.size() || index == 0xffffffffU)
        return {};
    return index;
}

// Existing entries are canonical and the caller has ruled out an overwrite.
// An overwrite keeps its original position; only a new numeric key can precede it.
template <typename Iterator, typename KeyText>
Iterator record_insertion_position(Iterator first, Iterator last, std::string_view key,
                                   KeyText text) {
    const auto index = record_array_index(key);
    if (!index)
        return last;
    return std::find_if(first, last, [&](const auto &entry) {
        const auto existing = record_array_index(text(entry));
        return !existing || *existing > *index;
    });
}

} // namespace serakki

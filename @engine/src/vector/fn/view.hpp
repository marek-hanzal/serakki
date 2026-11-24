#pragma once

#include "vector/fn/buffer.hpp"

#include <cstdint>
#include <span>

namespace serakki::vector {

    template <typename Value, std::uint32_t InlineCapacity> struct Vector;

    /* Borrows the live values until their storage or count changes. */
    template <typename Value, std::uint32_t InlineCapacity>
    [[nodiscard]] std::span<const Value> view(const Vector<Value, InlineCapacity> &vector) noexcept {
        return {detail::data(vector), vector.size};
    }

    /* Borrows the live values for an edit that keeps their current order and count. */
    template <typename Value, std::uint32_t InlineCapacity>
    [[nodiscard]] std::span<Value> view(Vector<Value, InlineCapacity> &vector) noexcept {
        return {detail::data(vector), vector.size};
    }

} // namespace serakki::vector

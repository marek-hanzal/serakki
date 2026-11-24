#pragma once

#include "vector/fn/buffer.hpp"

#include <cstdint>
#include <cstring>
#include <type_traits>

namespace serakki::vector {

    template <typename Value, std::uint32_t InlineCapacity> struct Vector;

    /* Retires every element while keeping the current buffer available for reuse. */
    template <typename Value, std::uint32_t InlineCapacity> void clear(Vector<Value, InlineCapacity> &vector) noexcept {
        vector.size = 0;
    }

    /* Sets the number of live elements and fills newly exposed positions. */
    template <typename Value, std::uint32_t InlineCapacity>
    void resize(Vector<Value, InlineCapacity> &vector, std::uint32_t size, std::type_identity_t<Value> fill = Value{}) {
        reserve(vector, size);
        auto *values = detail::data(vector);
        for (std::uint32_t index = vector.size; index < size; ++index) {
            values[index] = fill;
        }
        vector.size = size;
    }

    /* Appends a value, taking a copy before any growth invalidates existing references. */
    template <typename Value, std::uint32_t InlineCapacity>
    void push_back(Vector<Value, InlineCapacity> &vector, std::type_identity_t<Value> value) {
        if (vector.size == vector.capacity) {
            reserve(vector, vector.capacity * 2);
        }
        detail::data(vector)[vector.size++] = value;
    }

    /* Inserts at a known position in the live sequence, preserving the order of later elements. */
    template <typename Value, std::uint32_t InlineCapacity>
    void insert(Vector<Value, InlineCapacity> &vector, std::uint32_t position, std::type_identity_t<Value> value) {
        if (vector.size == vector.capacity) {
            reserve(vector, vector.capacity * 2);
        }
        auto *values = detail::data(vector);
        if (position < vector.size) {
            std::memmove(values + position + 1, values + position, sizeof(Value) * (vector.size - position));
        }
        values[position] = value;
        ++vector.size;
    }

    /* Erases a live element, shifting successors to preserve index order for undo. */
    template <typename Value, std::uint32_t InlineCapacity>
    void erase(Vector<Value, InlineCapacity> &vector, std::uint32_t position) noexcept {
        auto *values = detail::data(vector);
        if (position + 1 < vector.size) {
            std::memmove(values + position, values + position + 1, sizeof(Value) * (vector.size - position - 1));
        }
        --vector.size;
    }

} // namespace serakki::vector

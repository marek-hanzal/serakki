#pragma once

#include <cstddef>
#include <cstdint>
#include <cstring>
#include <new>

namespace serakki::vector {

    template <typename Value, std::uint32_t InlineCapacity> struct Vector;

    namespace detail {

        /*
         * Activates the byte array after Storage has been constructed. The array
         * provides storage for the implicit-lifetime elements of the inline buffer.
         */
        template <typename Value, std::uint32_t InlineCapacity>
        void activate_inline(Vector<Value, InlineCapacity> &vector) noexcept {
            auto &bytes = vector.storage.inline_bytes;
            ::new (static_cast<void *>(&bytes)) std::byte[sizeof(bytes)];
        }

        /* Finds the elements in the storage selected by the Vector's capacity. */
        template <typename Value, std::uint32_t InlineCapacity>
        [[nodiscard]] Value *data(Vector<Value, InlineCapacity> &vector) noexcept {
            return vector.capacity > InlineCapacity
                       ? vector.storage.heap
                       : std::launder(reinterpret_cast<Value *>(vector.storage.inline_bytes));
        }

        /* Reads the elements through a const Vector, including its heap representation. */
        template <typename Value, std::uint32_t InlineCapacity>
        [[nodiscard]] const Value *data(const Vector<Value, InlineCapacity> &vector) noexcept {
            return vector.capacity > InlineCapacity
                       ? vector.storage.heap
                       : std::launder(reinterpret_cast<const Value *>(vector.storage.inline_bytes));
        }

        /* Copies live elements into an independent buffer with sufficient capacity. */
        template <typename Value, std::uint32_t InlineCapacity>
        void copy(Vector<Value, InlineCapacity> &destination, const Vector<Value, InlineCapacity> &source) noexcept {
            if (source.size != 0) {
                std::memcpy(data(destination), data(source), sizeof(Value) * source.size);
            }
            destination.size = source.size;
        }

    } // namespace detail

    /*
     * Makes room for upcoming writes without changing the live elements. On
     * growth, borrowed views expire when the new buffer replaces the old one.
     */
    template <typename Value, std::uint32_t InlineCapacity>
    void reserve(Vector<Value, InlineCapacity> &vector, std::uint32_t requested) {
        if (requested <= vector.capacity) {
            return;
        }
        std::uint32_t capacity = vector.capacity * 2;
        if (capacity < requested) {
            capacity = requested;
        }
        auto *buffer = new Value[capacity];
        if (vector.size != 0) {
            std::memcpy(buffer, detail::data(vector), sizeof(Value) * vector.size);
        }
        if (vector.capacity > InlineCapacity) {
            delete[] vector.storage.heap;
        }
        vector.storage.heap = buffer;
        vector.capacity = capacity;
    }

} // namespace serakki::vector

#pragma once

#include <cstdint>

namespace serakki::item {

    /*
     * Presentation of the Item's Detail and its Production controls.
     * Action presents the sole Recipe, while Production presents recipe selection.
     */
    enum class Ui : std::uint8_t { detail, action, production };

} // namespace serakki::item

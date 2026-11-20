#include <cstdio>

void run_wire_tests();
void run_core_config_tests();

int main() {
    run_wire_tests();
    run_core_config_tests();
    std::puts("engine-next kernel tests passed");
    return 0;
}

#include <cstdio>

void run_wire_tests();
void run_core_config_tests();
void run_journal_tests();

int main() {
    run_wire_tests();
    run_core_config_tests();
    run_journal_tests();
    std::puts("engine-next kernel tests passed");
    return 0;
}

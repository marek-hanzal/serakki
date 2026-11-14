#include <exception>
#include <iostream>

void run_memory_tests();
void run_spatial_tests();
void run_numeric_random_tests();
void run_identity_tests();
void run_condition_tests();
void run_persistence_tests();
void run_prepared_program_tests();
void run_runtime_tests();
void run_interaction_tests();
void run_host_tests();
void run_output_tests();

int main() {
    try {
        std::cerr << "[C++] memory and receipt ownership\n";
        run_memory_tests();
        std::cerr << "[C++] movement and material allocation\n";
        run_spatial_tests();
        std::cerr << "[C++] numeric admission and random streams\n";
        run_numeric_random_tests();
        std::cerr << "[C++] identity retirement and replay\n";
        run_identity_tests();
        std::cerr << "[C++] prepared Conditions\n";
        run_condition_tests();
        std::cerr << "[C++] persistence admission and terminal receipts\n";
        run_persistence_tests();
        std::cerr << "[C++] prepared gameplay programs\n";
        run_prepared_program_tests();
        std::cerr << "[C++] atomic publication and slot retirement\n";
        run_runtime_tests();
        std::cerr << "[C++] movement and interaction control\n";
        run_interaction_tests();
        std::cerr << "[C++] host admission and continuous coverage\n";
        run_host_tests();
        std::cerr << "[C++] canonical output and native value boundaries\n";
        run_output_tests();
        std::cout
            << "C++ memory, spatial, numeric/random, identity and Condition scenarios passed\n";
        return 0;
    } catch (const std::exception &error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}

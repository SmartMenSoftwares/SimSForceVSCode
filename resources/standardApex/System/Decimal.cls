global class Decimal {
    global static Decimal valueOf(String s) {}
    global static Decimal valueOf(Double d) {}
    global static Decimal valueOf(Long l) {}
    global Decimal abs() {}
    global Integer intValue() {}
    global Long longValue() {}
    global Double doubleValue() {}
    global Decimal round() {}
    global Decimal round(System.RoundingMode mode) {}
    global Decimal setScale(Integer scale) {}
    global Decimal setScale(Integer scale, System.RoundingMode mode) {}
    global Integer scale() {}
    global Integer precision() {}
    global String format() {}
    global Decimal divide(Decimal divisor, Integer scale) {}
    global Decimal pow(Integer exponent) {}
    global Decimal stripTrailingZeros() {}
}

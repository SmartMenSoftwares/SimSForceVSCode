global class Assert {
    global static void isTrue(Boolean condition) {}
    global static void isTrue(Boolean condition, String msg) {}
    global static void isFalse(Boolean condition) {}
    global static void isFalse(Boolean condition, String msg) {}
    global static void isNull(Object value) {}
    global static void isNull(Object value, String msg) {}
    global static void isNotNull(Object value) {}
    global static void isNotNull(Object value, String msg) {}
    global static void areEqual(Object expected, Object actual) {}
    global static void areEqual(Object expected, Object actual, String msg) {}
    global static void areNotEqual(Object expected, Object actual) {}
    global static void areNotEqual(Object expected, Object actual, String msg) {}
    global static void fail() {}
    global static void fail(String msg) {}
    global static void isInstanceOfType(Object instance, Type expectedType) {}
    global static void isInstanceOfType(Object instance, Type expectedType, String msg) {}
    global static void isNotInstanceOfType(Object instance, Type unexpectedType) {}
    global static void isNotInstanceOfType(Object instance, Type unexpectedType, String msg) {}
}

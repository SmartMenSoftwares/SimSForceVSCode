global class JSON {
    global static String serialize(Object o) {}
    global static String serializePretty(Object o) {}
    global static Object deserialize(String jsonString, System.Type apexType) {}
    global static Object deserializeUntyped(String jsonString) {}
    global static Object deserializeStrict(String jsonString, System.Type apexType) {}
    global static JSONParser createParser(String jsonString) {}
    global static JSONGenerator createGenerator(Boolean prettyPrint) {}
}

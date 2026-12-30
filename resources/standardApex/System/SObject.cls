global class SObject {
    global Id Id;
    global void addError(String errorMsg) {}
    global void addError(Exception e) {}
    global Object get(String fieldName) {}
    global SObject getSObject(String fieldName) {}
    global List<SObject> getSObjects(String fieldName) {}
    global void put(String fieldName, Object value) {}
    global void putSObject(String fieldName, SObject value) {}
    global Object clone() {}
    global Object clone(Boolean preserveId, Boolean isDeepClone, Boolean preserveReadonlyTimestamps, Boolean preserveAutonumber) {}
    global Map<String, Object> getPopulatedFieldsAsMap() {}
    global SObjectType getSObjectType() {}
    global void recalculateFormulas() {}
}

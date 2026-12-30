global class DescribeSObjectResult {
    global String getName() {}
    global String getLabel() {}
    global String getPluralLabel() {}
    global Boolean isAccessible() {}
    global Boolean isCreateable() {}
    global Boolean isDeletable() {}
    global Boolean isQueryable() {}
    global Boolean isUpdateable() {}
    global Schema.SObjectType getSObjectType() {}
    global Map<String, Schema.SObjectField> fields;
    global Schema.SObjectField getField(String fieldName) {}
}

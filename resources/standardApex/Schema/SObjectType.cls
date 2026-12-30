global class SObjectType {
    global Schema.DescribeSObjectResult getDescribe() {}
    global Boolean isAccessible() {}
    global Boolean isCreateable() {}
    global Boolean isDeletable() {}
    global Boolean isQueryable() {}
    global Boolean isUpdateable() {}
    global String getName() {}
    global SObject newSObject() {}
    global SObject newSObject(Id recordTypeId) {}
    global List<Schema.SObjectField> fields;
}

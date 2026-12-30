global class Test {
    global static void startTest() {}
    global static void stopTest() {}
    global static Boolean isRunningTest() {}
    global static void setMock(Type interfaceType, Object mock) {}
    global static Object createStub(Type stubType, System.StubProvider stubProvider) {}
    global static Id getStandardPricebookId() {}
    global static void setCurrentPage(PageReference pageReference) {}
    global static void setCurrentPageReference(PageReference pageReference) {}
    global static void setReadOnlyApplicationMode(Boolean readOnly) {}
    global static void setFixedSearchResults(List<Id> ids) {}
    global static Object loadData(Schema.SObjectType sobjectType, String staticResourceName) {}
    global static void setCreatedDate(Id recordId, Datetime createdDatetime) {}
    global static void clearApexPageMessages() {}
}

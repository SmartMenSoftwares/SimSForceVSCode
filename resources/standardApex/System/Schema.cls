global class Schema {
    global static Map<String, SObjectType> getGlobalDescribe() {}
    global static List<DescribeSObjectResult> describeSObjects(List<String> types) {}
    global static SObjectType getAppDescribe(String appName) {}
}

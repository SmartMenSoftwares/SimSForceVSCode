global class Trigger {
    global static List<SObject> new;
    global static List<SObject> old;
    global static Map<Id, SObject> newMap;
    global static Map<Id, SObject> oldMap;
    global static Integer size;
    global static Boolean isBefore;
    global static Boolean isAfter;
    global static Boolean isInsert;
    global static Boolean isUpdate;
    global static Boolean isDelete;
    global static Boolean isUndelete;
}

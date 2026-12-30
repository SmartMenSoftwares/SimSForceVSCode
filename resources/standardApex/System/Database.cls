global class Database {
    global static List<SObject> query(String query) {}
    global static Database.SaveResult insert(SObject record, Boolean allOrNone) {}
    global static Database.SaveResult insert(SObject record) {}
    global static List<Database.SaveResult> insert(List<SObject> records, Boolean allOrNone) {}
    global static List<Database.SaveResult> insert(List<SObject> records) {}
    global static Database.SaveResult update(SObject record, Boolean allOrNone) {}
    global static Database.SaveResult update(SObject record) {}
    global static List<Database.SaveResult> update(List<SObject> records, Boolean allOrNone) {}
    global static Database.SaveResult delete(SObject record, Boolean allOrNone) {}
    global static Database.SaveResult delete(SObject record) {}
    global static List<Database.DeleteResult> delete(List<SObject> records, Boolean allOrNone) {}
    global static Database.UpsertResult upsert(SObject record, SObjectField field, Boolean allOrNone) {}
    global static Database.UpsertResult upsert(SObject record) {}
    global static List<Database.UpsertResult> upsert(List<SObject> records) {}
    global static Database.UndeleteResult undelete(SObject record, Boolean allOrNone) {}
    global static Id executeBatch(Object batchable) {}
    global static Id executeBatch(Object batchable, Integer scope) {}
    global static Savepoint setSavepoint() {}
    global static void rollback(Savepoint savepoint) {}
    global static Integer countQuery(String query) {}
    global static List<SObject> getQueryLocator(String query) {}
}

global class UpsertResult {
    global Id getId() {}
    global Boolean isSuccess() {}
    global Boolean isCreated() {}
    global List<Database.Error> getErrors() {}
}

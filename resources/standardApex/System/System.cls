global class System {
    global static void debug(Object o) {}
    global static void assert(Boolean condition) {}
    global static void assert(Boolean condition, Object msg) {}
    global static void assertEquals(Object expected, Object actual) {}
    global static void assertEquals(Object expected, Object actual, Object msg) {}
    global static void assertNotEquals(Object expected, Object actual) {}
    global static void assertNotEquals(Object expected, Object actual, Object msg) {}
    global static Datetime now() {}
    global static Date today() {}
    global static Long currentTimeMillis() {}
    global static Integer currentPageReference() {}
    global static void abortJob(Id jobId) {}
    global static Id enqueueJob(Object queueable) {}
    global static Id schedule(String jobName, String cronExpression, Object schedulable) {}
    global static void runAs(User user) {}
    global static Boolean isBatch() {}
    global static Boolean isFuture() {}
    global static Boolean isQueueable() {}
    global static Boolean isScheduled() {}
    global static Boolean isRunningTest() {}
    global static void setPassword(Id userId, String password) {}
    global static ResetPasswordResult resetPassword(Id userId, Boolean sendUserEmail) {}
}

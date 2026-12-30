global class Exception {
    global Exception() {}
    global Exception(String message) {}
    global Exception(Exception e) {}
    global String getMessage() {}
    global String getTypeName() {}
    global String getStackTraceString() {}
    global Integer getLineNumber() {}
    global Exception getCause() {}
    global void initCause(Exception cause) {}
    global void setMessage(String message) {}
}

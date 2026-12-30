global class HttpRequest {
    global HttpRequest() {}
    global void setEndpoint(String endpoint) {}
    global String getEndpoint() {}
    global void setMethod(String method) {}
    global String getMethod() {}
    global void setHeader(String key, String value) {}
    global String getHeader(String key) {}
    global void setBody(String body) {}
    global String getBody() {}
    global void setBodyAsBlob(Blob body) {}
    global Blob getBodyAsBlob() {}
    global void setTimeout(Integer timeout) {}
    global void setCompressed(Boolean compressed) {}
    global Boolean getCompressed() {}
}

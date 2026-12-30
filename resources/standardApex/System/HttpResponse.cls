global class HttpResponse {
    global String getBody() {}
    global Blob getBodyAsBlob() {}
    global String getHeader(String key) {}
    global List<String> getHeaderKeys() {}
    global Integer getStatusCode() {}
    global String getStatus() {}
    global Dom.XmlNode getBodyDocument() {}
}

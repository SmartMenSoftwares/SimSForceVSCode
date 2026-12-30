global class RestRequest {
    global String requestURI;
    global String resourcePath;
    global String httpMethod;
    global String requestBody;
    global Blob requestBodyBlob;
    global Map<String, String> headers;
    global Map<String, String> params;
    global String remoteAddress;
    global void addHeader(String name, String value) {}
    global void addParameter(String name, String value) {}
}

global class RestResponse {
    global Integer statusCode;
    global String responseBody;
    global Blob responseBodyBlob;
    global Map<String, String> headers;
    global void addHeader(String name, String value) {}
}

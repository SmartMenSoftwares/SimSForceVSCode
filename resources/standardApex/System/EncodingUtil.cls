global class EncodingUtil {
    global static String base64Encode(Blob blobToEncode) {}
    global static Blob base64Decode(String stringToDecode) {}
    global static String urlEncode(String unencodedString) {}
    global static String urlDecode(String encodedString) {}
    global static String convertToHex(Blob blobToConvert) {}
    global static Blob convertFromHex(String hexEncodedBlob) {}
    global static String formUrlEncode(String value) {}
    global static String formUrlDecode(String value) {}
    global static String getJsonEscapeString(String s) {}
}

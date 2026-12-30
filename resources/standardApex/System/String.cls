global class String {
    global static String valueOf(Object o) {}
    global static String valueOf(Date d) {}
    global static String valueOf(Datetime dt) {}
    global static String valueOf(Decimal d) {}
    global static String valueOf(Double d) {}
    global static String valueOf(Integer i) {}
    global static String valueOf(Long l) {}
    global static String valueOf(Boolean b) {}
    global static String format(String stringToFormat, List<String> formattingArguments) {}
    global static String join(Iterable iterableObj, String separator) {}
    global Integer length() {}
    global Boolean isBlank() {}
    global Boolean isEmpty() {}
    global Boolean contains(String substring) {}
    global Boolean containsIgnoreCase(String substring) {}
    global Boolean startsWith(String prefix) {}
    global Boolean startsWithIgnoreCase(String prefix) {}
    global Boolean endsWith(String suffix) {}
    global Boolean endsWithIgnoreCase(String suffix) {}
    global Boolean equalsIgnoreCase(String other) {}
    global String substring(Integer startIndex) {}
    global String substring(Integer startIndex, Integer endIndex) {}
    global String substringBefore(String separator) {}
    global String substringAfter(String separator) {}
    global String substringBetween(String tag) {}
    global String left(Integer len) {}
    global String right(Integer len) {}
    global String mid(Integer start, Integer length) {}
    global List<String> split(String regExp) {}
    global List<String> split(String regExp, Integer limit) {}
    global String toLowerCase() {}
    global String toUpperCase() {}
    global String trim() {}
    global String replace(String target, String replacement) {}
    global String replaceAll(String regExp, String replacement) {}
    global String replaceFirst(String regExp, String replacement) {}
    global String remove(String toRemove) {}
    global String removeEnd(String toRemove) {}
    global String removeStart(String toRemove) {}
    global Integer indexOf(String substring) {}
    global Integer indexOf(String substring, Integer index) {}
    global Integer lastIndexOf(String substring) {}
    global Boolean containsWhitespace() {}
    global String normalizeSpace() {}
    global String escapeHtml4() {}
    global String escapeEcmaScript() {}
    global String escapeXml() {}
    global String escapeSingleQuotes() {}
    global String unescapeHtml4() {}
    global String stripHtmlTags() {}
    global String abbreviate(Integer maxWidth) {}
    global String capitalize() {}
    global Integer countMatches(String substring) {}
    global Boolean isNumeric() {}
    global Boolean isAlpha() {}
    global Boolean isAlphanumeric() {}
    global Integer compareTo(String other) {}
    global String reverse() {}
    global String repeat(Integer numberOfTimes) {}
    global Blob getBytes() {}
    global Integer hashCode() {}
}

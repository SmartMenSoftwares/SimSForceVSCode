global class DmlException extends Exception {
    global Integer getNumDml() {}
    global String getDmlMessage(Integer index) {}
    global String getDmlType(Integer index) {}
    global List<String> getDmlFields(Integer index) {}
    global String getDmlId(Integer index) {}
    global Integer getDmlIndex(Integer index) {}
}

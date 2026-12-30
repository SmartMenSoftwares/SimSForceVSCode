global class PageReference {
    global PageReference(String url) {}
    global String getUrl() {}
    global PageReference setRedirect(Boolean redirect) {}
    global Boolean getRedirect() {}
    global Map<String, String> getParameters() {}
    global Blob getContent() {}
    global String getContentAsPDF() {}
    global PageReference setAnchor(String anchor) {}
    global String getAnchor() {}
}

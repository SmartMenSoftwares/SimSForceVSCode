global class SingleEmailMessage {
    global String[] toAddresses;
    global String[] ccAddresses;
    global String[] bccAddresses;
    global String subject;
    global String plainTextBody;
    global String htmlBody;
    global Id templateId;
    global Id whatId;
    global Id targetObjectId;
    global Boolean saveAsActivity;
    global void setToAddresses(String[] addresses) {}
    global void setToAddresses(Id[] contactIds) {}
    global void setCcAddresses(String[] addresses) {}
    global void setBccAddresses(String[] addresses) {}
    global void setSubject(String subject) {}
    global void setPlainTextBody(String body) {}
    global void setHtmlBody(String body) {}
    global void setTemplateId(Id templateId) {}
    global void setWhatId(Id whatId) {}
    global void setTargetObjectId(Id targetObjectId) {}
    global void setSaveAsActivity(Boolean value) {}
}

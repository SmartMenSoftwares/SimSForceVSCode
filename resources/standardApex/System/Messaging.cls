global class Messaging {
    global static SingleEmailMessage SingleEmailMessage() {}
    global static MassEmailMessage MassEmailMessage() {}
    global static SendEmailResult[] sendEmail(Messaging.Email[] messages, Boolean allOrNone) {}
    global static SendEmailResult[] sendEmail(Messaging.Email[] messages) {}
}

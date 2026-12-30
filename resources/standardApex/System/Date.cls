global class Date {
    global static Date today() {}
    global static Date newInstance(Integer year, Integer month, Integer day) {}
    global static Date valueOf(String s) {}
    global static Date valueOf(Object o) {}
    global static Date parse(String s) {}
    global static Integer daysInMonth(Integer year, Integer month) {}
    global static Boolean isLeapYear(Integer year) {}
    global Date addDays(Integer days) {}
    global Date addMonths(Integer months) {}
    global Date addYears(Integer years) {}
    global Integer day() {}
    global Integer dayOfYear() {}
    global Integer month() {}
    global Integer year() {}
    global Integer daysBetween(Date other) {}
    global Integer monthsBetween(Date other) {}
    global Datetime toStartOfMonth() {}
    global Datetime toStartOfWeek() {}
    global String format() {}
}
